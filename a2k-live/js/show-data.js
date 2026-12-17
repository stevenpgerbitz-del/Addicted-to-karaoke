'use strict';

// Shared discovery/profile schedule and confirmation rendering.
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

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

function cancelledWeeklyDates(venue) {
  const dates = Array.isArray(venue.karaoke_cancelled_dates) ? venue.karaoke_cancelled_dates : [];
  return new Set(dates.filter(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)));
}

function weeklyCancellationNotice(venue, now = new Date()) {
  const today = dayKey(now, 'America/Chicago');
  const label = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const dates = [...cancelledWeeklyDates(venue)].filter(date => date >= today)
    .sort().map(date => new Date(date + 'T12:00:00Z'))
    .filter(date => !Number.isNaN(date.getTime())).map(date => label.format(date));
  return dates.length
    ? 'No weekly karaoke on ' + new Intl.ListFormat('en-US').format(dates) + '.'
    : '';
}

function nextWeeklyDate(day, cancelled) {
  const date = new Date(dayKey(new Date()) + 'T12:00:00Z');
  const offset = (weekdays.indexOf(day) - date.getUTCDay() + 7) % 7;
  date.setUTCDate(date.getUTCDate() + offset);
  while (cancelled.has(date.toISOString().slice(0,10))) {
    date.setUTCDate(date.getUTCDate() + 7);
  }
  return date.toISOString().slice(0,10);
}

function venueSessions(venue, mode, events = []) {
  const keys = dateKeys(mode);
  const cancelled = cancelledWeeklyDates(venue);
  const weekly = venue.special_events_only || !Array.isArray(venue.karaoke_schedule) ? [] :
    venue.karaoke_schedule.filter(night => night && weekdays.includes(night.day))
      .flatMap(night => {
        const key = keys
          ? keys.find(date => date.day === night.day && !cancelled.has(date.key))?.key
          : nextWeeklyDate(night.day, cancelled);
        if (!key) return [];
        return [{ day: night.day, key, start: night.start || '', end: night.end,
          time: formatTime(night.start), host: night.hostName || '' }];
      });
  const special = events.map(specialSession).filter(Boolean)
    .filter(session => mode === 'all' || dateKeys(mode, session.timezone).some(date => date.key === session.key));
  return [...weekly, ...special].sort((a,b) => a.key.localeCompare(b.key) || a.start.localeCompare(b.start) || Number(Boolean(b.special)) - Number(Boolean(a.special)));
}

// A check belongs to the exact displayed show, not the venue as a whole.
const verificationSources = new Map([
  ['flyer', 'Confirmed from a current official flyer'],
  ['direct_reply', 'Confirmed directly by the host or venue'],
  ['official_schedule', "Confirmed from an official schedule"],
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


// Shared approved host attribution. The server enforces profile and photo visibility.
const hostAvatarFallback='/assets/a2k-avatar-microphone-theatrical.png';
const hostUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const memberIdentity=s=>s?.user&&!s.user.is_anonymous?s.user.id:null;
function matchingHosts(s,rows) {
  if(s.special)return [];
  const seen=new Set();
  return rows.filter(r=>hostUuid(r.host_user_id)&&(typeof r.host_name==='string'&&r.host_name.trim())&&weekdays[r.day_of_week]===s.day&&r.start_at===s.start&&normalizedEnd(r.end_at)===normalizedEnd(s.end))
    .filter(r=>{if(seen.has(r.host_user_id))return false;seen.add(r.host_user_id);return true;})
    .sort((a,b)=>a.host_name.localeCompare(b.host_name));
}
// Schedule rows already come from the visibility-filtered host RPC. A signed
// URL still requires server-side Storage authorization once the bucket is private.
let scheduleAvatarResolver = null;
let scheduleAvatarRevision = 0;
let scheduleAvatarActive = 0;
const scheduleAvatarQueue = [];

function invalidateScheduleAvatars() {
    scheduleAvatarRevision += 1;
    scheduleAvatarResolver?.invalidate();
    scheduleAvatarResolver = null;
    scheduleAvatarQueue.length = 0;
    for (const image of document.querySelectorAll('.venue-show-avatar')) {
        image.src = hostAvatarFallback;
    }
}

function configureScheduleAvatars(client) {
    invalidateScheduleAvatars();
    scheduleAvatarResolver = A2KAvatar.createAvatarResolver({
        client,
        storageOrigin: new URL(publicApi).origin,
    });
}

function drainScheduleAvatars() {
    while (scheduleAvatarActive < 8 && scheduleAvatarQueue.length) {
        const job = scheduleAvatarQueue.shift();
        scheduleAvatarActive += 1;
        Promise.resolve().then(job).catch(() => {}).finally(() => {
            scheduleAvatarActive -= 1;
            drainScheduleAvatars();
        });
    }
}

function loadScheduleAvatar(image, row) {
    image.src = hostAvatarFallback;
    if (!scheduleAvatarResolver || !hostUuid(row.host_user_id) ||
        row.avatar_path !== row.host_user_id + '/avatar.jpg') {
        return;
    }

    const ticket = scheduleAvatarRevision;
    const resolver = scheduleAvatarResolver;
    const stillCurrent = () => ticket === scheduleAvatarRevision && image.isConnected;
    scheduleAvatarQueue.push(async () => {
        if (!stillCurrent()) return;
        const url = await resolver.resolve({
            memberId: row.host_user_id,
            avatarPath: row.avatar_path,
        });
        if (url && stillCurrent()) image.src = url;
    });
    // The caller appends the card synchronously after constructing it.
    setTimeout(drainScheduleAvatars, 0);
}

function scheduleHostLink(r) {
  const a=element('a','venue-show-host');
  a.href=atkPreviewRoot+'host.html?id='+encodeURIComponent(r.host_user_id);
  const img=element('img','venue-show-avatar');img.alt='';img.width=36;img.height=36;img.loading='eager';
  img.addEventListener('error',()=>{if(img.getAttribute('src')!==hostAvatarFallback)img.src=hostAvatarFallback;});
  loadScheduleAvatar(img, r);
  a.append(img,element('strong','',r.host_name));return a;
}
