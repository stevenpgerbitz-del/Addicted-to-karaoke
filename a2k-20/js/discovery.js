'use strict';

// Both result layouts render the same published venue records.
const form = document.getElementById('discovery-form');
const searchInput = document.getElementById('search');
const stateInput = document.getElementById('state');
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
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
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
    nearbyPosition ? 'Turn off Near Me' : 'Use my location';
  nearbyButton.setAttribute('aria-pressed', String(Boolean(nearbyPosition)));
  nearbyRadius.disabled = !nearbyPosition;
  nearbyStatus.textContent = message || (nearbyPosition
    ? 'Near Me is on. Distances are approximate straight-line miles. Search and night filters still apply.'
    : 'Find karaoke near you. Your location stays in this page.');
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

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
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
function dayKey(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', ...(timezone ? { timeZone: timezone } : {})
  }).formatToParts(date);
  const get = type => parts.find(part => part.type === type).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

function dateKeys(mode, timezone) {
  if (mode === 'all') return null;
  const today = dayKey(new Date(), timezone);
  const start = new Date(today + 'T12:00:00Z');
  const day = start.getUTCDay();
  const offsets = mode === 'tonight' ? [0] : mode === 'tomorrow' ? [1] :
    day === 0 ? [0] : day === 6 ? [0,1] :
    [5-day,6-day,7-day];
  return offsets.map(offset => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + offset);
    return { key: date.toISOString().slice(0,10), day: weekdays[date.getUTCDay()] };
  });
}

function formatTime(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return 'Time not listed';
  const hour = Number(match[1]);
  return (hour % 12 || 12) + ':' + match[2] + (hour < 12 ? ' AM' : ' PM');
}

function specialSession(event) {
  const date = new Date(event.start_at);
  if (Number.isNaN(date.getTime())) return null;
  let timezone = event.timezone || 'America/Chicago';
  let key;
  try { key = dayKey(date, timezone); }
  catch { timezone = 'America/Chicago'; key = dayKey(date, timezone); }
  const day = weekdays[new Date(key + 'T12:00:00Z').getUTCDay()];
  const time = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(date);
  const clock = value => new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(value));
  return { day, key, time, start: clock(event.start_at),
    end: event.end_at && !Number.isNaN(new Date(event.end_at).getTime()) ? clock(event.end_at) : null,
    host: event.host_name || '', timezone, special: true, eventId: event.id,
    eventVerification: event.event_verification };
}

function nextWeeklyDate(day) {
  const date = new Date(dayKey(new Date()) + 'T12:00:00Z');
  const offset = (weekdays.indexOf(day) - date.getUTCDay() + 7) % 7;
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}

function matchingSessions(venue, mode) {
  const keys = dateKeys(mode);
  const weekly = venue.special_events_only || !Array.isArray(venue.karaoke_schedule) ? [] :
    venue.karaoke_schedule.filter(night => night && weekdays.includes(night.day))
      .filter(night => !keys || keys.some(date => date.day === night.day))
      .map(night => ({ day: night.day, key: keys ? keys.find(date => date.day === night.day).key : nextWeeklyDate(night.day),
        start: night.start || '', end: night.end, time: formatTime(night.start), host: night.hostName || '' }));
  const special = (eventsByVenue.get(venue.id) || []).map(specialSession).filter(Boolean)
    .filter(session => mode === 'all' || dateKeys(mode, session.timezone).some(date => date.key === session.key));
  return [...weekly, ...special].sort((a,b) => a.key.localeCompare(b.key) || a.start.localeCompare(b.start) || Number(Boolean(b.special)) - Number(Boolean(a.special)));
}

