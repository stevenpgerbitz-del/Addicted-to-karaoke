'use strict';

// Only the existing browser-safe publishable key is used. RLS remains authoritative.
const publicApi = 'https://jgddvfkufkhcputdsbez.supabase.co/rest/v1/';
const publicKey = 'sb_publishable_vI1It56Oimr2Sawf5ITLlw_VkECduez';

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

async function readPublicRows(table, filters) {
  const rows = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const params = new URLSearchParams({ ...filters, order: 'id.asc', limit: String(pageSize), offset: String(offset) });
    const response = await fetch(publicApi + table + '?' + params, {
      headers: { apikey: publicKey, Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('Public listings request failed: ' + response.status);
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('Invalid public listings response');
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

// Home only needs a public summary. Fetch the full directory on demand there
// (for example, when opening a review), while preserving other pages' behavior.
const isPublicHome = Boolean(document.getElementById('live-venue-count'));
let publicVenueRequest;

function getPublicVenues() {
    if (!publicVenueRequest) {
        publicVenueRequest = readPublicRows('venues', {
            select: 'id,name,slug,city,state,postal_code,latitude,longitude,karaoke_schedule,special_events_only,schedule_verification,karaoke_cancelled_dates',
            published: 'eq.true',
            publication_status: 'eq.published'
        }).catch(error => {
            publicVenueRequest = null;
            throw error;
        });
    }
    return publicVenueRequest;
}

const publicVenues = isPublicHome ? null : getPublicVenues();

function renderPublicStateLinks(venues) {
  renderPublicStateCodes(venues.map(venue => String(venue.state || '').toUpperCase()));
}

function renderPublicStateCodes(codes) {
  const directory = document.getElementById('state-links');
  if (!directory) return;
  const covered = new Set(codes);
  const selected = new URLSearchParams(location.search).get('state')?.toUpperCase();
  directory.replaceChildren();
  for (const [code, name] of states) {
    if (!covered.has(code)) continue;
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = 'find.html?state=' + code + '#find';
    link.textContent = name;
    if (code === selected) link.setAttribute('aria-current', 'page');
    li.append(link);
    directory.append(li);
  }
  directory.closest('nav').hidden = covered.size === 0;
}

if (publicVenues) {
    publicVenues.then(renderPublicStateLinks).catch(() => {
        const directory = document.getElementById('state-links');
        if (directory) directory.closest('nav').hidden = true;
    });
}
