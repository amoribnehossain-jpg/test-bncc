// Best-effort Netlify badge suppression: removes/hides Netlify badge DOM elements if present.
(function () {
  var selectors = [
    '#nl-badge-frame',
    '#nl-badge',
    'iframe[title="Powered by Netlify"]',
    'iframe[src*="netlify"]',
    '[id*="nl-badge"]',
    '[class*="nl-badge"]'
  ];

  function hideNetlifyBadge() {
    selectors.forEach(function (sel) {
      document.querySelectorAll(sel).forEach(function (el) {
        el.remove();
      });
    });
  }

  var style = document.createElement('style');
  style.textContent =
    selectors.join(',') +
    '{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}';
  document.head.appendChild(style);

  hideNetlifyBadge();

  var observer = new MutationObserver(hideNetlifyBadge);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  window.addEventListener('load', hideNetlifyBadge);
  setTimeout(hideNetlifyBadge, 1500);
  setTimeout(hideNetlifyBadge, 3500);
})();
