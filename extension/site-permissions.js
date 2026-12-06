const scripts = ['image-pixels.js','image-preview.js','site-menu.js'];
const idFor = pattern => 'qr-site-' + encodeURIComponent(pattern);
const isSingleSite = pattern => /^https?:\/\/[^/*]+\/\*$/.test(pattern);

async function enable(pattern) {
  if (!isSingleSite(pattern)) return;
  const id = idFor(pattern);
  if (!(await chrome.scripting.getRegisteredContentScripts({ids:[id]})).length) {
    await chrome.scripting.registerContentScripts([{id,matches:[pattern],js:scripts,allFrames:true,runAt:'document_start'}]);
  }
  // Registration covers future documents. Also activate the already-open pages.
  for (const tab of await chrome.tabs.query({url:pattern})) {
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:scripts}).catch(() => {});
  }
}

async function disable(pattern) {
  if (!isSingleSite(pattern)) return;
  const id = idFor(pattern);
  if ((await chrome.scripting.getRegisteredContentScripts({ids:[id]})).length) {
    await chrome.scripting.unregisterContentScripts({ids:[id]});
  }
  // A site grant may already be gone. Let live scripts on that origin detach themselves.
  for (const tab of await chrome.tabs.query({})) {
    await chrome.tabs.sendMessage(tab.id,{siteMenu:'permission-removed',pattern}).catch(() => {});
  }
}

chrome.permissions.onAdded.addListener(({origins=[]}) => { origins.forEach(pattern => enable(pattern).catch(console.error)); });
chrome.permissions.onRemoved.addListener(({origins=[]}) => { origins.forEach(pattern => disable(pattern).catch(console.error)); });
chrome.runtime.onInstalled.addListener(async () => {
  const {origins} = await chrome.permissions.getAll();
  for (const pattern of origins) await enable(pattern);
});
