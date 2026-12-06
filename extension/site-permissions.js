const scripts = ['image-pixels.js','site-menu.js'];
const idFor = pattern => 'qr-site-' + encodeURIComponent(pattern);
const isSingleSite = pattern => /^https?:\/\/[^/*]+\/\*$/.test(pattern);

async function enable(pattern) {
  if (!isSingleSite(pattern)) return;
  const id = idFor(pattern);
  const spec = {id,matches:[pattern],js:scripts,allFrames:true,runAt:'document_start'};
  const [previous] = await chrome.scripting.getRegisteredContentScripts({ids:[id]});
  if (!previous) await chrome.scripting.registerContentScripts([spec]);
  else if (JSON.stringify(previous.js) !== JSON.stringify(scripts)) await chrome.scripting.updateContentScripts([spec]);
  // Registration covers future documents. Also activate the already-open pages.
  for (const tab of await chrome.tabs.query({url:pattern})) {
    await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:scripts}).catch(() => {});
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
async function restoreSites() {
  const {origins} = await chrome.permissions.getAll();
  for (const pattern of origins) await enable(pattern);
}
chrome.runtime.onInstalled.addListener(restoreSites);
chrome.runtime.onStartup.addListener(restoreSites);
