import './site-permissions.js';
import { clickedPreview, createPreviewRows, isPreviewRow, publishPreview } from './native-preview.js';

const copyMenu = 'copy-image-qr';
function createMenus() {
  createPreviewRows();
  chrome.contextMenus.create({ id: copyMenu, title: '复制二维码内容', contexts: ['image'] });
}
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(createMenus));
// An unpacked extension can be updated while Chrome is closed.
chrome.runtime.onStartup.addListener(() => {
  // Remove the separate navigation command left by versions through 2.3.2.
  chrome.contextMenus.remove('open-image-qr', () => { void chrome.runtime.lastError; });
  chrome.contextMenus.update('qr-preview-0', {visible:false}, () => {
    if (chrome.runtime.lastError) chrome.contextMenus.removeAll(createMenus);
  });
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
  if (isPreviewRow(info.menuItemId)) {
    const preview = await clickedPreview(info, tab.id);
    if (!preview) return showMessage(tab.id, '预览已刷新，请重新右键图片。');
    if (preview.href) return chrome.tabs.create({url:preview.href, windowId:tab.windowId});
    return showMessage(tab.id, preview.text);
  }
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
  await decoder({op:'copy', text:values.join('\n')});
  return showMessage(tab.id, values.length === 1 ? '已复制二维码内容' : '已分行复制 ' + values.length + ' 项内容');
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || (!isPreviewRow(info.menuItemId) && info.menuItemId !== copyMenu)) return;
  handleImage(info, tab).catch(error => {
    const detail = /[\u3400-\u9fff]/.test(error.message) ? error.message : '无法读取此图片。可从拾码的「图片」页选择或粘贴图片。';
    return showMessage(tab.id, detail);
  });
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  let result;
  if (message.siteMenu === 'decode') result = decoder({op:'decode',source:message.source});
  else if (message.siteMenu === 'label') result = publishPreview(sender, message.src, message.values);
  else return;
  result.then(value => reply(value ?? null), () => reply(null));
  return true;
});
