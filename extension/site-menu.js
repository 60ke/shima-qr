// Registered only for sites the user enabled in the toolbar popup.
(() => {
  if (globalThis.shimaSiteMenu) return;
  const events = new AbortController();
  let revision = 0;
  let pendingCrop;
  const invalidate = () => { revision++; };
  document.addEventListener('pointerdown', invalidate, {capture:true,signal:events.signal});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') invalidate();
  }, {capture:true,signal:events.signal});

  function stop() {
    invalidate();
    events.abort();
    globalThis.shimaDismissPreview?.();
    chrome.runtime.onMessage.removeListener(onMessage);
    delete globalThis.shimaSiteMenu;
  }
  function onMessage(message, sender, reply) {
    if (message.siteMenu === 'confirm-crop' && pendingCrop?.run === message.run && revision === message.run) {
      const {img, url} = pendingCrop;
      reply(img.isConnected && (img.currentSrc || img.src) === url
        ? globalThis.shimaImagePixels(img, true)?.crop ?? null : null);
    }
    if (message.siteMenu === 'permission-removed' && message.pattern === location.protocol + '//' + location.hostname + '/*') stop();
  }
  globalThis.shimaSiteMenu = true;
  chrome.runtime.onMessage.addListener(onMessage);

  document.addEventListener('contextmenu', async event => {
    if (!event.isTrusted || event.shiftKey || !chrome.runtime.id) return;
    const img = event.composedPath().find(node => node instanceof HTMLImageElement);
    if (!img?.naturalWidth) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    globalThis.shimaDismissPreview?.();
    const run = ++revision;
    const anchor = {x:event.clientX+3, y:event.clientY+3};
    const url = img.currentSrc || img.src;
    let notice, entries = [];
    try {
      const pixels = globalThis.shimaImagePixels(img);
      if (!pixels) throw new Error();
      if (pixels.crop) {
        // Let Chrome paint the page after the preceding preview disappears.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (revision !== run) return;
        pendingCrop = {run, img, url};
      }
      let result = await chrome.runtime.sendMessage({siteMenu:'read', run, ...pixels});
      // Some CDNs explicitly allow anonymous canvas reads even without an activeTab grant.
      if (result?.retryAnonymous && /^https?:\/\//i.test(url)) {
        const anonymous = new Image();
        anonymous.crossOrigin = 'anonymous';
        anonymous.referrerPolicy = 'no-referrer';
        anonymous.src = url;
        await anonymous.decode();
        result = await chrome.runtime.sendMessage({siteMenu:'read', ...globalThis.shimaImagePixels(anonymous)});
      }
      if (!result?.ok) throw new Error();
      entries = result.entries;
      if (!entries.length) notice = '这张图片里没有识别到二维码。';
    } catch {
      notice = '无法读取这张图片。按住 Shift 右键，选择「拾码」里的「复制」或「转到」。';
    }
    if (pendingCrop?.run === run) pendingCrop = undefined;
    if (run === revision && img.isConnected && (img.currentSrc || img.src) === url) {
      globalThis.shimaShowImagePreview(entries, anchor, notice);
    }
  }, {capture:true,signal:events.signal});
})();
