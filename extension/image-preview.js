// Executed in Chrome's isolated world. User-provided text is never parsed as HTML.
globalThis.shimaShowImagePreview = function (entries, anchor, notice) {
  globalThis.shimaDismissPreview?.();
  const host = document.createElement('div');
  host.popover = 'manual';
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:auto!important;margin:0!important;z-index:2147483647!important';
  const root = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
    :host { color-scheme:light }
    section { box-sizing:border-box; width:min(350px,calc(100vw - 16px)); max-height:calc(100vh - 20px);
      overflow:auto; border:1px solid #678680; border-radius:9px; background:#fbf7ed; color:#153f3d;
      box-shadow:0 5px 24px #0003; padding:14px 16px; font:15px/1.5 system-ui,sans-serif; }
    header,nav { display:flex; align-items:center; gap:12px }
    header { justify-content:space-between; padding-bottom:8px; border-bottom:2px solid #376461 }
    strong { font:600 17px/1.4 "Songti SC",serif }
    button,a { font:inherit; background:none; border:0; color:#184c50; cursor:pointer; padding:3px 0; }
    button:hover,a:hover { text-decoration:underline }
    article + article { border-top:1px solid #aab9ae; margin-top:9px }
    p { margin:10px 0 6px; white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; }
    nav { font-size:13px } header button { font-size:14px }
  `;
  const panel = document.createElement('section');
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label','二维码内容');
  const header = document.createElement('header');
  const title = document.createElement('strong');
  title.textContent = entries.length > 1 ? '二维码内容（' + entries.length + '）' : '二维码内容';
  const close = document.createElement('button');
  close.textContent = '关闭';
  header.append(title, close);
  panel.append(header);
  if (notice) {
    const message = document.createElement('p');
    message.textContent = notice;
    panel.append(message);
  }
  const listeners = new AbortController();
  function dismiss() {
    listeners.abort();
    host.remove();
    if (globalThis.shimaDismissPreview === dismiss) delete globalThis.shimaDismissPreview;
  }
  globalThis.shimaDismissPreview = dismiss;
  close.onclick = dismiss;
  for (const {text, href} of entries) {
    const article = document.createElement('article');
    const value = document.createElement('p');
    value.textContent = text;
    value.dir = 'auto';
    const actions = document.createElement('nav');
    const copy = document.createElement('button');
    copy.textContent = '复制原文';
    copy.onclick = async () => {
      try {
        const response = await chrome.runtime.sendMessage({siteMenu:'copy', text});
        copy.textContent = response?.ok ? '已复制' : '请选中原文复制';
      } catch {
        copy.textContent = '请选中原文复制';
      }
    };
    actions.append(copy);
    if (href) {
      const open = document.createElement('a');
      open.textContent = '转到网址';
      open.href = href;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      actions.append(open);
    }
    article.append(value, actions);
    panel.append(article);
  }
  root.append(style, panel);
  document.documentElement.append(host);
  host.showPopover();
  const {width, height} = panel.getBoundingClientRect();
  host.style.setProperty('left', Math.max(8, Math.min(anchor.x, innerWidth - width - 8)) + 'px','important');
  host.style.setProperty('top', Math.max(8, Math.min(anchor.y, innerHeight - height - 8)) + 'px','important');
  close.focus({preventScroll:true});
  document.addEventListener('pointerdown', event => {
    if (!event.composedPath().includes(host)) dismiss();
  }, {capture:true,signal:listeners.signal});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') dismiss();
  }, {capture:true,signal:listeners.signal});
};
