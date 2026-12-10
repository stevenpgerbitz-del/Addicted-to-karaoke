'use strict';

// Both result layouts render the same published venue records.
const form = document.getElementById('discovery-form');
const searchInput = document.getElementById('search');
const nearbyDistance = document.getElementById('nearby-distance');
const nightFilters = document.querySelector('.night-filters');
const nightButtons = [...nightFilters.querySelectorAll('[data-night-filter]')];
const status = document.getElementById('result-status');
const emptyState = document.getElementById('empty-state');
const title = document.getElementById('find-title');
const regionTitle = document.getElementById('region-title');
const findSection = document.getElementById('find');
const homeSections = document.querySelectorAll('[data-home-only]');
const results = document.getElementById('listings');
const viewToggle = document.querySelector('.view-toggle');
const viewButtons = [...viewToggle.querySelectorAll('[data-view]')];
const moreButton = document.getElementById('more-results');
const dateNote = document.getElementById('date-note');
const initialLimit = 6;
const pageSize = 24;
let selectedNight = 'tonight';
let nightExplicit = false;
let venues = [];
let eventsByVenue = new Map();
let loadState = 'loading';
let eventsAvailable = true;
let visibleLimit = initialLimit;

// A visitor's position stays in memory only; never send it to the API or store it.
let nearbyPosition = null;
let nearbyRequest = 0;
let nearbyPending = false;
const nearbyButton = document.getElementById('nearby-button');
const nearbyRadius = document.getElementById('nearby-radius');
const nearbyStatus = document.getElementById('nearby-status');
const nearbyControls = document.getElementById('nearby-controls');
const allowedRadii = [5, 10, 25, 50];

function validCoordinates(latitude, longitude) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

function distanceMiles(origin, venue) {
  if (!origin || !venue || !validCoordinates(origin.latitude, origin.longitude) ||
      !validCoordinates(venue.latitude, venue.longitude)) return null;
  const radians = degrees => degrees * Math.PI / 180;
  const dLat = radians(venue.latitude - origin.latitude);
  const dLon = radians(venue.longitude - origin.longitude);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(origin.latitude)) * Math.cos(radians(venue.latitude)) * Math.sin(dLon / 2) ** 2;
  return 3958.7613 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

function selectedRadius() {
  const value = Number(nearbyRadius.value);
  return allowedRadii.includes(value) ? value : 25;
}

function setNearbyControls(message) {
  nearbyButton.textContent = nearbyPending ? 'Cancel location request' :
    nearbyPosition ? 'Turn off Near Me' : 'Near Me';
  nearbyButton.setAttribute('aria-pressed', String(Boolean(nearbyPosition)));
  nearbyRadius.disabled = !nearbyPosition;
  nearbyDistance.hidden = !nearbyPosition;
  nearbyStatus.textContent = message || '';
  nearbyStatus.hidden = !message;
}

function clearNearby(resetRadius = false) {
  nearbyRequest += 1; // Ignore late browser callbacks after Clear or Cancel.
  nearbyPending = false;
  nearbyPosition = null;
  if (resetRadius) nearbyRadius.value = '25';
  setNearbyControls();
}

function requestNearby() {
  if (nearbyPending || nearbyPosition) {
    clearNearby();
    filterListings();
    return;
  }
  if (!navigator.geolocation || !window.isSecureContext) {
    setNearbyControls('Location is unavailable. You can still search by city, venue, ZIP or host.');
    return;
  }
  const request = ++nearbyRequest;
  nearbyPending = true;
  setNearbyControls('Finding your location…');
  const failed = error => {
    if (request !== nearbyRequest) return;
    nearbyPending = false;
    nearbyPosition = null;
    setNearbyControls(error && error.code === 1
      ? 'Location permission was declined. Search by city or ZIP instead.'
      : 'Location could not be found. Try again or search by city or ZIP.');
    filterListings();
  };
  try {
    navigator.geolocation.getCurrentPosition(position => {
      if (request !== nearbyRequest) return;
      const {latitude, longitude} = position.coords;
      if (!validCoordinates(latitude, longitude)) { failed(); return; }
      nearbyPosition = {latitude, longitude};
      nearbyPending = false;
      expandSearch();
      setNearbyControls();
      filterListings();
    }, failed, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
  } catch { failed(); }
}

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

// Calendar dates for recurring nights use the visitor's local date. Explicitly
// dated events use their recorded event timezone. Venue timezone data is a later milestone.
function matchingSessions(venue, mode) {
  return venueSessions(venue, mode, eventsByVenue.get(venue.id) || []);
}

// Match the venue profile's Sunday–Saturday calendar convention.
function listingWeekTargets(sessions, today) {
  const start = new Date(today + 'T12:00:00Z');
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  return weekdays.map((day, i) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + i);
    const key = date.toISOString().slice(0,10);
    return sessions.some(s => s.special ? s.key === key : s.day === day);
  });
}

