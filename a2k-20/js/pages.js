'use strict';

// Old query links still resolve, but the new pages display without a router.
const legacyPage = new URLSearchParams(location.search).get('page');
if (['venue', 'host', 'member', 'management'].includes(legacyPage) &&
    !location.pathname.endsWith('/' + legacyPage + '.html')) {
  location.replace(legacyPage + '.html');
}

function initImageFallbacks() {
  for (const img of document.querySelectorAll('img[data-fallback]')) {
    function fallback() {
      if (img.getAttribute('src') !== img.dataset.fallback) img.src = img.dataset.fallback;
    }
    img.addEventListener('error', fallback);
    if (img.complete && img.naturalWidth === 0) fallback();
  }
}

function initSectionTabs() {
  for (const group of document.querySelectorAll('[data-tab-set]')) {
    const buttons = [...group.querySelectorAll('[data-tab]')];
    const panels = [...group.querySelectorAll('.tab-panel')];
    function selectTab(id) {
      for (const button of buttons) {
        button.setAttribute('aria-pressed', String(button.dataset.tab === id));
      }
      for (const panel of panels) panel.hidden = panel.id !== id;
    }
    for (const button of buttons) {
      button.setAttribute('aria-controls', button.dataset.tab);
      button.addEventListener('click', () => selectTab(button.dataset.tab));
    }
    for (const button of group.querySelectorAll('[data-open-tab]')) {
      button.addEventListener('click', () => {
        selectTab(button.dataset.openTab);
        buttons.find(tab => tab.dataset.tab === button.dataset.openTab)?.focus();
      });
    }
  }
}

initSectionTabs();

initImageFallbacks();
