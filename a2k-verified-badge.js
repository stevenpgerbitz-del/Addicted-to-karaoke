/* a2k-verified-badge.js — Verified show date badge (Founder-approved Dec 1-2, 2026).
   Renders one small blue check beside a show DATE when the venue's
   schedule_verification data confirms that occurrence with qualifying
   evidence: a current official flyer, a direct KJ/venue reply, or an
   official website schedule (COORDINATION.md, Dec 2 evidence rules).

   Data contract (Sophie, COORDINATION.md Dec 2, "LIVE badge data ready"):
   venues.schedule_verification is a JSONB array of records:
     { verified: true,
       source_type: 'flyer' | 'direct_reply' | 'official_schedule',
       checked_at: 'YYYY-MM-DD',
       scope: 'occurrence' | 'series',
       date: 'YYYY-MM-DD' (occurrence) | null (series),
       day: 'Wednesday',            weekday name
       start_time: 'HH:MM',
       end_time: 'HH:MM' | 'close' | null,
       host_name: 'Public Host Name' }
   A badge shows only when a record matches the occurrence the card is
   displaying: same date (occurrence scope) or same weekday (series scope),
   same weekday name, same start, same end (empty/null normalized to null,
   'close' preserved), and — when both the record and the schedule slot
   name a host — the same public host. No match, empty metadata, or a
   changed occurrence = no check. Nothing is hardcoded by venue and
   nothing is derived from description text; with no records the layer
   is a no-op, so badges light up automatically as verification lands.

   Surface: Find Karaoke cards (the .a2k-next-session date label written
   by special-events.js). */