function listingWeek(venue) {
  const week = element('div', 'listing-week');
  week.setAttribute('role', 'group');
  week.setAttribute('aria-label', 'Karaoke nights this week');
  const targets = listingWeekTargets(matchingSessions(venue, 'all'), dayKey(new Date()));
  ['S','M','T','W','TH','F','SA'].forEach((label, i) => {
    const active = targets[i];
    const day = element('span', 'venue-week-day' + (active ? ' has-karaoke' : ''), label);
    const description = weekdays[i] + (active ? ': karaoke scheduled' : eventsAvailable ? ': no karaoke listed' : ': schedule incomplete');
    day.setAttribute('role', 'img');
    day.setAttribute('aria-label', description);
    day.title = description;
    week.append(day);
  });
  return week;
}


// Read visible assignments in bounded batches; the same server projection powers venue details.
let visibleHostsByVenue=new Map(),hostAssignmentsAvailable=true,hostAuthInvalidated=false;
async function loadDiscoveryHosts(publicRows) {
  let identity;
  try {
    const client=await atkAccountClient();
    client.auth.onAuthStateChange((event,session)=>{
      if(identity!==undefined&&memberIdentity(session)!==identity){
        hostAuthInvalidated=true;visibleHostsByVenue.clear();results.replaceChildren();location.reload();
      }
    });
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    identity=memberIdentity(data.session);
    const token=identity?data.session.access_token:null;
    if(identity&&!token)throw Error('Session unavailable');
    const ids=[...new Set(publicRows.map(v=>v.id).filter(hostUuid))],index=new Map();
    for(let i=0;i<ids.length;i+=100){
      const chunk=ids.slice(i,i+100),allowed=new Set(chunk);
      for(let offset=0;;offset+=200){
        if(hostAuthInvalidated)return;
        const q=new URLSearchParams({order:'venue_id.asc,day_of_week.asc,start_at.asc,end_at.asc,host_user_id.asc',limit:'200',offset:String(offset)});
        const response=await fetch(publicApi+'rpc/a2k_visible_hosts_for_venues?'+q,{
          method:'POST',headers:{apikey:publicKey,Accept:'application/json','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
          body:JSON.stringify({p_venue_ids:chunk}),credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)
        });
        if(!response.ok)throw Error('Host assignments unavailable');
        const rows=await response.json();
        if(!Array.isArray(rows))throw Error('Invalid host assignments');
        for(const r of rows){if(!allowed.has(r.venue_id))continue;if(!index.has(r.venue_id))index.set(r.venue_id,[]);index.get(r.venue_id).push(r);}
        if(rows.length<200)break;
      }
    }
    if(!hostAuthInvalidated)visibleHostsByVenue=index;
  }catch{hostAssignmentsAvailable=false;visibleHostsByVenue.clear();}
}
function listingAssignedHosts(venue,session){
  return session?matchingHosts(session,visibleHostsByVenue.get(venue.id)||[]):[];
}

function listingCard(venue, sessions, miles = null) {
  const article = element('article', 'listing');
  article.dataset.state = venue.state;
  const identity = element('div', 'listing-identity');
  const heading=element('h3','');
  if(venue.slug){
    const link=element('a','listing-venue-link listing-link',venue.name);
    link.href='venue.html?slug='+encodeURIComponent(venue.slug);
    heading.append(link);
    article.classList.add('listing-navigable');
  }else heading.textContent=venue.name;
  identity.append(heading,element('p','',[venue.city,venue.state].filter(Boolean).join(', ')));
  if (miles !== null) identity.append(element('p', 'listing-distance', miles < 0.05 ? 'Less than 0.1 mi away' : miles.toFixed(1) + ' mi away'));
  const first = sessions[0];
  const time = element('p', 'listing-time');
  const clock = element('span', 'listing-clock');
  const records = verifiedShows(venue, first);
  clock.append(element('span', 'listing-clock-text', first?.time || 'Check schedule'));
  const label = element('span', 'listing-date', first ? first.day + (first.special ? ' · Special event' : '') : 'No night listed');
  time.append(clock, label);
  const host = element('div', 'listing-host');
  const assigned=listingAssignedHosts(venue,first);
  const provider=typeof first?.host==='string'?first.host.trim():'';
  for(const r of assigned)host.append(scheduleHostLink(r));
  if(provider&&!assigned.some(r=>r.host_name.toLowerCase()===provider.toLowerCase()))
    host.append(element('p','listing-provider',assigned.length?provider:'Hosted by '+provider));
  else if(!provider&&!assigned.length)host.append(element('p','','Host not listed'));
  if (records.length) host.append(verificationBadge(records, first));
  article.append(identity, listingWeek(venue), time, host);
  return article;
}

