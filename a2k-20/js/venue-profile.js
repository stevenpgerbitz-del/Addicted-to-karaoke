'use strict';

(() => {
  const get = id => document.getElementById(id);
  const status = get('venue-status');
  if (!status) return;
  const slug = new URLSearchParams(location.search).get('slug');
  const text = value => typeof value === 'string' ? value.trim() : '';
  function safeWebsite(value) {
    const raw = text(value);
    if (!raw) return null;
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw);
      return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') &&
        !url.username && !url.password ? url : null;
    } catch { return null; }
  }
  function phoneLink(value) {
    const raw = text(value), digits = raw.replace(/\D/g, '');
    return /^\+?[\d().\s-]+$/.test(raw) && [10,11].includes(digits.length) ? 'tel:' + (digits.length === 10 ? '+1' : '+') + digits : null;
  }
  function contactRow(label, value, href) {
    if (!value) return;
    const li = element('li','');
    const content = element(href ? 'a' : 'span','',value);
    if (href) {
      content.href = href;
      if (!href.startsWith('tel:')) { content.target = '_blank'; content.rel = 'noopener noreferrer'; }
    }
    li.append(element('strong','',label),content);
    get('venue-contact').append(li);
  }
  function renderDetails(v) {
    get('venue-name').textContent = v.name;
    document.title = v.name + ' | Addicted to Karaoke';
    get('venue-location').textContent = [v.city,v.state].filter(Boolean).join(', ');

    get('venue-description').textContent = text(v.description) || 'No description provided yet.';
    const address = [v.address_line1, [v.city,v.state].filter(Boolean).join(', ') + (v.postal_code ? ' ' + v.postal_code : '')].filter(Boolean).join(', ');
    contactRow('Address',address);
    contactRow('Phone',text(v.phone),phoneLink(v.phone));
    const website = safeWebsite(v.website);
    if (website) {
      const host=website.hostname.toLowerCase();
      const social=[['facebook.com','Facebook'],['fb.com','Facebook'],['instagram.com','Instagram'],['tiktok.com','TikTok'],['youtube.com','YouTube'],['youtu.be','YouTube'],['x.com','X'],['twitter.com','X']].find(([domain])=>host===domain||host.endsWith('.'+domain));
      contactRow(social?social[1]:'Website',social?'View '+social[1]:website.hostname,website.href);
    }
    if (text(v.address_line1)) {
      const link = get('venue-directions');
      link.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent([v.name,address,'USA'].join(', '));
      link.hidden = false;
    }
    const amenities = Array.isArray(v.amenities) ? v.amenities.map(text).filter(Boolean) : [];
    for (const a of amenities) get('venue-features').append(element('li','',a.replace(/_/g,' ')));
    get('venue-amenity-note').textContent = amenities.length ? '' : 'Amenities not listed yet.';
    status.hidden = true;
    const reviewUrl = 'https://addictedtokaraoke.com/#venue/' + encodeURIComponent(v.slug);
    get('hero-leave-review').href = reviewUrl;
    get('tab-leave-review').href = reviewUrl;
    get('venue-content').hidden = false;
  }

  // Sunday–Saturday in the visitor's calendar, matching the existing weekly schedule convention.
  // Only a dated event's own local calendar date can light up a special-event day.
  function weekTargets(sessions, today) {
    const start = new Date(today + 'T12:00:00Z');
    start.setUTCDate(start.getUTCDate() - start.getUTCDay());
    return weekdays.map((day,i) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate()+i);
      const key = date.toISOString().slice(0,10);
      return sessions.find(s=>s.special && s.key===key) ||
        sessions.find(s=>!s.special && s.day===day) || null;
    });
  }

  function renderWeek(sessions, items, failed) {
    const card = get('venue-karaoke-nights');
    const targets = weekTargets(sessions,dayKey(new Date()));
    const buttons = [...get('venue-week').querySelectorAll('button')];
    buttons.forEach((button,i)=>{
      const target=targets[i];
      button.disabled=!target;
      button.classList.toggle('has-karaoke',Boolean(target));
      button.setAttribute('aria-label',weekdays[i]+(target?' — Karaoke scheduled; view schedule':failed?' — Schedule incomplete':' — No karaoke listed'));
      button.onclick=target?()=>{
        get('venue-tab-schedule').click();
        const item=items.get(target);
        if(item){item.focus({preventScroll:true});item.scrollIntoView({block:'nearest'});}
      }:null;
    });
    const note=get('venue-week-note');
    note.textContent=failed?'Special events temporarily unavailable.':'';
    note.hidden=!failed;
    card.setAttribute('aria-busy','false');
  }

  // Calendar-day labels match discovery: recurring shows use the visitor's local date,
  // special events use their listed timezone. Never describe an old event as upcoming.
  function nextShowSummary(sessions, now, failed = false) {
    const candidates = sessions.map(s => {
      const today = dayKey(now, s.special ? s.timezone : undefined);
      const offset = (Date.parse(s.key + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000;
      return {s, offset};
    }).filter(x => Number.isFinite(x.offset) && x.offset >= 0)
      .sort((a,b) => a.offset-b.offset || a.s.start.localeCompare(b.s.start) || Number(Boolean(b.s.special))-Number(Boolean(a.s.special)));
    if (!candidates.length) return failed ? 'Schedule temporarily unavailable' : 'No upcoming karaoke listed';
    const {s, offset} = candidates[0];
    const day = offset === 0 ? 'Tonight' : offset === 1 ? 'Tomorrow' :
      new Date(s.key + 'T12:00:00Z').toLocaleDateString('en-US', {timeZone:'UTC',weekday:'long',month:'short',day:'numeric'});
    const compactTime = value => formatTime(value).replace(/:00(?= [AP]M$)/,'');
    const start = compactTime(s.start);
    const end = s.end === 'close' ? 'Close' : s.end ? compactTime(s.end) : '';
    return day + ' · ' + start + (start !== 'Time not listed' && end && end !== 'Time not listed' ? '–' + end : '') +
      (failed ? ' · Special events unavailable' : '');
  }

  const hostAvatarFallback='/assets/a2k-avatar-microphone-theatrical.png';
  const hostUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const memberIdentity=s=>s?.user&&!s.user.is_anonymous?s.user.id:null;
  async function loadVenueHosts(v) {
    let invalid=false,identity;
    try {
      const client=await atkAccountClient();
      client.auth.onAuthStateChange((event,session)=>{
        if(identity!==undefined&&memberIdentity(session)!==identity){
          invalid=true;
          get('venue-shows').replaceChildren(element('p','secondary-text','Refreshing hosting information…'));
          location.reload();
        }
      });
      const {data,error}=await client.auth.getSession();
      if(error)throw error;
      identity=memberIdentity(data.session);
      const {data:rows,error:rpcError}=await client.rpc('a2k_venue_visible_hosts',{p_venue_id:v.id});
      if(rpcError||!Array.isArray(rows))throw Error('Host assignments unavailable');
      return {rows,failed:false,valid:()=>!invalid};
    }catch{return {rows:[],failed:true,valid:()=>!invalid};}
  }
  function matchingHosts(s,rows) {
    if(s.special)return [];
    const seen=new Set();
    return rows.filter(r=>hostUuid(r.host_user_id)&&text(r.host_name)&&weekdays[r.day_of_week]===s.day&&r.start_at===s.start&&normalizedEnd(r.end_at)===normalizedEnd(s.end))
      .filter(r=>{if(seen.has(r.host_user_id))return false;seen.add(r.host_user_id);return true;})
      .sort((a,b)=>a.host_name.localeCompare(b.host_name));
  }
  function hostAvatar(r) {
    if(!hostUuid(r.host_user_id)||r.avatar_path!==r.host_user_id+'/avatar.jpg')return hostAvatarFallback;
    return new URL('/storage/v1/object/public/member-avatars/'+r.host_user_id+'/avatar.jpg',publicApi).href+'?v='+encodeURIComponent(r.avatar_updated_at||'1');
  }
  function scheduleHostLink(r) {
    const a=element('a','venue-show-host');
    a.href='host.html?id='+encodeURIComponent(r.host_user_id);
    const img=element('img','venue-show-avatar');img.alt='';img.width=36;img.height=36;img.loading='lazy';
    img.addEventListener('error',()=>{if(img.getAttribute('src')!==hostAvatarFallback)img.src=hostAvatarFallback;});
    img.src=hostAvatar(r);
    a.append(img,element('strong','',r.host_name));return a;
  }
  function scheduleDateLabel(s,now) {
    const today=dayKey(now,s.special?s.timezone:undefined);
    const offset=(Date.parse(s.key+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000;
    if(offset===0)return Number(String(s.start).split(':')[0])>=17?'Tonight':'Today';
    if(offset===1)return 'Tomorrow';
    return new Date(s.key+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'});
  }
  function scheduleTime(s) {
    const compact=value=>formatTime(value).replace(/:00(?= [AP]M$)/,'');
    const start=compact(s.start),end=s.end==='close'?'Close':s.end?compact(s.end):'';
    return start+(start!=='Time not listed'&&end&&end!=='Time not listed'?' – '+end:'');
  }
  async function loadShows(v) {
    const hostPromise=loadVenueHosts(v);
    let events = [], failed = false;
    try {
      events = await readPublicRows('karaoke_special_events',{select:'id,venue_id,title,start_at,end_at,timezone,host_name,event_verification',venue_id:'eq.'+v.id,status:'eq.published'});
      events = events.filter(e => e.venue_id === v.id);
    } catch { failed = true; }
    const hosts=await hostPromise;
    if(!hosts.valid())return;
    const container = get('venue-shows');
    container.replaceChildren();
    const sessions = venueSessions(v,'all',events);
    const exactEvents = new Set(sessions.filter(s=>s.special).map(s=>s.key+'|'+s.start));
    const visible = sessions.filter(s=>s.special || !exactEvents.has(s.key+'|'+s.start));
    get('venue-next-show').textContent = nextShowSummary(visible, new Date(), failed);
    const items = new Map();
    for (const s of visible) {
      const item = element('article','venue-show');
      item.tabIndex = -1;
      items.set(s,item);
      const event = s.special ? events.find(e=>e.id===s.eventId) : null;
      const date=new Date(s.key+'T12:00:00Z');
      const tile=element('div','venue-show-date');tile.setAttribute('aria-hidden','true');
      tile.append(element('span','',date.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short'}).toUpperCase()),element('strong','',String(date.getUTCDate())));
      const info=element('div','venue-show-info');
      item.setAttribute('aria-label',date.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'})+' · '+scheduleTime(s));
      info.append(element('p','venue-show-label',scheduleDateLabel(s,new Date())),element('strong','venue-show-time',scheduleTime(s)));
      if(s.special)info.append(element('h3','',text(event?.title)||'Special event'));
      const assigned=matchingHosts(s,hosts.rows);
      for(const r of assigned)info.append(scheduleHostLink(r));
      const original=text(s.host);
      if(original&&!assigned.some(r=>r.host_name.toLowerCase()===original.toLowerCase()))info.append(element('p','venue-show-provider',original));
      else if(!original&&!assigned.length)info.append(element('p','secondary-text','Host not listed'));
      const records=verifiedShows(v,s);
      if(records.length)info.append(verificationBadge(records,s));
      item.append(tile,info);
      container.append(item);
    }
    renderWeek(visible,items,failed);
    if (!visible.length) container.append(element('p','secondary-text',failed?'Special events temporarily unavailable.':'No karaoke dates listed yet.'));
    else if (failed) container.append(element('p','secondary-text','Special events temporarily unavailable.'));
    if(hosts.failed)container.append(element('p','secondary-text','Individual host information temporarily unavailable.'));
  }
  const ratingCategories = new Map([['kj_host','Host'],['food','Food'],['venue_size','Venue size'],['song_selection','Song selection'],['wait_time','Wait time'],['sound_quality','Sound quality'],['atmosphere','Atmosphere']]);

  // Each rated review has equal weight; N/A and unknown categories are excluded.
  const venueCategories=new Map([['atmosphere','Atmosphere'],['staff_friendliness','Staff friendliness'],['menu_selection','Food and drink selection'],['food_taste','Food and drink taste'],['food_price','Food and drink prices'],['cleanliness','Cleanliness']]);
  function reviewMean(ratings,categories=ratingCategories) {
    const valid = new Map();
    for (const rating of Array.isArray(ratings)?ratings:[]) {
      if (categories.has(rating?.category) && Number.isInteger(rating.score) && rating.score>=1 && rating.score<=5) valid.set(rating.category,rating.score);
    }
    const values = [...valid.values()];
    return values.length ? values.reduce((sum,n)=>sum+n,0)/values.length : null;
  }
  function microphone(fill) {
    const ns='http://www.w3.org/2000/svg';
    function svgNode(name,attrs) {
      const node=document.createElementNS(ns,name);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
      return node;
    }
    const svg=svgNode('svg',{viewBox:'0 0 24 24','aria-hidden':'true',focusable:'false'});
    svg.append(svgNode('rect',{x:9,y:2,width:6,height:13,rx:3,fill:fill===1?'currentColor':'none',stroke:'currentColor','stroke-width':1.7}));
    if(fill===0.5)svg.append(svgNode('path',{d:'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3Z',fill:'currentColor'}));
    svg.append(svgNode('path',{d:'M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round'}));
    return svg;
  }
  function renderHeroRating(means,failed=false,legacy=false) {
    const mics=get('hero-rating-mics'), value=get('hero-rating-value'), status=get('hero-rating-status'), link=get('hero-leave-review');
    mics.replaceChildren();
    const valid=means.filter(n=>Number.isFinite(n)&&n>=1&&n<=5);
    if(failed||!valid.length){
      mics.hidden=true;value.hidden=true;status.hidden=false;
      status.textContent=failed?'Ratings unavailable':'No ratings yet';
      link.hidden=failed;
      return;
    }
    const avg=valid.reduce((sum,n)=>sum+n,0)/valid.length;
    const rounded=Math.round(avg*2)/2;
    for(let i=0;i<5;i++)mics.append(microphone(Math.max(0,Math.min(1,rounded-i))));
    mics.hidden=false;value.hidden=false;value.textContent=avg.toFixed(1)+' / 5'+(legacy?' · Legacy rating':'');
    value.setAttribute('aria-label',avg.toFixed(1)+' out of 5 microphones');
    status.hidden=true;link.hidden=true;
  }

  async function loadReviews(v) {
    const list = get('venue-review-list'), note = get('venue-rating-note');
    try {
      const reviews = (await readPublicRows('rpc/atk_public_venue_review_rows',{p_venue_id:v.id})).filter(r=>r.venue_id===v.id);
      list.replaceChildren();
      for (const r of reviews.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))) {
        const card = element('article','review');
        card.append(element('h3','',text(r.display_name)||'Community member'),element('p','secondary-text',r.review_origin==='legacy'?'Legacy experience review':r.review_origin==='experience_guest'?'Anonymous guest · Venue review':'Member · Venue review'));
        if (text(r.comment)) card.append(element('p','secondary-text',r.comment));
        list.append(card);
      }
      if (!reviews.length) { list.textContent='No approved reviews yet.'; note.textContent='Not rated yet.'; renderHeroRating([]); return; }
      const current=reviews.filter(r=>r.review_origin!=='legacy'&&reviewMean(r.review_ratings,venueCategories)!==null);
      const legacy=!current.length;
      const rated=legacy?reviews.filter(r=>r.review_origin==='legacy'):current;
      const categories=legacy?ratingCategories:venueCategories;
      const scores=new Map(),means=[];
      for(const r of rated){
        const mean=reviewMean(r.review_ratings,categories);if(mean!==null)means.push(mean);
        for(const rating of Array.isArray(r.review_ratings)?r.review_ratings:[]){
          if(!categories.has(rating.category)||!Number.isInteger(rating.score)||rating.score<1||rating.score>5)continue;
          const values=scores.get(rating.category)||[];values.push(rating.score);scores.set(rating.category,values);
        }
      }
      renderHeroRating(means,false,legacy);
      get('venue-review-summary').hidden=!scores.size;
      note.textContent=reviews.length+' approved '+(reviews.length===1?'review':'reviews')+(scores.size?(legacy?' · Legacy experience ratings':' · Venue ratings only'):' · No category ratings available');
      for(const [key,label] of categories){
        const a = scores.get(key);
        if (a?.length) {
          const li = element('li','');
          li.append(element('span','',label),element('strong','',(a.reduce((s,n)=>s+n,0)/a.length).toFixed(1)+' / 5'));
          get('venue-ratings').append(li);
        }
      }
    } catch { if (list.textContent==='Loading reviews…') list.textContent='Reviews temporarily unavailable.'; note.textContent='Ratings temporarily unavailable.'; renderHeroRating([],true); }
  }
  async function signPhoto(path) {
    if (typeof path!=='string'||!path.split('/').every(p=>p&&p!=='.'&&p!=='..')) throw Error('Invalid photo path');
    const storage = new URL('/storage/v1/', publicApi);
    const res = await fetch(new URL('object/sign/venue-community-photos/'+path.split('/').map(encodeURIComponent).join('/'),storage),{
      method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},credentials:'omit',cache:'no-store',
      body:JSON.stringify({expiresIn:1800}),signal:AbortSignal.timeout(15000)
    });
    if (!res.ok) throw Error('Photo unavailable');
    const data=await res.json();
    if (typeof data.signedURL!=='string') throw Error('Invalid signed URL');
    const url=new URL(data.signedURL.startsWith('/object/') ? '/storage/v1'+data.signedURL : data.signedURL,storage);
    if (url.origin!==storage.origin||!url.pathname.startsWith('/storage/v1/object/sign/venue-community-photos/')) throw Error('Invalid signed URL');
    return url.href;
  }
  async function loadPhotos(v) {
    const note=get('venue-photo-note'), gallery=get('venue-gallery'), cover=get('venue-cover');
    try {
      const photos=(await readPublicRows('venue_photos',{select:'id,venue_id,storage_path,caption,sort_order,is_cover',venue_id:'eq.'+v.id,published:'eq.true',moderation_status:'eq.approved'})).filter(p=>p.venue_id===v.id)
        .sort((a,b)=>Number(Boolean(b.is_cover))-Number(Boolean(a.is_cover))||(a.sort_order??0)-(b.sort_order??0));
      if (!photos.length) { note.textContent='No approved venue photos yet.'; return; }
      const loaded=await Promise.allSettled(photos.map(async p=>({p,url:await signPhoto(p.storage_path)})));
      let count=0;
      for (const r of loaded) {
        if (r.status!=='fulfilled') continue;
        const {p,url}=r.value,figure=element('figure','venue-gallery-photo'),img=element('img','');
        img.alt=text(p.caption)||'Photo of '+v.name; img.loading='lazy';
        img.addEventListener('error',()=>{figure.remove();note.textContent='Some photos are temporarily unavailable.';});
        img.src=url; figure.append(img);
        if (text(p.caption)) figure.append(element('figcaption','secondary-text',p.caption));
        gallery.append(figure);
        if (count===0) {
          cover.addEventListener('error',()=>{if(cover.getAttribute('src')!=='assets/venue-placeholder.webp'){cover.src='assets/venue-placeholder.webp';cover.alt='Generic venue illustration';get('venue-cover-caption').textContent='Venue illustration';}});
          cover.src=url; cover.alt='Photo of '+v.name; get('venue-cover-caption').textContent='Venue photo';
        }
        count++;
      }
      note.textContent=count===photos.length?'':count?'Some photos are temporarily unavailable.':'Photos temporarily unavailable.';
    } catch { note.textContent='Photos temporarily unavailable.'; }
  }
  async function loadVenue() {
    if (!slug || !/^[a-z0-9][a-z0-9-]{0,249}$/i.test(slug)) { get('venue-message').textContent='Choose a venue from Find Karaoke.'; return; }
    try {
      const rows=await readPublicRows('venues',{select:'id,name,slug,city,state,postal_code,address_line1,phone,website,description,amenities,karaoke_schedule,special_events_only,schedule_verification',slug:'eq.'+slug,published:'eq.true',publication_status:'eq.published'});
      const matches=rows.filter(v=>v.slug===slug);
      if (matches.length!==1) {get('venue-message').textContent='This venue is not available.';return;}
      const v=matches[0]; renderDetails(v);
      initVenueFavorites(v);
      await Promise.all([loadShows(v),loadReviews(v),loadPhotos(v)]);
    } catch { get('venue-message').textContent='Venue details temporarily unavailable. Please refresh to try again.'; }
  }

  // Keep contact details and amenities visible while switching the main panel.
  function initVenueTabs() {
    const buttons = [...document.querySelectorAll('.venue-tabs [role="tab"]')];
    const panels = buttons.map(button => get(button.getAttribute('aria-controls')));
    function activate(index, focus = false, updateHash = true) {
      if (index < 0 || index >= buttons.length) return;
      buttons.forEach((button,i) => {
        button.setAttribute('aria-selected',String(i===index));
        button.tabIndex = i===index ? 0 : -1;
        panels[i].hidden = i!==index;
      });
      if (updateHash) {
        const url = new URL(location.href);
        url.hash = panels[index].id;
        history.replaceState(null,'',url);
      }
      if (focus) buttons[index].focus();
    }
    const fromHash = () => {
      const i = panels.findIndex(panel => '#'+panel.id===location.hash);
      activate(i<0?0:i,false,false);
    };
    buttons.forEach((button,i) => {
      button.addEventListener('click',()=>activate(i));
      button.addEventListener('keydown',event=>{
        const next = event.key==='ArrowRight' ? (i+1)%buttons.length :
          event.key==='ArrowLeft' ? (i+buttons.length-1)%buttons.length :
          event.key==='Home' ? 0 : event.key==='End' ? buttons.length-1 : -1;
        if (next>=0) { event.preventDefault(); activate(next,true); }
      });
    });
    document.querySelectorAll('[data-venue-open]').forEach(button=>{
      button.addEventListener('click',()=>{
        const i=panels.findIndex(panel=>panel.id===button.dataset.venueOpen);
        if(i>=0) activate(i,true);
      });
    });
    window.addEventListener('hashchange',fromHash);
    fromHash();
  }
  initVenueTabs();

  loadVenue();
})();
