'use strict';

// Preview-only profile paths. The custom 404 transfers direct visits to the existing shell.
const atkPreviewRoot=location.pathname.startsWith('/a2k-20/')?'/a2k-20/':'';
const atkValidSlug=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,249}$/.test(value);
function atkPathSlug(kind,path=location.pathname){
  if(!['hosts','venues'].includes(kind))return null;
  const match=path.match(new RegExp('^/a2k-20/'+kind+'/([a-z0-9][a-z0-9-]{0,249})/?$'));
  return match?match[1]:null;
}
function atkProfileHref(kind,slug){
  const page=kind==='hosts'?'host.html':'venue.html';
  if(!atkValidSlug(slug))return atkPreviewRoot+page;
  return atkPreviewRoot?atkPreviewRoot+kind+'/'+encodeURIComponent(slug)+'/':page+'?slug='+encodeURIComponent(slug);
}
function atkCanonicalProfile(path){
  if(!atkPreviewRoot||!path.startsWith(atkPreviewRoot))return;
  try{
    history.replaceState(null,'',path+location.hash);
    for(const a of document.querySelectorAll('a[href^="#"]'))a.setAttribute('href',location.pathname+location.search+a.getAttribute('href'));
  }catch{}
}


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
