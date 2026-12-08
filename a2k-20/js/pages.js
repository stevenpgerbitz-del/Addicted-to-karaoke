'use strict';

// The prototype uses one shell and shareable page URLs, not duplicate templates.
const previewPages = new Map([
  ['home', 'Homepage development preview'],
  ['find', 'Find Karaoke'],
  ['venue', 'Venue profile'],
  ['host', 'KJ profile'],
  ['member', 'Member dashboard'],
  ['management', 'Management portal']
]);

function currentPreviewPage() {
  const page = new URLSearchParams(location.search).get('page');
  return previewPages.has(page) ? page : 'home';
}

function showPreviewPage(page) {
  for (const section of document.querySelectorAll('[data-preview-page]')) {
    section.hidden = section.dataset.previewPage !== page;
  }
  for (const link of document.querySelectorAll('[data-page-link]')) {
    if (link.dataset.pageLink === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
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
