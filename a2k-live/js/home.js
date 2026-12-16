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
  publicVenues.then(venues => {
    document.getElementById('live-venue-count').textContent = venues.length.toLocaleString('en-US');
    document.getElementById('live-state-count').textContent = new Set(venues.map(v => String(v.state || '').toUpperCase()).filter(code => states.has(code))).size.toLocaleString('en-US');
  }).catch(() => {});
  (async () => {
    try {
      const response = await fetch(publicApi + 'rpc/atk_home_community_counts', {headers:{apikey:publicKey,Accept:'application/json'},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if (!response.ok) return;
      const payload = await response.json();
      const counts = Array.isArray(payload) ? payload[0] : payload;
      for (const key of ['members','reviews']) {
        const value = counts?.[key];
        if (value !== null && value !== undefined && value !== '' && Number.isSafeInteger(Number(value)) && Number(value)>=0) document.getElementById('live-'+(key==='members'?'member':'review')+'-count').textContent = Number(value).toLocaleString('en-US');
      }
    } catch { /* Keep unknown totals as dashes, never invent counts. */ }
  })();
}
