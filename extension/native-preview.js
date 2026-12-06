import { webURL } from './web-url.js';

// Chrome builds its native menu before it dispatches the page's contextmenu event.
// Reserve the first rows at installation. Only a row matching both URLs is visible.
const slots = Array.from({length: 8}, (_, index) => 'qr-preview-' + index);
const hidden = {visible:false, title:'二维码内容', targetUrlPatterns:['https://invalid.invalid/'], documentUrlPatterns:['https://invalid.invalid/']};
function update(id, properties) {
  return new Promise((resolve, reject) => chrome.contextMenus.update(id, properties, () => {
    const error = chrome.runtime.lastError;
    if (error) reject(new Error(error.message));
    else resolve();
  }));
}

export function isPreviewRow(id) { return slots.includes(id); }
const entries = new Map();
let mutations = Promise.resolve();
function change(operation) {
  const next = mutations.then(operation);
  mutations = next.catch(() => {});
  return next;
}

export function createPreviewRows() {
  for (const id of slots) chrome.contextMenus.create({id, contexts:['image'], ...hidden});
}

function exactPattern(value, allowData = false) {
  const url = new URL(value);
  if (!(allowData && url.protocol === 'data:') && !['http:', 'https:'].includes(url.protocol)) return;
  if (url.username || url.password || url.href.includes('*') || url.href.length > 131072) return;
  // Match patterns do not distinguish fragments. Never widen an image filter.
  if (allowData && url.hash) return;
  url.hash = '';
  return url.href;
}

function previewContent(values) {
  return {
    text: values.join('  ·  '),
    href: values.length === 1 ? webURL(values[0])?.href : undefined
  };
}

export async function clickedPreview(info, tabId) {
  const page = exactPattern(info.frameUrl || info.pageUrl);
  const image = exactPattern(info.srcUrl, true);
  const entry = entries.get(JSON.stringify([page, image]));
  if (entry?.id === info.menuItemId && entry.tabId === tabId) return entry;
  // The service worker may have gone idle while the native menu was open.
  const values = await chrome.tabs.sendMessage(tabId, {siteMenu:'cached-values', src:info.srcUrl},
    {frameId:info.frameId ?? 0}).catch(() => null);
  if (values?.length) return previewContent(values);
}

export function publishPreview(sender, src, values) {
  return change(async () => {
    const page = exactPattern(sender.url);
    const image = exactPattern(src, true);
    if (!page || !image) return;
    const key = JSON.stringify([page, image]);
    const previous = entries.get(key);
    if (!values?.length) {
      if (previous && previous.tabId === sender.tab.id) {
        await update(previous.id, hidden);
        entries.delete(key);
      }
      return;
    }
    const [active] = await chrome.tabs.query({active:true,lastFocusedWindow:true});
    if (active?.id !== sender.tab.id) return;
    if (!await chrome.permissions.contains({origins:[new URL(page).protocol + '//' + new URL(page).hostname + '/*']})) return;
    const {text, href} = previewContent(values);
    const title = text.replace(/[\r\n\t]+/g, ' ');
    if (previous?.text === text && previous.href === href && previous.tabId === active.id) return;
    let id = previous?.id || slots.find(slot => ![...entries.values()].some(entry => entry.id === slot));
    if (!id) {
      const [oldKey, oldest] = entries.entries().next().value;
      id = oldest.id;
      entries.delete(oldKey);
    }
    await update(id, {title,visible:true,documentUrlPatterns:[page],targetUrlPatterns:[image]});
    entries.set(key, {id,text,href,tabId:active.id});
  });
}

function forgetAll() {
  return change(async () => {
    // Chrome can keep native items across service worker restarts.
    await Promise.all(slots.map(id => update(id, hidden).catch(() => {})));
    entries.clear();
  });
}
forgetAll();
chrome.tabs.onActivated.addListener(forgetAll);
chrome.windows.onFocusChanged.addListener(forgetAll);
chrome.tabs.onRemoved.addListener(tabId => {
  if ([...entries.values()].some(entry => entry.tabId === tabId)) forgetAll();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && [...entries.values()].some(entry => entry.tabId === tabId)) forgetAll();
});
chrome.permissions.onRemoved.addListener(forgetAll);
