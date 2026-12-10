'use strict';
// Read-only public KJ directory. Private member information is never used.
(() => {
  const get = id => document.getElementById(id);
  const text = v => typeof v === 'string' ? v.trim() : '';
  const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const node = (tag, value, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; if (value !== undefined) n.textContent = value; return n; };
  const set = (id, value) => { get(id).textContent = value; };
  const hostId = new URLSearchParams(location.search).get('id');
  const categories = [['host_personality','Host personality'],['rotation_fairness','Rotation fairness'],['sound_quality','Sound quality'],['song_selection','Song selection'],['crowd_engagement','Crowd engagement']];
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const rating = v => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  const time = v => { const m = text(v).match(/^(\d{1,2}):(\d{2})$/); if (!m || +m[1]>23 || +m[2]>59) return ''; const h = +m[1]; return (h%12||12)+':'+m[2]+(h<12?' AM':' PM'); };
  async function read(table, filters, order) {
    const all = [];
    for (let offset=0;;offset+=200) {
      const q = new URLSearchParams({...filters, order, limit:'200',offset:String(offset)});
      const response = await fetch(publicApi+table+'?'+q, {headers:{apikey:publicKey,Accept:'application/json'},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('Public host data unavailable');
      const rows = await response.json(); if (!Array.isArray(rows)) throw Error('Invalid public host data');
      all.push(...rows); if(rows.length<200) return all;
    }
  }
  function link(label, href, detail) { const a=node('a',undefined,'related-link'); a.href=href; a.append(node('strong',label)); if(detail) a.append(node('span',detail)); return a; }
  function venueLink(v) { return link(v.name,'venue.html?slug='+encodeURIComponent(v.slug),[v.city,v.state].filter(Boolean).join(', ')); }
  const defaultAvatar='/assets/a2k-avatar-microphone-theatrical.png';
  function avatarSource(profile, preferences, id) {
    // Fail closed: only an explicitly public profile and photo preference.
    if (!uuid(id)||profile?.user_id!==id||profile.profile_visibility!=='public'||
        preferences?.user_id!==id||preferences.show_photo!==true||
        profile.avatar_path!==id+'/avatar.jpg') return defaultAvatar;
    return new URL('/storage/v1/object/public/member-avatars/'+id+'/avatar.jpg',publicApi).href+
      '?v='+encodeURIComponent(profile.updated_at||'1');
  }
  function setAvatar(img, src) {
    img.addEventListener('error',()=>{if(img.getAttribute('src')!==defaultAvatar)img.src=defaultAvatar;});
    img.src=src;
  }
  async function publicAvatars(ids) {
    const sources=new Map();
    // Bound query length; never request private/member-only profile rows.
    for(let i=0;i<ids.length;i+=100) {
      const chunk=ids.slice(i,i+100).filter(uuid);
      if(!chunk.length)continue;
      const filter='in.('+chunk.join(',')+')';
      try {
        const [profiles,prefs]=await Promise.all([
          read('member_profiles',{select:'user_id,profile_visibility,avatar_path,updated_at',user_id:filter,profile_visibility:'eq.public'},'user_id.asc'),
          read('member_public_preferences',{select:'user_id,show_photo',user_id:filter},'user_id.asc')
        ]);
        const byId=new Map(profiles.map(p=>[p.user_id,p]));
        const byPref=new Map(prefs.map(p=>[p.user_id,p]));
        for(const id of chunk)sources.set(id,avatarSource(byId.get(id),byPref.get(id),id));
      } catch { /* Keep the generic image if privacy settings cannot be read. */ }
    }
    return sources;
  }
  function hostCard(h, avatars) {
    const card=node('article',undefined,'listing host-card');
    const identity=node('div',undefined,'listing-identity');
    const mark=node('span',undefined,'host-card-mark');
    mark.setAttribute('aria-hidden','true');
    const photo=node('img');
    photo.alt='';photo.loading='lazy';photo.decoding='async';photo.width=60;photo.height=60;
    setAvatar(photo,avatars.get(h.user_id)||defaultAvatar);
    mark.append(photo);
    const title=node('div',undefined,'host-card-title');
    title.append(node('h3',h.stage_name),node('p','Karaoke host'));
    identity.append(mark,title);
    const action=node('a','View host profile','listing-details listing-link');
    action.href='host.html?id='+encodeURIComponent(h.user_id);
    action.setAttribute('aria-label','View host profile: '+h.stage_name);
    card.append(identity,action);
    return card;
  }
  function initDirectoryViews() {
    const grid=get('host-directory');
    const toggle=get('host-view-toggle');
    const buttons=[...toggle.querySelectorAll('[data-host-view]')];
    function select(view) {
      grid.classList.toggle('list',view==='list');
      for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.hostView===view));
    }
    for(const b of buttons)b.addEventListener('click',()=>select(b.dataset.hostView));
    select('cards');
    toggle.hidden=false;
  }
  async function directory() {
    const rows=await read('kj_review_hosts',{select:'user_id,stage_name',enabled:'eq.true'},'stage_name.asc,user_id.asc');
    const visible=rows.filter(h=>uuid(h.user_id)&&text(h.stage_name));
    const grid=get('host-directory');
    set('host-message',visible.length?visible.length+' public karaoke '+(visible.length===1?'host':'hosts'):'No public host listings yet.');
    const avatars=await publicAvatars(visible.map(h=>h.user_id));
    grid.replaceChildren(...visible.map(h=>hostCard(h,avatars)));
    grid.hidden=visible.length===0;
    if(visible.length)initDirectoryViews();
  }
  async function bio(id) {
    try {
      const rows=await read('member_profiles',{select:'user_id,bio',user_id:'eq.'+id,profile_visibility:'eq.public'},'user_id.asc');
      const p=rows.find(r=>r.user_id===id); const value=text(p?.bio);
      set('host-bio',value||'No public biography has been added.');
    } catch { set('host-bio','Biography temporarily unavailable.'); }
  }
  async function venues(id) {
    try {
      const [associations, all]=await Promise.all([read('kj_review_venues',{select:'venue_id,host_user_id',host_user_id:'eq.'+id},'venue_id.asc'),publicVenues]);
      const ids=new Set(associations.filter(r=>r.host_user_id===id).map(r=>r.venue_id));
      const list=all.filter(v=>ids.has(v.id)&&text(v.slug)&&text(v.name));
      for(const v of list) get('host-venues').append(venueLink(v));
      set('host-venue-note',list.length?'Approved venue associations':'No public venue associations listed.');
    } catch { set('host-venue-note','Venue information temporarily unavailable.'); }
  }
  async function schedule(id) {
    try {
      const [rows,all]=await Promise.all([read('rpc/a2k_public_kj_schedule',{p_user_id:id},'venue_id.asc,day.asc,start_time.asc'),publicVenues]);
      const map=new Map(all.filter(v=>text(v.slug)&&text(v.name)).map(v=>[v.id,v]));
      const seen=new Set();
      const list=rows.filter(r=>map.has(r.venue_id)&&days.includes(r.day)).filter(r=>{const k=JSON.stringify([r.venue_id,r.day,r.start_time,r.end_time]);if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>days.indexOf(a.day)-days.indexOf(b.day)||text(a.start_time).localeCompare(text(b.start_time)));
      for(const r of list) {
        const section=node('article',undefined,'review'); const start=time(r.start_time),end=time(r.end_time);
        section.append(node('h3',r.day),venueLink(map.get(r.venue_id)),node('p',start?(start+(end?' – '+end:'')):'Time not listed','secondary-text')); get('host-schedule-list').append(section);
      }
      set('host-schedule-note',list.length?'Regular public hosting schedule':'No public hosting times listed.');
    } catch { set('host-schedule-note','Schedule temporarily unavailable.'); }
  }
  async function reviews(id) {
    try {
      const rows=(await read('kj_reviews',{select:'id,host_user_id,status,host_personality,rotation_fairness,sound_quality,song_selection,crowd_engagement,comment,attended_on',host_user_id:'eq.'+id,status:'eq.approved'},'id.asc')).filter(r=>r.host_user_id===id&&r.status==='approved');
      const scores=rows.map(r=>mean(categories.map(([k])=>r[k]).filter(rating))).filter(x=>x!==null);
      const avg=mean(scores); const count=rows.length+' approved review'+(rows.length===1?'':'s');
      set('host-hero-rating',avg===null?'Not yet rated':avg.toFixed(1)+' / 5 microphones · '+count);
      set('host-rating-note',avg===null?'No published ratings yet.':avg.toFixed(1)+' / 5 microphones · '+count);
      set('host-review-note',rows.length?count:'No approved singer reviews yet.');
      for(const [k,label] of categories) {
        const score=mean(rows.map(r=>r[k]).filter(rating)); if(score===null)continue;
        const li=node('li'); li.append(node('span',label),node('strong',score.toFixed(1)));get('host-rating-list').append(li);
      }
      for(const r of rows) {
        const a=node('article',undefined,'review');const s=mean(categories.map(([k])=>r[k]).filter(rating));
        a.append(node('p',s===null?'Singer review':s.toFixed(1)+' / 5 microphones','rating'));
        if(text(r.comment))a.append(node('p',r.comment,'secondary-text')); get('host-review-list').append(a);
      }
    } catch { for(const id of ['host-hero-rating','host-rating-note','host-review-note'])set(id,'Ratings and reviews temporarily unavailable.'); }
  }
  async function profile(id) {
    const rows=await read('kj_review_hosts',{select:'user_id,stage_name',enabled:'eq.true',user_id:'eq.'+id},'user_id.asc');
    const host=rows.find(r=>r.user_id===id&&text(r.stage_name));
    if(!host){set('host-message','This host profile is not available.');return;}
    set('host-name',host.stage_name);document.title=host.stage_name+' | Addicted to Karaoke';
    get('host-status').hidden=true;get('host-content').hidden=false;
    await Promise.all([bio(id),venues(id),schedule(id),reviews(id),publicAvatars([id]).then(avatars=>{
      setAvatar(get('host-cover'),avatars.get(id)||defaultAvatar);
      set('host-cover-caption',avatars.get(id)&&avatars.get(id)!==defaultAvatar?'Host profile picture':'Default profile picture');
    })]);
  }
  if(hostId===null) directory().catch(()=>set('host-message','Host directory temporarily unavailable.'));
  else if(!uuid(hostId)) set('host-message','This host profile is not available.');
  else profile(hostId).catch(()=>set('host-message','Host profile temporarily unavailable.'));
})();
