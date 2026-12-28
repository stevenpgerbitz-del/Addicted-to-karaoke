'use strict';

// Preserve old regional and discovery bookmarks while keeping Home independent.
const homeUrl = new URL(location.href);
const homeReviewLink = document.getElementById('home-review-link');

if (homeReviewLink) {
    homeReviewLink.href = '/review/?site=' + (atkPreviewRoot ? 'preview' : 'main');
}

if (homeUrl.searchParams.has('state') || homeUrl.searchParams.get('page') === 'find' || homeUrl.hash === '#find') {
    const target = new URL('find.html', homeUrl);
    target.search = homeUrl.search;
    target.searchParams.delete('page');
    target.hash = 'find';
    location.replace(target.href);
} else {
    // Only public aggregate values and state codes are cached; never accounts,
    // venue details, schedules, or review content. Refresh on every Home visit.
    const homeCachePrefix = 'a2k.home.summary.v1.';
    const homeCacheMs = 5 * 60 * 1000;

    function readHomeCache(key, valid) {
        try {
            const entry = JSON.parse(localStorage.getItem(homeCachePrefix + key));
            const age = Date.now() - entry?.savedAt;
            if (Number.isFinite(age) && age >= 0 && age < homeCacheMs && valid(entry.value)) {
                return entry;
            }
        } catch {
            // Storage may be disabled or corrupt; the live request still works.
        }
        return null;
    }

    function writeHomeCache(key, value, savedAt) {
        try {
            localStorage.setItem(homeCachePrefix + key, JSON.stringify({ savedAt, value }));
        } catch {
            // Storage is optional, never required for live counts.
        }
    }

    function validCount(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function parseCount(value) {
        if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
        return validCount(value) ? value : null;
    }

    function validCoverage(value) {
        return value && validCount(value.venues) && Array.isArray(value.codes) &&
            value.codes.every(code => states.has(code)) &&
            new Set(value.codes).size === value.codes.length &&
            value.codes.length <= value.venues;
    }

    function validCommunity(value) {
        return value && validCount(value.members) && validCount(value.reviews);
    }

    function paintCount(id, value, savedAt) {
        const node = document.getElementById(id);
        if (!node || !validCount(value)) return;
        node.textContent = value.toLocaleString('en-US');
        node.title = 'Last updated ' + new Date(savedAt).toLocaleString();
    }

    function paintCoverage(value, savedAt) {
        paintCount('live-venue-count', value.venues, savedAt);
        paintCount('live-state-count', value.codes.length, savedAt);
        renderPublicStateCodes(value.codes);
    }

    function paintCommunity(value, savedAt) {
        paintCount('live-member-count', value.members, savedAt);
        paintCount('live-review-count', value.reviews, savedAt);
    }

    async function loadCoverage() {
        const cached = readHomeCache('coverage', validCoverage);
        if (cached) paintCoverage(cached.value, cached.savedAt);
        try {
            // One short row per published venue, with the same filters and
            // pagination as the full directory. State codes still cover ALL venues.
            const rows = await readPublicRows('venues', {
                select: 'state',
                published: 'eq.true',
                publication_status: 'eq.published'
            });
            const codes = [...new Set(rows
                .map(row => String(row.state || '').toUpperCase())
                .filter(code => states.has(code)))];
            const value = { venues: rows.length, codes };
            const savedAt = Date.now();
            paintCoverage(value, savedAt);
            writeHomeCache('coverage', value, savedAt);
        } catch {
            if (!cached) document.getElementById('state-directory').hidden = true;
        }
    }

    async function loadCommunity() {
        const cached = readHomeCache('community', validCommunity);
        if (cached) paintCommunity(cached.value, cached.savedAt);
        try {
            const response = await fetch(publicApi + 'rpc/atk_home_community_counts', {
                headers: { apikey: publicKey, Accept: 'application/json' },
                credentials: 'omit',
                cache: 'no-store',
                signal: AbortSignal.timeout(15000)
            });
            if (!response.ok) return;
            const payload = await response.json();
            const counts = Array.isArray(payload) ? payload[0] : payload;
            const value = {
                members: parseCount(counts?.members),
                reviews: parseCount(counts?.reviews)
            };
            const savedAt = Date.now();
            paintCommunity(value, savedAt);
            if (validCommunity(value)) writeHomeCache('community', value, savedAt);
        } catch {
            // Keep a recent cached value or an honest unknown dash.
        }
    }

    // Neither group blocks the other or the already interactive homepage.
    void loadCoverage();
    void loadCommunity();
}
