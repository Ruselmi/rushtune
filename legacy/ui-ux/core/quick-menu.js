
/* ===== Menu titik tiga di toolbar atas + pill akun pojok kanan ===== */
(function () {
  function initTopMoreMenu() {
    var btns = [
      document.getElementById('btnTopMoreMenu'),
      document.getElementById('btnMobileTopMore')
    ].filter(Boolean);
    var menu = document.getElementById('topMoreMenu');
    if (!btns.length || !menu) return;
    // Angkat menu ke <body> supaya tidak terpotong overflow:hidden pada toolbar/stage.
    if (menu.parentElement !== document.body) document.body.appendChild(menu);
    menu.style.zIndex = '99999';
    var activeBtn = btns[0];
    var close = function () {
      if (menu.hidden) return;
      menu.hidden = true;
      btns.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    };
    var position = function (anchor) {
      var r = (anchor || activeBtn).getBoundingClientRect();
      var mw = Math.min(256, Math.max(190, window.innerWidth - 16));
      menu.style.position = 'fixed';
      menu.style.width = mw + 'px';
      var left = (r.left < window.innerWidth / 2)
        ? Math.max(8, Math.min(window.innerWidth - mw - 8, r.left))
        : Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw));
      if (r.width === 0 && r.height === 0) left = 12;
      menu.style.left = Math.round(left) + 'px';
      menu.style.top = Math.round((r.bottom || 52) + 8) + 'px';
    };
    var open = function (anchor) {
      activeBtn = anchor || btns[0];
      position(activeBtn);
      menu.hidden = false;
      btns.forEach(function (b) { b.setAttribute('aria-expanded', b === activeBtn ? 'true' : 'false'); });
    };
    btns.forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!menu.hidden && activeBtn === b) close();
        else open(b);
      });
    });
    menu.addEventListener('click', function (e) {
      var item = e.target.closest ? e.target.closest('.top-more-item') : null;
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      close();
      var action = item.getAttribute('data-top-action');
      var view = item.getAttribute('data-top-view');
      var targetId = item.getAttribute('data-top-target');
      if (action === 'wrapped') {
        if (window.openRushtifyWrapped) window.openRushtifyWrapped();
        else if (document.getElementById('btnOpenWrappedModal')) document.getElementById('btnOpenWrappedModal').click();
        return;
      }
      if (action === 'lite') {
        if (window.AndroidApp && window.AndroidApp.openLiteComposeUi) window.AndroidApp.openLiteComposeUi();
        else if (window.switchView) window.switchView('settings');
        return;
      }
      if (view && window.switchView) {
        window.switchView(view);
        return;
      }
      if (targetId) {
        var target = document.getElementById(targetId);
        if (target) target.click();
      }
    });
    document.addEventListener('click', function (e) {
      if (menu.hidden) return;
      var insideBtn = btns.some(function (b) { return e.target === b || b.contains(e.target); });
      if (insideBtn || menu.contains(e.target)) return;
      close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { close(); try { activeBtn.focus(); } catch (_) {} }
    });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', function (e) {
      if (!menu.hidden && e.target !== menu && !(e.target && menu.contains && menu.contains(e.target))) close();
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTopMoreMenu);
  else initTopMoreMenu();
})();
