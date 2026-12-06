// Prepare a native menu label on opted-in sites. Never intercept the right click.
(() => {
  if (globalThis.shimaSiteMenu) return;
  const events = new AbortController();
  const options = {capture:true, signal:events.signal};
  const cache = new WeakMap();
  const send = message => chrome.runtime.sendMessage(message);
  function stop() {
    events.abort();
    chrome.runtime.onMessage.removeListener(onMessage);
    delete globalThis.shimaSiteMenu;
  }
  function onMessage(message, sender, reply) {
    if (message.siteMenu === 'cached-values') {
      const image = [...document.images].find(img =>
        img.currentSrc === message.src && cache.get(img)?.src === message.src);
      if (!image) return;
      cache.get(image).result.then(reply);
      return true;
    }
    if (message.siteMenu === 'permission-removed' && message.pattern === location.protocol + '//' + location.hostname + '/*') stop();
  }
  globalThis.shimaSiteMenu = true;
  chrome.runtime.onMessage.addListener(onMessage);

  async function decode(img, src) {
    let pixels = globalThis.shimaImagePixels(img);
    if (pixels?.crop && /^https?:/.test(src)) {
      const anonymous = new Image();
      anonymous.crossOrigin = 'anonymous';
      anonymous.referrerPolicy = 'no-referrer';
      anonymous.src = src;
      await anonymous.decode();
      pixels = globalThis.shimaImagePixels(anonymous);
    }
    if (!pixels?.source) return [];
    const values = await send({siteMenu:'decode', source:pixels.source});
    return values || [];
  }
  async function prepare(img, refresh = false) {
    if (!chrome.runtime.id || !img?.naturalWidth || document.hidden) return;
    const src = img.currentSrc || img.src;
    let entry = cache.get(img);
    if (!entry || refresh || entry.src !== src) {
      if (entry) await send({siteMenu:'label', src:entry.src, values:[]});
      entry = {src, result:decode(img, src).catch(() => [])};
      cache.set(img, entry);
    }
    const values = await entry.result;
    if (!events.signal.aborted && img.isConnected && !document.hidden && cache.get(img) === entry && img.currentSrc === src) {
      await send({siteMenu:'label',src,values});
    }
  }
  function prepareMarked(img, refresh) {
    if (img instanceof HTMLImageElement && /二维码|qr(?:[\s_-]*code)?/i.test(img.alt + ' ' + img.id + ' ' + img.getAttribute('src')?.slice(0,300))) {
      prepare(img, refresh).catch(() => {});
    }
  }
  function warmPage() {
    if (document.hidden) return;
    for (const img of document.images) prepareMarked(img, false);
  }
  document.addEventListener('load', event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && (cache.has(img) || img.matches(':hover'))) prepare(img, true).catch(() => {});
    else prepareMarked(img, true);
  }, options);
  for (const name of ['pointerover','pointerdown','focusin']) {
    document.addEventListener(name, event => {
      if (!event.isTrusted) return;
      const img = event.composedPath().find(node => node instanceof HTMLImageElement);
      if (img) prepare(img).catch(() => {});
    }, options);
  }
  document.addEventListener('visibilitychange', warmPage, options);
  window.addEventListener('focus', warmPage, {signal:events.signal});
  warmPage();
})();
