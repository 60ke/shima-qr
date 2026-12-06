import { webURL } from './web-url.js';
import './site-permissions.js';

const previewMenu = 'preview-image-qr';

const copyMenu = 'copy-image-qr';
const openMenu = 'open-image-qr';
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: previewMenu, title: '查看二维码内容', contexts: ['image'] });
  chrome.contextMenus.create({ id: copyMenu, title: '复制二维码内容', contexts: ['image'] });
  chrome.contextMenus.create({ id: openMenu, title: '转到二维码网址', contexts: ['image'] });
});

// This function runs on demand in the clicked frame's isolated world.
function readImage(src, geometryOnly) {
  const matches = [...document.images].filter(img => img.currentSrc === src || img.src === src);
  const image = matches.find(img => img.matches(':hover')) || matches.find(img => img.getClientRects().length);
  return globalThis.shimaImagePixels(image, geometryOnly);
}

let creating;
async function decoder(message) {
  const url = chrome.runtime.getURL('image-decoder.html');
  const docs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (!docs.length) {
    creating ??= chrome.offscreen.createDocument({
      url, reasons: ['BLOBS', 'CLIPBOARD'], justification: '在本机识别所选图片，按用户选择复制结果'
    }).finally(() => { creating = undefined; });
    await creating;
  }
  const response = await chrome.runtime.sendMessage({ to: 'image-decoder', ...message });
  if (!response?.ok) throw new Error(response?.message || '图片处理失败，请重试。');
  return response.values;
}

async function showMessage(tabId, message) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, args: [message], func: text => {
      const host = document.createElement('div');
      host.style.cssText = 'all:initial!important;position:fixed!important;top:18px!important;left:50%!important;transform:translateX(-50%)!important;z-index:2147483647!important;pointer-events:none!important';
      const label = document.createElement('div');
      label.style.cssText = 'padding:10px 16px;border:1px solid #0d4546;border-radius:6px;background:#faf6eb;color:#0d4546;font:16px/1.45 system-ui;box-shadow:0 2px 10px #0002';
      label.setAttribute('role','status');
      label.textContent = '拾码 · ' + text;
      host.attachShadow({ mode:'closed' }).append(label);
      document.documentElement.append(host);
      setTimeout(() => host.remove(), 4200);
    } });
  } catch {
    await chrome.action.setTitle({tabId, title: '拾码 · ' + message}).catch(() => {});
  }
}

async function handleImage(info, tab) {
  const target = { tabId: tab.id, frameIds: [info.frameId ?? 0] };
  const [injected] = await chrome.scripting.executeScript({target, files:['image-pixels.js']});
  const [first] = await chrome.scripting.executeScript({target:{tabId:tab.id, documentIds:[injected.documentId]}, func: readImage, args: [info.srcUrl, false]});
  if (!first?.result) throw new Error('无法读取这张图片，请让二维码完整显示后重试。');
  let { source, crop } = first.result;
  if (crop) {
    const isActive = async () => (await chrome.tabs.query({active: true, windowId: tab.windowId}))[0]?.id === tab.id;
    if (!await isActive()) throw new Error('请回到原标签页重试。');
    source = await chrome.tabs.captureVisibleTab(tab.windowId, {format:'png'});
    const [after] = await chrome.scripting.executeScript({
      target: {tabId: tab.id, documentIds:[first.documentId]}, func: readImage, args:[info.srcUrl, true]
    });
    if (!await isActive() || JSON.stringify(after?.result?.crop) !== JSON.stringify(crop)) {
      throw new Error('页面位置已变化，请重新右键点击二维码。');
    }
  }

  const values = await decoder({op:'decode', source, crop});
  if (!values.length) return showMessage(tab.id, '这张图片里没有识别到二维码。');
  if (info.menuItemId === previewMenu) {
    const target = {tabId:tab.id, documentIds:[first.documentId]};
    await chrome.scripting.executeScript({target, files:['image-preview.js']});
    await chrome.scripting.executeScript({target, args:[previewEntries(values)], func: entries => {
      globalThis.shimaShowImagePreview(entries, {x:innerWidth/2-160, y:innerHeight/3});
    }});
    return;
  }
  if (info.menuItemId === copyMenu) {
    await decoder({op:'copy', text:values.join('\n')});
    return showMessage(tab.id, values.length === 1 ? '已复制二维码内容' : '已分行复制 ' + values.length + ' 项内容');
  }
  const urls = [...new Set(values.map(text => webURL(text)?.href).filter(Boolean))];
  if (urls.length === 1) {
    await chrome.tabs.create({url:urls[0], windowId:tab.windowId});
  } else {
    await showMessage(tab.id, urls.length ? '图片有多个网址，请从工具栏的识别结果中选择。' : '内容不是网页地址，可选择「复制二维码内容」。');
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || ![previewMenu, copyMenu, openMenu].includes(info.menuItemId)) return;
  handleImage(info, tab).catch(error => {
    const detail = /[\u3400-\u9fff]/.test(error.message) ? error.message : '无法读取此图片。可从拾码的「图片」页选择或粘贴图片。';
    return showMessage(tab.id, detail);
  });
});

function previewEntries(values) {
  return values.map(text => ({text, href:webURL(text)?.href ?? null}));
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !['read','copy'].includes(message.siteMenu)) return;
  (async () => {
    if (message.siteMenu === 'copy') {
      await decoder({op:'copy',text:message.text});
      return {ok:true};
    }
    let source = message.source;
    if (message.crop) {
      const tab = sender.tab;
      const active = async () => (await chrome.tabs.query({active:true,windowId:tab.windowId}))[0]?.id === tab.id;
      if (!await active()) return {ok:false};
      try {
        source = await chrome.tabs.captureVisibleTab(tab.windowId, {format:'png'});
      } catch {
        return {retryAnonymous:true};
      }
      const after = await chrome.tabs.sendMessage(tab.id, {siteMenu:'confirm-crop',run:message.run},
        {documentId:sender.documentId});
      if (!await active() || JSON.stringify(after) !== JSON.stringify(message.crop)) return {ok:false};
    }
    const values = await decoder({op:'decode',source,crop:message.crop});
    return {ok:true,entries:previewEntries(values)};
  })().then(reply, () => reply({ok:false}));
  return true;
});