// A check belongs to the exact displayed show, not the venue as a whole.
const verificationSources = new Map([
  ['flyer', 'Confirmed from a current official flyer'],
  ['direct_reply', 'Confirmed directly by the host or venue'],
  ['official_schedule', "Confirmed from the venue's official schedule"],
  ['email', 'Confirmed by email'],
  ['profile_confirmation', 'Confirmed through an authorized profile']
]);
// Public read contract: who confirmed is separate from the evidence method.
const confirmationLabels = new Map([
  ['host', 'Confirmed by host'],
  ['venue', 'Confirmed by venue'],
  ['company', 'Confirmed by karaoke company'],
  ['atk', 'Confirmed by Addicted to Karaoke']
]);
function confirmerType(record) {
  if (confirmationLabels.has(record.confirmed_by_type)) return record.confirmed_by_type;
  if ((record.confirmed_by_type === undefined || record.confirmed_by_type === null) &&
      record.source_type !== 'profile_confirmation') return 'atk';
  return null;
}
function confirmationLabel(record) {
  return confirmationLabels.get(confirmerType(record));
}
function normalizedEnd(value) {
  return value === undefined || value === null || value === '' ? null : String(value);
}
function verifiedShows(venue, session) {
  if (!session || !session.key || !session.start) return [];
  const evidence = session.special ? session.eventVerification : venue.schedule_verification;
  if (!Array.isArray(evidence)) return [];
  const records = evidence.filter(record => {
    if (session.special) {
      return Boolean(session.eventId && record && record.verified === true &&
        verificationSources.has(record.source_type) && record.source_type !== 'profile_confirmation' &&
        record.confirmed_by_type === 'atk' && record.scope === 'occurrence' &&
        record.date === session.key && /^\d{4}-\d{2}-\d{2}$/.test(record.checked_at || '') &&
        record.checked_at <= session.key);
    }
    if (!record || !(record.verified === true || record.status === 'verified') ||
        !verificationSources.has(record.source_type) || !confirmerType(record) || !record.checked_at ||
        String(record.day || '').toLowerCase() !== session.day.toLowerCase() ||
        String(record.start_time || '') !== String(session.start) ||
        normalizedEnd(record.end_time) !== normalizedEnd(session.end)) return false;
    if (record.scope === 'occurrence') {
      if (record.date !== session.key) return false;
    } else if (record.scope === 'series') {
      if (record.date || session.special) return false;
    } else return false;
    const expectedHost = String(record.host_name || '').trim();
    const actualHost = String(session.host || '').trim();
    return !expectedHost || !actualHost || expectedHost === actualHost;
  });
  // Newest confirmation supplies the single visible label; all appear in the dialog.
  const seen = new Set();
  return records.sort((a,b) => String(b.checked_at).localeCompare(String(a.checked_at)))
    .filter(record => {
      const key = JSON.stringify([confirmerType(record),record.source_type,record.checked_at,record.scope,record.date || null]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

let verificationDialog;
function showVerification(records, session) {
  if (!verificationDialog) {
    verificationDialog = element('dialog', 'verification-dialog');
    verificationDialog.setAttribute('aria-labelledby', 'verification-heading');
    const heading = element('h2', '', 'Show confirmation');
    heading.id = 'verification-heading';
    const details = element('div', 'verification-copy');
    const close = element('button', 'button', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => verificationDialog.close());
    verificationDialog.append(heading, details, close);
    document.body.append(verificationDialog);
  }
  const details = verificationDialog.querySelector('.verification-copy');
  const date = new Date(session.key + 'T12:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  });
  details.replaceChildren(element('p', 'confirmation-session', date + ' · ' + session.time));
  for (const record of records) {
    const section = element('section', 'confirmation-record');
    section.append(
      element('h3', '', confirmationLabel(record)),
      element('p', '', verificationSources.get(record.source_type)),
      element('p', '', record.scope === 'series' ? 'Recurring show confirmed' : 'This show date only'),
      element('p', '', 'Checked: ' + record.checked_at)
    );
    details.append(section);
  }
  verificationDialog.showModal();
}

function verificationBadge(records, session) {
  const label = confirmationLabel(records[0]);
  const button = element('button', 'verified-show');
  button.type = 'button';
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(icon.namespaceURI, 'path');
  path.setAttribute('d', 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M8.5 12l2.5 2.5 4.5-5');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  icon.append(path);
  button.append(icon, element('span', '', label));
  button.title = 'View show confirmation';
  button.setAttribute('aria-label', label + ' — view confirmation');
  button.addEventListener('click', () => showVerification(records, session));
  return button;
}

function listingCard(venue, sessions, miles = null) {
  const article = element('article', 'listing');
  article.dataset.state = venue.state;
  const identity = element('div', 'listing-identity');
  identity.append(element('h3', '', venue.name), element('p', '', [venue.city,venue.state].filter(Boolean).join(', ')));
  if (miles !== null) identity.append(element('p', 'listing-distance', miles < 0.05 ? 'Less than 0.1 mi away' : miles.toFixed(1) + ' mi away'));
  const first = sessions[0];
  const time = element('p', 'listing-time');
  const clock = element('span', 'listing-clock');
  const records = verifiedShows(venue, first);
  clock.append(element('span', 'listing-clock-text', first?.time || 'Check schedule'));
  const label = element('span', 'listing-date', first ? first.day + (first.special ? ' · Special event' : '') : 'No night listed');
  time.append(clock, label);
  const hostNames = [...new Set(sessions.map(session => session.host).filter(Boolean))];
  const host = element('div', 'listing-host');
  host.append(element('p', '', hostNames.length ? 'Hosted by ' + hostNames.join(', ') : 'Host not listed'));
  if (records.length) host.append(verificationBadge(records, first));
  article.append(identity, time, host);
  if (venue.slug) {
    const link = element('a', 'listing-details listing-link', 'Venue details ›');
    // Until the real 2.0 profile is connected, use the existing public venue page.
    link.href = 'https://addictedtokaraoke.com/#venue/' + encodeURIComponent(venue.slug);
    article.append(link);
  }
  return article;
}

function filterListings() {
  if (loadState !== 'ready') return;
  const query = searchInput.value.trim().toLowerCase();
  const state = stateInput.value;
  const matches = [];
  for (const venue of venues) {
    if (state !== 'all' && venue.state !== state) continue;
    const sessions = matchingSessions(venue, selectedNight);
    if (selectedNight !== 'all' && !sessions.length) continue;
    const searchable = [venue.name, venue.city, venue.state, venue.postal_code, states.get(venue.state),
      ...matchingSessions(venue, 'all').map(night => night.host)].join(' ').toLowerCase();
    if (query && !searchable.includes(query)) continue;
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
    : selectedNight === 'tonight' && !query && state === 'all'
    ? 'No karaoke nights listed for tonight. Try Tomorrow, This weekend or Any night.'
    : 'No matching published venues. Try another search or filter.';
  emptyState.hidden = matches.length !== 0;
  results.hidden = matches.length === 0;
  moreButton.hidden = matches.length <= visibleLimit;
}

function updateDateNote() {
  dateNote.textContent = 'Recurring nights use your local calendar date; special events use their listed timezone. Schedules may change. ' +
    (eventsAvailable ? '' : 'Special events are temporarily unavailable. ');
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
  const regional = state !== 'all';
  const dedicated = location.pathname.endsWith('/find.html') || new URLSearchParams(location.search).get('page') === 'find';
  stateInput.value = state;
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
  if (stateInput.value === 'all') url.searchParams.delete('state');
  else url.searchParams.set('state', stateInput.value);
  url.hash = 'find';
  if (url.href !== location.href) history.pushState(null, '', url);
  expandSearch();
  renderRegion();
}

for (const [code, name] of states) stateInput.add(new Option(name, code));
initView();
if (stateFromUrl() !== 'all') expandSearch();
renderRegion();
form.addEventListener('submit', event => { event.preventDefault(); selectRegion(); });
searchInput.addEventListener('input', () => { expandSearch(); filterListings(); });
stateInput.addEventListener('change', selectRegion);
for (const button of nightButtons) button.addEventListener('click', () => setNight(button.dataset.nightFilter));
nightFilters.hidden = false;
nearbyControls.hidden = false;
nearbyButton.addEventListener('click', requestNearby);
nearbyRadius.addEventListener('change', () => { visibleLimit = pageSize; filterListings(); });
form.addEventListener('reset', event => {
  event.preventDefault();
  searchInput.value = '';
  clearNearby(true);
  nightExplicit = false;
  const regional = stateInput.value !== 'all';
  selectedNight = regional ? 'all' : 'tonight';
  visibleLimit = regional ? pageSize : initialLimit;
  updateNightButtons();
  filterListings();
});
moreButton.addEventListener('click', () => { visibleLimit += pageSize; filterListings(); });
window.addEventListener('popstate', () => {
  if (stateFromUrl() !== 'all' || searchInput.value.trim()) expandSearch();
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