function filterListings() {
  if (loadState !== 'ready'||hostAuthInvalidated) return;
  const query = searchInput.value.trim();
  const matches = [];
  for (const venue of venues) {
    const sessions = matchingSessions(venue, selectedNight);
    if (selectedNight !== 'all' && !sessions.length) continue;
    const allSessions=matchingSessions(venue,'all');
    const searchableHosts=allSessions.flatMap(night=>[night.host,...listingAssignedHosts(venue,night).map(r=>r.host_name)]);
    if (!matchesKaraokeSearch(venue, query, searchableHosts)) continue;
    const miles = nearbyPosition ? distanceMiles(nearbyPosition, venue) : null;
    if (nearbyPosition && (miles === null || miles > selectedRadius())) continue;
    matches.push({venue, sessions, miles});
  }
  if (nearbyPosition) matches.sort((a,b) => a.miles - b.miles);
  results.replaceChildren(...matches.slice(0, visibleLimit).map(item => listingCard(item.venue, item.sessions, item.miles)));
  const nightLabels = { tonight: ' tonight', tomorrow: ' tomorrow', weekend: ' this weekend', all: '' };
  status.textContent = matches.length + ' published ' + (matches.length === 1 ? 'venue' : 'venues') + nightLabels[selectedNight] +
    (nearbyPosition ? ' within ' + selectedRadius() + ' miles' : '') +
    (matches.length > visibleLimit ? ' · Showing ' + visibleLimit : '');
  emptyState.textContent = nearbyPosition
    ? 'No matching venues within ' + selectedRadius() + ' miles. Try a larger distance, a different night or clear other search filters.'
    : selectedNight === 'tonight' && !query
    ? 'No karaoke nights listed for tonight. Try Tomorrow, This weekend or Any night.'
    : 'No matching published venues. Try another search or filter.';
  emptyState.hidden = matches.length !== 0;
  results.hidden = matches.length === 0;
  moreButton.hidden = matches.length <= visibleLimit;
}

function updateDateNote() {
  dateNote.textContent = 'Recurring nights use your local calendar date; special events use their listed timezone. Schedules may change. ' +
    (eventsAvailable ? '' : 'Special events are temporarily unavailable. ') +
    (hostAssignmentsAvailable ? '' : 'Individual host information temporarily unavailable.');
}

function updateNightButtons() {
  for (const button of nightButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.nightFilter === selectedNight));
  }
}

function setNight(night) {
  selectedNight = night;
  nightExplicit = true;
  visibleLimit = pageSize;
  updateNightButtons();
  filterListings();
}

// The initial Tonight filter is a suggestion, not a restriction on a new search.
// Preserve a night filter if the visitor explicitly selected it.
function expandSearch() {
  visibleLimit = pageSize;
  if (!nightExplicit) selectedNight = 'all';
  updateNightButtons();
}

