import { scanPage, scanFile, scanFrame } from './scanner.js';

import { webURL } from './web-url.js';

const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const detached = params.has('window');
const originalWindow = detached ? Number(params.get('window')) : chrome.windows.WINDOW_ID_CURRENT;
const video = $('video');
const sourceNames = { web: '当前标签页', screen: '共享屏幕或窗口', image: '本地图片', camera: '摄像头' };
const actions = { web: '重新扫描', screen: '选择共享来源', image: '选择图片', camera: '开启摄像头' };

let mode = 'web';
let revision = 0;
let stream;
let scanning = false;
let lastCapture = 0;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function displayMessage(title, detail = '') {
  $('#message').hidden = false;
  $('#results').hidden = true;
  $('#message-title').textContent = title;
  $('#message-detail').textContent = detail;
}

function releaseStream() {
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
  video.srcObject = null;
  video.hidden = true;
}

function reset() {
  revision++;
  releaseStream();
  scanning = false;
  $('#scan').disabled = false;
  $('#scan span').textContent = actions[mode];
  $('#feedback').textContent = '';
  $('#result-list').replaceChildren();
  return revision;
}

function render(values) {
  if (!values.length) {
    displayMessage('没找到二维码', '让二维码完整显示，或放大后再试一次。');
    return;
  }

  const list = $('#result-list');
  list.replaceChildren();
  for (const text of new Set(values)) {
    const card = $('#card').content.cloneNode(true);
    const payload = card.querySelector('.payload');
    const url = webURL(text);
    const row = document.createElement(url ? 'a' : 'div');
    const title = document.createElement('span');
    title.className = 'host';
    title.textContent = url ? url.host : '二维码文本';
    if (url) {
      row.href = url.href;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
    }
    const value = document.createElement('span');
    value.className = 'value';
    value.textContent = text;
    value.title = text;
    row.append(title, value);
    payload.append(row);
    card.querySelector('.copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        $('#feedback').textContent = '已复制';
      } catch {
        $('#feedback').textContent = '请选中原文并复制';
      }
    };
    list.append(card);
  }
  $('#count').textContent = list.children.length;
  $('#message').hidden = true;
  $('#results').hidden = false;
}

async function scanStill(file) {
  const run = reset();
  $('#scan').disabled = true;
  displayMessage(file ? '正在识别图片' : '正在扫描网页');
  try {
    let values;
    if (file) {
      values = await scanFile(file);
    } else {
      await delay(Math.max(0, lastCapture + 550 - Date.now()));
      if (run !== revision) return;
      lastCapture = Date.now();
      values = await scanPage(originalWindow);
    }
    if (run === revision) render(values);
  } catch {
    if (run === revision) displayMessage(file ? '无法读取这张图片' : '无法读取当前页面', file ? '请选择 PNG、JPEG 或 WebP 等图片。' : '请回到目标网页，从工具栏打开拾码。');
  } finally {
    if (run === revision) $('#scan').disabled = false;
  }
}

function mediaIdle() {
  displayMessage(mode === 'screen' ? '选择要识别的画面' : '准备扫描二维码',
    mode === 'screen' ? '可选择其他标签页、应用窗口或整个屏幕。' : '开启摄像头后，将二维码放进取景框。');
}

