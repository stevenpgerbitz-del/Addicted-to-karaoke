/* Addicted to Karaoke - mobile bottom-nav fix, layer V89 (Milo, Nov 24, 2026).
   The site footer is built by a2k-site-v7.js as the last child of .app,
   AFTER the bottom nav — so on mobile it dangles below the bar in empty
   space instead of scrolling with the page. This layer moves it into the
   currently visible scroll container (home screen / venue screen /
   unified pages) so it slides behind the fixed bar like any other
   content, and keeps it there as screens change. Desktop is untouched:
   the layer only runs while the bottom nav is the mobile one, and moves
   the footer back to .app if the page ever leaves mobile layout. */
(function () {
  'use strict';
  function isMobileNav() {
    return !document.documentElement.classList.contains('a2k-desktop-live')
      && window.matchMedia('(max-width: 1023px)').matches;
  }
  function visibleContainer() {
    var venue = document.getElementById('venue-screen');
    if (venue && !venue.hidden) return venue;
    var home = document.getElementById('home-screen');
    if (home && !home.hidden) return home;
    return document.getElementById('unified-pages');
  }
  function placeFooter() {
    var footer = document.querySelector('.a2k-site-footer');
    if (!footer) return;
    if (!isMobileNav()) {
      var app = document.querySelector('.app');
      if (app && footer.parentElement !== app) app.appendChild(footer);
      return;
    }
    var dest = visibleContainer();
    if (!dest) return;
    if (footer.parentElement !== dest) dest.appendChild(footer);
  }
  /* Browser-toolbar lift (Nov 28, 2026): on Chrome/Android the address
     bar shrinks the VISUAL viewport while it is on screen, but
     position:fixed is laid out against the taller LAYOUT viewport —
     so the bottom nav (bottom:0) hangs below the visible area by the
     toolbar height and its labels are cut off until the user scrolls
     and the toolbar hides. Track the visual viewport and lift the bar
     by exactly the hidden amount. Where the two viewports agree the
     lift computes to 0 and nothing changes. */
  function liftNav() {
    var nav = document.getElementById('unified-nav');
    if (!nav) return;
    if (!isMobileNav() || !window.visualViewport) {
      if (nav.style.bottom) nav.style.bottom = '';
      return;
    }
    var vv = window.visualViewport;
    var lift = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    nav.style.bottom = lift + 'px';
  }
  function init() {
    placeFooter();
    liftNav();
    setTimeout(placeFooter, 1000);
    setTimeout(liftNav, 1000);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', liftNav);
      window.visualViewport.addEventListener('scroll', liftNav);
    }
    window.addEventListener('resize', liftNav);
    window.addEventListener('orientationchange', liftNav);
    /* Re-place when screens change (navigate() toggles [hidden]) and
       when the footer itself is created by the V7 layer. */
    new MutationObserver(function () { placeFooter(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    var app = document.querySelector('.app');
    if (app) {
      new MutationObserver(function () { placeFooter(); })
        .observe(app, { childList: true });
    }
    if (window.matchMedia) {
      window.matchMedia('(max-width: 1023px)').addEventListener('change', function () { placeFooter(); liftNav(); });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
