// Install page only: move the instructions for the visitor's own browser to the top.
// Nothing is stored or sent; the browser name is read from the user agent and used on this page.
(() => {
  const list = document.querySelector('.browsers');
  if (!list) return;
  const ua = navigator.userAgent;
  const which = /Firefox\//.test(ua) ? 'firefox'
    : /Edg\//.test(ua) ? 'edge'
    : /Chrome\//.test(ua) ? 'chrome'
    : /Safari\//.test(ua) ? 'safari'
    : null;
  const mine = which && list.querySelector(`[data-browser="${which}"]`);
  if (mine) mine.setAttribute('data-yours', '');
})();