(function () {
  'use strict';
  if (window.__a2kVerifiedBadge) return;
  window.__a2kVerifiedBadge = '2';

  var TZ = 'America/Chicago';
  var SOURCE_TEXT = {
    flyer: 'Confirmed from a current official flyer',
    direct_reply: 'Confirmed directly by the KJ or venue',
    official_schedule: "Confirmed from the venue's official schedule"
  };
  var DAYNUM = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

  /* ---------- date helpers (venue-local = America/Chicago) ---------- */
  function chicagoParts(d) {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(d);
    var out = {};
    parts.forEach(function (p) { out[p.type] = p.value; });
    var wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[out.weekday];
    return { weekday: wd, iso: out.year + '-' + out.month + '-' + out.day };
  }
  function isoToParts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return null;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return { iso: m[1] + '-' + m[2] + '-' + m[3], weekday: dt.getUTCDay() };
  }
  function fmtChecked(iso) {
    var p = isoToParts(iso);
    if (!p) return '';
    var dt = new Date(Date.UTC(+p.iso.slice(0, 4), +p.iso.slice(5, 7) - 1, +p.iso.slice(8, 10)));
    return dt.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
  }

  /* ---------- schedule sessions for a date ---------- */
  function slotWeekday(slot) {
    if (typeof slot.weekday === 'number') return slot.weekday;
    if (typeof slot.day === 'number') return slot.day;
    var d = String(slot.day || '').toLowerCase();
    return DAYNUM[d] !== undefined ? DAYNUM[d] : null;
  }
  function normEnd(v) {
    if (v === null || v === undefined || v === '') return null;
    return String(v);
  }
  function sessionsOn(venue, weekday) {
    var slots = venue.karaokeSchedule || venue.karaoke_schedule || [];
    var out = [];
    slots.forEach(function (slot) {
      if (slotWeekday(slot) !== weekday) return;
      out.push({
        start: slot.start || slot.start_time || '',
        end: normEnd(slot.end !== undefined ? slot.end : slot.end_time),
        host: slot.hostName || slot.host_name || ''
      });
    });
    return out;
  }

  /* ---------- verification matching ---------- */
  function recordsFor(venue) {
    if (!venue) return [];
    var recs = venue.scheduleVerification || venue.schedule_verification || [];
    return Array.isArray(recs) ? recs : [];
  }
  function recordWeekday(r) {
    if (typeof r.weekday === 'number') return r.weekday;
    var d = String(r.day || '').toLowerCase();
    return DAYNUM[d] !== undefined ? DAYNUM[d] : null;
  }
  function sessionMatches(rec, s) {
    if (!s) return false;
    if (String(rec.start_time || '') !== String(s.start || '')) return false;
    if (normEnd(rec.end_time) !== s.end) return false;
    // Host must agree when both sides name one (missing normalizes to empty).
    var rh = String(rec.host_name || '').trim(), sh = String(s.host || '').trim();
    if (rh && sh && rh !== sh) return false;
    return true;
  }
  // occurrence: {iso, weekday}. Returns the matching record or null.
  function verifiedRecord(venue, occurrence) {
    if (!occurrence) return null;
    var sessions = sessionsOn(venue, occurrence.weekday);
    if (!sessions.length) return null;
    var recs = recordsFor(venue);
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      if (!r || !(r.verified === true || r.status === 'verified')) continue;
      if (recordWeekday(r) !== occurrence.weekday) continue;
      if (r.scope === 'occurrence') {
        var rp = r.date ? isoToParts(r.date) : null;
        if (!rp || rp.iso !== occurrence.iso) continue;
      } else if (r.scope === 'series') {
        if (r.date) continue; // a series record carries no single date
      } else {
        continue;
      }
      for (var j = 0; j < sessions.length; j++) {
        if (sessionMatches(r, sessions[j])) return r;
      }
    }
    return null;
  }

  /* ---------- which date a Find card is showing ---------- */
  function nextOccurrence(venue, now) {
    var slots = venue.karaokeSchedule || venue.karaoke_schedule || [];
    if (!slots.length) return null;
    var wanted = {};
    slots.forEach(function (slot) {
      var wd = slotWeekday(slot);
      if (wd !== null) wanted[wd] = true;
    });
    if (!Object.keys(wanted).length) return null;
    for (var offset = 0; offset < 8; offset++) {
      var p = chicagoParts(new Date(now.getTime() + offset * 86400000));
      if (wanted[p.weekday]) return p;
    }
    return null;
  }
  function viewOccurrence(venue) {
    var m = /#find\/(\d{4}-\d{2}-\d{2})/.exec(location.hash || '');
    if (m) { var p = isoToParts(m[1]); if (p) return p; }
    if (/#find\/today/.test(location.hash || '')) return chicagoParts(new Date());
    return nextOccurrence(venue, new Date());
  }

  /* ---------- badge UI ---------- */
  var css = '.a2k-verified-badge{display:inline-flex;align-items:center;justify-content:center;' +
    'width:16px;height:16px;margin-left:5px;padding:0;border:0;border-radius:50%;' +
    'background:#1d6fd1;color:#fff;cursor:pointer;vertical-align:-3px;flex:none}' +
    '.a2k-verified-badge svg{width:11px;height:11px;display:block}' +
    '.a2k-verified-badge:focus-visible{outline:2px solid #1d6fd1;outline-offset:2px}' +
    '.a2k-verified-dialog{border:1px solid #c9a26a;border-radius:14px;background:#fdf6e3;color:#3a1410;' +
    'max-width:min(92vw,380px);padding:20px 22px;font-family:inherit}' +
    '.a2k-verified-dialog h2{margin:0 0 8px;font-size:17px;color:#6d1420}' +
    '.a2k-verified-dialog p{margin:6px 0;font-size:14px;line-height:1.45}' +
    '.a2k-verified-dialog .a2k-verified-close{margin-top:12px;background:#6d1420;color:#f5dfba;' +
    'border:0;border-radius:9px;padding:8px 16px;cursor:pointer;font:inherit}';
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var dialog = null;
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'a2k-verified-dialog';
    dialog.setAttribute('aria-label', 'Show verification details');
    dialog.innerHTML = '<h2>Verified show</h2><p class="a2k-vd-source"></p>' +
      '<p class="a2k-vd-scope"></p><p class="a2k-vd-date"></p>' +
      '<button type="button" class="a2k-verified-close">Close</button>';
    dialog.querySelector('.a2k-verified-close').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    document.body.appendChild(dialog);
    return dialog;
  }
  function showDetails(rec) {
    var d = ensureDialog();
    d.querySelector('.a2k-vd-source').textContent = SOURCE_TEXT[rec.source_type] || 'Confirmed from an official source';
    d.querySelector('.a2k-vd-scope').textContent = rec.scope === 'series' ? 'This recurring show' : 'This show date only';
    d.querySelector('.a2k-vd-date').textContent = rec.checked_at ? 'Checked ' + fmtChecked(rec.checked_at) : '';
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  function makeBadge(rec) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'a2k-verified-badge';
    b.setAttribute('aria-label', 'Verified show — see how this date was confirmed');
    b.title = 'Verified show';
    b.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.4 4.8 9 10 3.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); showDetails(rec); });
    return b;
  }

  /* ---------- decoration ---------- */
  function decorateFindCards() {
    if (typeof sampleVenues === 'undefined') return;
    document.querySelectorAll('#find-results .venue-teaser').forEach(function (card) {
      var label = card.querySelector('.a2k-next-session');
      if (!label) return;
      var venue = sampleVenues.find(function (v) { return v.id === card.dataset.venue; });
      if (!venue) return;
      var rec = verifiedRecord(venue, viewOccurrence(venue));
      var existing = label.querySelector('.a2k-verified-badge');
      if (!rec) { if (existing) existing.remove(); return; }
      var key = (rec.scope || '') + '|' + (rec.date || rec.day) + '|' + (rec.start_time || '') + '|' + (rec.checked_at || '');
      if (existing && existing.dataset.a2kVKey === key) return;
      if (existing) existing.remove();
      var badge = makeBadge(rec);
      badge.dataset.a2kVKey = key;
      label.appendChild(badge);
    });
  }

  var scheduled = false;
  function scheduleDecorate() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; decorateFindCards(); });
  }

  function start() {
    var results = document.getElementById('find-results');
    if (results) {
      new MutationObserver(scheduleDecorate).observe(results, { childList: true, subtree: true, characterData: true });
    }
    window.addEventListener('hashchange', scheduleDecorate);
    scheduleDecorate();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  // Exposed for testing and future resolver integration.
  window.a2kVerifiedBadge = { verifiedRecord: verifiedRecord, recordsFor: recordsFor, decorateFindCards: decorateFindCards };
})();