async function captureMedia(deviceId) {
  const run = reset();
  const camera = mode === 'camera';
  scanning = true;
  $('#scan span').textContent = '停止扫描';
  displayMessage(camera ? '等待摄像头' : '等待选择共享来源');
  try {
    const media = navigator.mediaDevices;
    const acquired = camera
      ? await media.getUserMedia({ video: deviceId ? { deviceId: {exact: deviceId} } : true, audio: false })
      : await media.getDisplayMedia({ video: true, audio: false });
    if (run !== revision) {
      acquired.getTracks().forEach(track => track.stop());
      return;
    }
    stream = acquired;
    const [track] = stream.getVideoTracks();
    track.onended = () => {
      if (run === revision) { reset(); mediaIdle(); }
    };
    video.srcObject = stream;
    video.hidden = !camera;
    await video.play();
    if (run !== revision) return;
    if (camera) {
      const available = (await media.enumerateDevices()).filter(item => item.kind === 'videoinput');
      if (run !== revision) return;
      const select = $('#devices');
      select.replaceChildren(...available.map((item, i) => new Option(item.label || '摄像头 ' + (i + 1), item.deviceId)));
      select.value = track.getSettings().deviceId || '';
      if (select.value) localStorage.setItem('preferred-camera', select.value);
      select.hidden = !available.length;
      displayMessage('正在识别', '将二维码对准摄像头，识别成功会自动停止。');
    }
    while (run === revision) {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
        const values = await scanFrame(video);
        if (run !== revision) return;
        if (values.length || !camera) { render(values); break; }
      }
      await delay(camera ? 220 : 40);
    }
  } catch (error) {
    if (run !== revision) return;
    if (camera && deviceId && ['OverconstrainedError','NotFoundError'].includes(error.name)) {
      localStorage.removeItem('preferred-camera');
      return captureMedia();
    }
    const denied = error.name === 'NotAllowedError';
    displayMessage(camera ? '未能开启摄像头' : '未能读取共享画面',
      denied ? '授权未完成，可再次点击右上方按钮重试。' : camera ? '请确认摄像头已连接且可以使用。' : '请重新选择一个可共享的窗口。');
  } finally {
    if (run === revision) {
      releaseStream();
      scanning = false;
      $('#scan span').textContent = actions[mode];
    }
  }
}

async function selectMode(next) {
  if (!Object.hasOwn(sourceNames, next)) next = 'web';
  if (!detached && ['screen','camera'].includes(next)) {
    try {
      const origin = await chrome.windows.getCurrent();
      const url = chrome.runtime.getURL('popup.html?mode=' + next + '&window=' + origin.id);
      await chrome.windows.create({url, type: 'popup', width: 530, height: 610});
      window.close();
    } catch { displayMessage('无法打开扫描窗口', '请重新选择扫描来源。'); }
    return;
  }
  mode = next;
  reset();
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', button.dataset.mode === next);
  }
  $('#source').textContent = sourceNames[next];
  $('#drop').hidden = next !== 'image';
  $('#media').hidden = next !== 'camera';
  $('#devices').hidden = true;
  $('#message').hidden = true;
  $('#results').hidden = true;
  if (next === 'web') await scanStill();
  else if (next === 'screen' || next === 'camera') mediaIdle();
}

function handleImage(file) {
  if (!file) return;
  selectMode('image');
  scanStill(file);
}

for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => selectMode(button.dataset.mode);
$('#scan').onclick = () => {
  if (mode === 'web') return scanStill();
  if (mode === 'image') return $('#image').click();
  if (scanning) { reset(); mediaIdle(); return; }
  return captureMedia(mode === 'camera' ? localStorage.getItem('preferred-camera') : undefined);
};
$('#devices').onchange = event => captureMedia(event.target.value);
$('#drop').onclick = () => $('#image').click();
$('#image').onchange = event => { handleImage(event.target.files[0]); event.target.value = ''; };
document.addEventListener('paste', event => {
  if (!['web','image'].includes(mode)) return;
  const image = [...event.clipboardData.items].find(item => item.type.startsWith('image/'))?.getAsFile();
  if (image) { event.preventDefault(); handleImage(image); }
});
for (const type of ['dragover', 'dragleave', 'drop']) {
  document.addEventListener(type, event => {
    event.preventDefault();
    if (mode !== 'image') return;
    $('#drop').classList.toggle('drag', type === 'dragover');
    if (type === 'drop') handleImage(event.dataTransfer.files[0]);
  });
}
window.addEventListener('pagehide', reset);
document.body.classList.toggle('detached', detached);
selectMode(params.get('mode') || 'web');

async function setupSitePreview() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.url || !/^https?:\/\//.test(tab.url)) return;
  const url = new URL(tab.url);
  const pattern = url.protocol + '//' + url.hostname + '/*';
  const label = $('#site-preview');
  const input = label.querySelector('input');
  const scope = {origins:[pattern]};
  input.checked = await chrome.permissions.contains(scope);
  label.title = url.hostname;
  label.hidden = false;
  input.onchange = async () => {
    input.disabled = true;
    try {
      if (input.checked) await chrome.permissions.request(scope);
      else await chrome.permissions.remove(scope);
    } finally {
      input.checked = await chrome.permissions.contains(scope);
      input.disabled = false;
    }
  };
}
if (!detached) setupSitePreview().catch(() => {});