function renderRegion() {
  const state = stateFromUrl();
  const regional = state !== 'all' && normalizeSearch(searchInput.value) === normalizeSearch(states.get(state));
  const dedicated = location.pathname.endsWith('/find.html') || new URLSearchParams(location.search).get('page') === 'find';
  for (const section of homeSections) section.hidden = regional || dedicated;
  title.hidden = regional || dedicated;
  regionTitle.hidden = !regional && !dedicated;
  regionTitle.textContent = regional ? 'Karaoke in ' + states.get(state) : 'Find Karaoke';
  findSection.setAttribute('aria-labelledby', regional || dedicated ? 'region-title' : 'find-title');
  document.title = (regional ? regionTitle.textContent : dedicated ? 'Find Karaoke' : 'Homepage development preview') + ' | Addicted to Karaoke';
  for (const link of document.querySelectorAll('#state-links a')) {
    const code = new URL(link.href).searchParams.get('state');
    if (code === state) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  updateNightButtons();
  filterListings();
}

function selectRegion() {
  const url = new URL(location.href);
  const query = searchInput.value.trim();
  if (normalizeSearch(query) !== normalizeSearch(states.get(stateFromUrl()))) url.searchParams.delete('state');
  if (query) url.searchParams.set('q',query); else url.searchParams.delete('q');
  url.hash = 'find';
  if (url.href !== location.href) history.pushState(null, '', url);
  expandSearch();
  renderRegion();
}

function restoreQuery() {
  searchInput.value = new URLSearchParams(location.search).get('q') ?? (states.get(stateFromUrl()) || '');
}
restoreQuery();
renderSearchTerms();
initView();
if (new URLSearchParams(location.search).get('night') === 'all') {
  selectedNight = 'all';
  nightExplicit = true;
  visibleLimit = pageSize;
} else if (searchInput.value.trim()) expandSearch();
renderRegion();
form.addEventListener('submit', event => { event.preventDefault(); selectRegion(); });
searchInput.addEventListener('input', () => { expandSearch(); renderRegion(); });
for (const button of nightButtons) button.addEventListener('click', () => setNight(button.dataset.nightFilter));
nightFilters.hidden = false;
nearbyControls.hidden = false;
nearbyButton.addEventListener('click', requestNearby);
nearbyRadius.addEventListener('change', () => { visibleLimit = pageSize; filterListings(); });
form.addEventListener('reset', event => {
  event.preventDefault();
  searchInput.value = states.get(stateFromUrl()) || '';
  const url = new URL(location.href); url.searchParams.delete('q'); history.replaceState(null,'',url);
  clearNearby(true);
  nightExplicit = false;
  const browseAll = stateFromUrl() !== 'all' || new URLSearchParams(location.search).get('night') === 'all';
  selectedNight = browseAll ? 'all' : 'tonight';
  visibleLimit = browseAll ? pageSize : initialLimit;
  updateNightButtons();
  renderRegion();
});
moreButton.addEventListener('click', () => { visibleLimit += pageSize; filterListings(); });
window.addEventListener('popstate', () => {
  restoreQuery();
  if (searchInput.value.trim()) expandSearch();
  else if (!nightExplicit) { selectedNight = 'tonight'; visibleLimit = initialLimit; }
  renderRegion();
});

async function loadDirectory() {
  try {
    const specialEvents = readPublicRows('karaoke_special_events', {
      select: 'id,venue_id,start_at,end_at,timezone,host_name,event_verification',
      status: 'eq.published'
    }).catch(() => { eventsAvailable = false; return []; });
    const [publicRows, events] = await Promise.all([publicVenues, specialEvents]);
    venues = publicRows.map(venue => ({...venue, state: String(venue.state || '').toUpperCase()}))
      .sort((a,b) => String(a.state).localeCompare(String(b.state)) ||
        String(a.city || '').localeCompare(String(b.city || '')) || String(a.name).localeCompare(String(b.name)));
    for (const event of events) {
      if (!eventsByVenue.has(event.venue_id)) eventsByVenue.set(event.venue_id, []);
      eventsByVenue.get(event.venue_id).push(event);
    }
    await loadDiscoveryHosts(publicRows);
    if(hostAuthInvalidated)return;
    loadState = 'ready';
    const venueCount = document.getElementById('live-venue-count');
    const stateCount = document.getElementById('live-state-count');
    if (venueCount) venueCount.textContent = venues.length;
    if (stateCount) stateCount.textContent = new Set(venues.map(venue => venue.state).filter(code => states.has(code))).size;
    updateDateNote();
    renderRegion();
  } catch (error) {
    loadState = 'failed';
    status.textContent = 'Venue listings temporarily unavailable';
    emptyState.textContent = 'Unable to load the live directory. Refresh to try again.';
    emptyState.hidden = false;
    results.hidden = true;
    moreButton.hidden = true;
    console.warn('Public venue directory unavailable', error);
  }
}

// Existing production endpoint returns public aggregate counts only.
async function loadCommunityCounts() {
  const members = document.getElementById('live-member-count');
  const reviews = document.getElementById('live-review-count');
  if (!members || !reviews) return;
  try {
    const response = await fetch(publicApi + 'rpc/atk_home_community_counts', {
      headers: { apikey: publicKey, Accept: 'application/json' },
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('Community totals request failed: ' + response.status);
    const payload = await response.json();
    const counts = Array.isArray(payload) ? payload[0] : payload;
    for (const [key, field] of [['members', members], ['reviews', reviews]]) {
      const value = counts?.[key];
      if (value !== null && value !== undefined && value !== '' &&
          Number.isSafeInteger(Number(value)) && Number(value) >= 0) {
        field.textContent = Number(value).toLocaleString('en-US');
      } else {
        field.textContent = '—';
        field.setAttribute('title', 'Count temporarily unavailable');
      }
    }
  } catch (error) {
    for (const field of [members, reviews]) field.setAttribute('title', 'Count temporarily unavailable');
    console.warn('Public community counts unavailable', error);
  }
}

loadDirectory();
loadCommunityCounts();
