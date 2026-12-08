'use strict';

// The state registry supports every state; footer links reflect listing coverage.
const states = new Map([
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'],
  ['CA', 'California'], ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'],
  ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'],
  ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'],
  ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'],
  ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'],
  ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'],
  ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'],
  ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
  ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'], ['WY', 'Wyoming']
]);

const form = document.getElementById('discovery-form');
const searchInput = document.getElementById('search');
const stateInput = document.getElementById('state');
const nightFilters = document.querySelector('.night-filters');
const nightButtons = [...nightFilters.querySelectorAll('[data-night-filter]')];
let selectedNight = 'all';
const listings = [...document.querySelectorAll('#listings .listing')];
const status = document.getElementById('result-status');
const emptyState = document.getElementById('empty-state');
const title = document.getElementById('find-title');
const regionTitle = document.getElementById('region-title');
const findSection = document.getElementById('find');
const homeSections = document.querySelectorAll('[data-home-only]');
const stateLinks = document.getElementById('state-links');

// Both views use the same listing elements and filtering logic.
const results = document.getElementById('listings');
const viewToggle = document.querySelector('.view-toggle');
const viewButtons = [...viewToggle.querySelectorAll('[data-view]')];

function setView(view, remember = false) {
  const selected = view === 'list' ? 'list' : 'cards';
  results.classList.toggle('list', selected === 'list');
  for (const button of viewButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.view === selected));
  }
  if (remember) {
    try { localStorage.setItem('a2k.discovery.view', selected); }
    catch { /* Browsing still works when storage is unavailable. */ }
  }
}

function initView() {
  let preferred = 'cards';
  try { preferred = localStorage.getItem('a2k.discovery.view') || preferred; }
  catch { /* Use the default when storage is unavailable. */ }
  setView(preferred);
  for (const button of viewButtons) {
    button.addEventListener('click', () => setView(button.dataset.view, true));
  }
  viewToggle.hidden = false;
}

function stateFromUrl() {
  const code = (new URLSearchParams(location.search).get('state') || '').toUpperCase();
  return states.has(code) ? code : 'all';
}

function renderStateDirectory() {
  const coveredStates = new Set(listings.map(listing => listing.dataset.state));
  stateLinks.replaceChildren();
  for (const [code, name] of states) {
    stateInput.add(new Option(name, code));
    if (!coveredStates.has(code)) continue;

    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `index.html?state=${code}#find`;
    link.textContent = name;
    link.dataset.state = code;
    item.append(link);
    stateLinks.append(item);
  }
  stateLinks.closest('nav').hidden = stateLinks.childElementCount === 0;
}

function setNight(night) {
  selectedNight = night;
  for (const button of nightButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.nightFilter === selectedNight));
  }
  filterListings();
}

function filterListings() {
  const query = searchInput.value.trim().toLowerCase();
  const state = stateInput.value;
  let count = 0;

  for (const listing of listings) {
    const searchableText = `${listing.textContent} ${listing.dataset.zip} ${states.get(listing.dataset.state)}`.toLowerCase();
    const matchesSearch = query === '' || searchableText.includes(query);
    const matchesState = state === 'all' || listing.dataset.state === state;
    const matchesNight = selectedNight === 'all' || listing.dataset.night === selectedNight;
    const visible = matchesSearch && matchesState && matchesNight;
    listing.hidden = !visible;
    if (visible) count += 1;
  }

  status.textContent = `${count} sample ${count === 1 ? 'listing' : 'listings'}`;
  emptyState.textContent = state !== 'all' && !listings.some(listing => listing.dataset.state === state)
    ? `No sample listings for ${states.get(state)} yet. This does not indicate actual state coverage.`
    : 'No sample listings match. Try a different search or clear the filters.';
  emptyState.hidden = count !== 0;
  results.hidden = count === 0;
}

function renderRegion() {
  const state = stateFromUrl();
  const regional = state !== 'all';
  const page = location.pathname.endsWith('/find.html') || new URLSearchParams(location.search).get('page') === 'find' ? 'find' : 'home';
  stateInput.value = state;
  for (const section of homeSections) section.hidden = regional || page === 'find';
  title.hidden = regional || page === 'find';
  regionTitle.hidden = !regional && page !== 'find';
  regionTitle.textContent = regional ? `Karaoke in ${states.get(state)}` : 'Find Karaoke';
  findSection.setAttribute('aria-labelledby', regional || page === 'find' ? 'region-title' : 'find-title');
  document.title = `${regional ? regionTitle.textContent : page === 'find' ? 'Find Karaoke' : 'Homepage development preview'} | Addicted to Karaoke (preview)`;
  for (const link of stateLinks.querySelectorAll('a')) {
    if (link.dataset.state === state) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  filterListings();
}

function selectRegion() {
  const url = new URL(location.href);
  if (stateInput.value === 'all') url.searchParams.delete('state');
  else url.searchParams.set('state', stateInput.value);
  url.hash = 'find';
  if (url.href !== location.href) history.pushState(null, '', url);
  renderRegion();
}

initView();
renderStateDirectory();
renderRegion();
form.addEventListener('submit', event => {
  event.preventDefault();
  selectRegion();
});
searchInput.addEventListener('input', filterListings);
stateInput.addEventListener('change', selectRegion);
for (const button of nightButtons) {
  button.addEventListener('click', () => setNight(button.dataset.nightFilter));
}
nightFilters.hidden = false;
form.addEventListener('reset', event => {
  event.preventDefault();
  // Clear the search without abandoning the current region.
  searchInput.value = '';
  setNight('all');
});
window.addEventListener('popstate', renderRegion);
