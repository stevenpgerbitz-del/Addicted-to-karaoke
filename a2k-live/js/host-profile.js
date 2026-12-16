'use strict';
// Read-only KJ directory using the existing session and profile visibility rules.
(() => {
  const get = id => document.getElementById(id);
  const text = v => typeof v === 'string' ? v.trim() : '';
  const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const node = (tag, value, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; if (value !== undefined) n.textContent = value; return n; };
  const set = (id, value) => { get(id).textContent = value; };
  let client=null, session=null, invalidated=false;
  let avatarResolver = null;
  const signedIn=()=>Boolean(session?.access_token&&session?.user&&!session.user.is_anonymous);
  const visibilityFilter=()=>signedIn()?'in.(public,members)':'eq.public';
  function visibleHost(h) { return uuid(h?.user_id)&&text(h.stage_name)&&h.directory_visible===true&&Array.isArray(h.karaoke_interests)&&h.karaoke_interests.includes('kj')&&(h.profile_visibility==='public'||(signedIn()&&h.profile_visibility==='members')); }
  const hostFields='user_id,stage_name,profile_visibility,directory_visible,karaoke_interests,avatar_path,updated_at,profile_slug';
  const profileSlug=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,249}$/.test(v);
  function hostRoute(params) {
    const pathSlug=atkPathSlug('hosts');
    if(pathSlug)return {key:'profile_slug',value:pathSlug};
    if(params.has('slug'))return profileSlug(params.get('slug'))?{key:'profile_slug',value:params.get('slug')}:false;
    if(params.has('id'))return uuid(params.get('id'))?{key:'user_id',value:params.get('id')}:false;
    return null;
  }
  function hostHref(h) {
    return profileSlug(h.profile_slug)?atkProfileHref('hosts',h.profile_slug):atkPreviewRoot+'host.html?id='+encodeURIComponent(h.user_id);
  }
  const route=hostRoute(new URLSearchParams(location.search));
  if(route?.key==='profile_slug')atkCanonicalProfile(atkProfileHref('hosts',route.value));
  const categories = [['host_personality','Host personality'],['rotation_fairness','Rotation fairness'],['sound_quality','Sound quality'],['song_selection','Song selection'],['crowd_engagement','Crowd engagement']];
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const rating = v => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  const time = v => { const m = text(v).match(/^(\d{1,2}):(\d{2})$/); if (!m || +m[1]>23 || +m[2]>59) return ''; const h = +m[1]; return (h%12||12)+':'+m[2]+(h<12?' AM':' PM'); };
  async function read(table, filters, order) {
    const all = [];
    for (let offset=0;;offset+=200) {
      const q = new URLSearchParams({...filters, order, limit:'200',offset:String(offset)});
      const response = await fetch(publicApi+table+'?'+q, {headers:{apikey:publicKey,Accept:'application/json',...(signedIn()?{Authorization:'Bearer '+session.access_token}:{})},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('Public host data unavailable');
      const rows = await response.json(); if (!Array.isArray(rows)) throw Error('Invalid public host data');
      all.push(...rows); if(rows.length<200) return all;
    }
  }
  function link(label, href, detail) { const a=node('a',undefined,'related-link'); a.href=href; a.append(node('strong',label)); if(detail) a.append(node('span',detail)); return a; }
  function venueLink(v) { return link(v.name,atkProfileHref('venues',v.slug),[v.city,v.state].filter(Boolean).join(', ')); }
  const defaultAvatar='/assets/a2k-avatar-microphone-theatrical.png';
  async function avatarSource(profile, preferences, id) {
    // Preserve existing directory, audience and explicit photo visibility checks.
    if (invalidated || !avatarResolver || !uuid(id) ||
        profile?.user_id !== id || !visibleHost(profile) ||
        preferences?.user_id !== id || preferences.show_photo !== true ||
        profile.avatar_path !== id + '/avatar.jpg') {
      return defaultAvatar;
    }

    const url = await avatarResolver.resolve({
      memberId: id,
      avatarPath: profile.avatar_path,
    });

    return invalidated ? null : url;
  }
  function setAvatar(img, src) {
    img.addEventListener('error',()=>{if(img.getAttribute('src')!==defaultAvatar)img.src=defaultAvatar;});
    img.src=src;
  }
  async function memberDetails(hosts) {
    const avatars=new Map(),prefs=new Map(),verified=new Set();
    for(let i=0;i<hosts.length;i+=100) {
      const chunk=hosts.slice(i,i+100).filter(visibleHost);
      if(!chunk.length)continue;
      const ids=chunk.map(h=>h.user_id);
      try {
        const rows=await read('member_public_preferences',{select:'user_id,show_photo,show_kj_schedule',user_id:'in.('+ids.join(',')+')'},'user_id.asc');
        for(const p of rows)if(ids.includes(p.user_id))prefs.set(p.user_id,p);
      } catch { /* Keep generic photo and withhold schedule if preferences are unavailable. */ }
      // Bound concurrent signing requests and discard stale account results.
      for (let j = 0; j < chunk.length; j += 8) {
        if (invalidated) break;

        await Promise.all(chunk.slice(j, j + 8).map(async h => {
          const url = await avatarSource(h, prefs.get(h.user_id), h.user_id);

          if (!invalidated && url !== null) {
            avatars.set(h.user_id, url);
          }
        }));
      }
      if (invalidated) return { avatars, prefs, verified };
      if(client)try {
        const {data,error}=await client.rpc('a2k_public_member_emblems',{p_user_ids:ids});
        if(!error&&Array.isArray(data))for(const r of data)if(ids.includes(r.user_id)&&r.is_verified===true)verified.add(r.user_id);
      } catch { /* Missing verification data never implies a verified account. */ }
    }
    return {avatars,prefs,verified};
  }
  function verificationMark() {
    const mark=node('span','✓','host-verified');
    mark.setAttribute('role','img');mark.setAttribute('aria-label','Verified account');mark.title='Verified account';return mark;
  }
  function hostCard(h, details) {
    const card=node('article',undefined,'listing host-card');
    const identity=node('div',undefined,'listing-identity');
    const mark=node('span',undefined,'host-card-mark');
    mark.setAttribute('aria-hidden','true');
    const photo=node('img');
    photo.alt='';photo.loading='eager';photo.decoding='async';photo.width=60;photo.height=60;
    setAvatar(photo,details.avatars.get(h.user_id)||defaultAvatar);
    mark.append(photo);
    const title=node('div',undefined,'host-card-title');
    const name=node('h3',h.stage_name);
    if(details.verified.has(h.user_id))name.append(verificationMark());
    title.append(name,node('p','Karaoke host'));
    identity.append(mark,title);
    const action=node('a','View host profile','listing-details listing-link');
    action.href=hostHref(h);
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
    const status=node('span','', 'secondary-text');status.setAttribute('role','status');toggle.after(status);
    atkLayout.bind(buttons,b=>b.dataset.hostView,select,status);
    toggle.hidden=false;
  }
  async function directory() {
    const rows=await read('member_profiles',{select:hostFields,karaoke_interests:'cs.{kj}',directory_visible:'eq.true',profile_visibility:visibilityFilter()},'stage_name.asc,user_id.asc');
    const visible=rows.filter(visibleHost);
    const details=await memberDetails(visible);
    if(invalidated)return;
    const grid=get('host-directory');
    set('host-message',visible.length?visible.length+' karaoke '+(visible.length===1?'host':'hosts'):'No visible karaoke hosts yet.');
    grid.replaceChildren(...visible.map(h=>hostCard(h,details)));
    grid.hidden=visible.length===0;
    if(visible.length)initDirectoryViews();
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
  const compactTime=v=>time(v).replace(/:00(?= [AP]M$)/,'');
  function weeklyAppearances(list, now) {
    return list.filter(r=>days.includes(r.day)).map(r=>{
      const offset=(days.indexOf(r.day)-now.getDay()+7)%7;
      const date=new Date(now);date.setHours(12,0,0,0);date.setDate(date.getDate()+offset);
      return {r,offset,date};
    }).sort((a,b)=>a.offset-b.offset||text(a.r.start_time).localeCompare(text(b.r.start_time))||text(a.r.venue_name).localeCompare(text(b.r.venue_name)));
  }
  function appearanceLabel(item) {
    const {r,offset,date}=item;
    if(offset===0)return /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(text(r.start_time))&&Number(r.start_time.slice(0,2))>=17?'Tonight':'Today';
    return offset===1?'Tomorrow':date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
  }
  function appearanceTime(r, separator=' – ') {
    const start=compactTime(r.start_time),end=compactTime(r.end_time);
    return start?start+(end?separator+end:''):'Time not listed';
  }
  function nextRegularShow(list, now) {
    const item=weeklyAppearances(list,now)[0];
    if(!item)return 'No upcoming regular hosting nights listed';
    return appearanceLabel(item)+' · '+appearanceTime(item.r,'–')+' · '+item.r.venue_name;
  }
  function appearanceLink(item,v) {
    const a=node('a',undefined,'host-appearance');
    a.href=atkProfileHref('venues',v.slug);
    const tile=node('span',undefined,'host-appearance-date');
    tile.setAttribute('aria-hidden','true');
    tile.append(node('span',item.date.toLocaleDateString('en-US',{weekday:'short'}).toUpperCase()),node('strong',String(item.date.getDate())));
    const info=node('span',undefined,'host-appearance-info');
    const label=node('span',appearanceLabel(item),'host-appearance-label');
    const name=node('strong',v.name,'host-appearance-name');
    const location=node('span',[v.city,v.state].filter(Boolean).join(', '),'host-appearance-location');
    const when=node('span',appearanceTime(item.r),'host-appearance-time');
    info.append(label,name);if(location.textContent)info.append(location);info.append(when);
    a.append(tile,info);
    a.setAttribute('aria-label',v.name+', '+item.date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+', '+when.textContent);
    return a;
  }
  function renderHostWeek(list,items,state='ready') {
    const section=get('host-hosting-nights');
    if(state==='private'){
      section.hidden=true;set('host-next-show','Hosting schedule not shared');return;
    }
    set('host-next-show',state==='failed'?'Hosting schedule temporarily unavailable':nextRegularShow(list,new Date()));
    for(const button of get('host-week').querySelectorAll('button')){
      const day=days[Number(button.dataset.weekday)];
      const targets=list.filter(r=>r.day===day);
      const target=targets[0];
      button.disabled=!target;
      button.classList.toggle('has-karaoke',Boolean(target));
      button.setAttribute('aria-label',day+(target?' — '+targets.length+' regular hosting '+(targets.length===1?'appearance':'appearances')+'; view schedule':state==='failed'?' — Schedule unavailable':' — No regular hosting listed'));
      button.onclick=target?()=>{
        document.querySelector('[data-tab="host-schedule"]').click();
        const item=items.get(target);
        if(item){item.focus({preventScroll:true});item.scrollIntoView({block:'nearest'});}
      }:null;
    }
    const note=get('host-week-note');
    note.textContent=state==='failed'?'Schedule temporarily unavailable.':'';
    note.hidden=state!=='failed';
    section.setAttribute('aria-busy','false');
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
  function paintHeroRating(avg,failed=false){
    const mics=get('host-rating-mics'),value=get('host-rating-value'),status=get('host-hero-rating');
    mics.replaceChildren();
    if(failed||avg===null){
      mics.hidden=true;value.hidden=true;status.hidden=false;
      status.textContent=failed?'Ratings unavailable':'No ratings yet';return;
    }
    const rounded=Math.round(avg*2)/2;
    for(let i=0;i<5;i++)mics.append(microphone(Math.max(0,Math.min(1,rounded-i))));
    mics.hidden=false;value.hidden=false;status.hidden=true;
    value.textContent=avg.toFixed(1)+' / 5';
    value.setAttribute('aria-label',avg.toFixed(1)+' out of 5 microphones');
  }
  async function schedule(id) {
    try {
      const [rows,all]=await Promise.all([read('rpc/a2k_public_kj_schedule',{p_user_id:id},'venue_id.asc,day.asc,start_time.asc'),publicVenues]);
      const map=new Map(all.filter(v=>text(v.slug)&&text(v.name)).map(v=>[v.id,v]));
      const seen=new Set();
      const list=rows.filter(r=>map.has(r.venue_id)&&days.includes(r.day)).filter(r=>{const k=JSON.stringify([r.venue_id,r.day,r.start_time,r.end_time]);if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>days.indexOf(a.day)-days.indexOf(b.day)||text(a.start_time).localeCompare(text(b.start_time)));
      const items=new Map();
      for(const r of list)r.venue_name=map.get(r.venue_id).name;
      const now=new Date(),ordered=weeklyAppearances(list,now);
      const container=get('host-schedule-list');
      container.replaceChildren();
      for(const item of ordered) {
        const entry=appearanceLink(item,map.get(item.r.venue_id));
        container.append(entry);items.set(item.r,entry);
      }
      get('host-schedule-note').hidden=ordered.length>0;
      set('host-schedule-note',ordered.length?'':'No regular hosting times listed.');
      get('host-schedule-disclaimer').hidden=ordered.length===0;
      renderHostWeek(ordered.map(item=>item.r),items);
    } catch { set('host-schedule-note','Schedule temporarily unavailable.');renderHostWeek([],new Map(),'failed'); }
  }
  async function reviews(id) {
    try {
      const rows=(await read('kj_reviews',{select:'id,host_user_id,status,host_personality,rotation_fairness,sound_quality,song_selection,crowd_engagement,comment,attended_on',host_user_id:'eq.'+id,status:'eq.approved'},'id.asc')).filter(r=>r.host_user_id===id&&r.status==='approved');
      const scores=rows.map(r=>mean(categories.map(([k])=>r[k]).filter(rating))).filter(x=>x!==null);
      const avg=mean(scores); const count=rows.length+' approved review'+(rows.length===1?'':'s');
      paintHeroRating(avg);
      get('host-rating-summary').hidden=avg===null;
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
    } catch { paintHeroRating(null,true);for(const id of ['host-rating-note','host-review-note'])set(id,'Ratings and reviews temporarily unavailable.'); }
  }
  function initHostFavorites(id) {
    const button=get('host-favorite'),count=get('host-favorite-count'),message=get('host-favorite-message');
    let saved=false,ready=false,busy=false,countReady=false;
    const member=signedIn()?session.user.id:null;
    const valid=()=>!invalidated&&(signedIn()?session.user.id:null)===member;
    const inform=value=>{if(valid()){message.textContent=value;message.hidden=!value;}};
    const paint=()=>{if(valid()){button.setAttribute('aria-pressed',String(saved));button.querySelector('span').textContent=saved?'Favorited':'Favorite';button.disabled=!ready||busy;}};
    async function refreshCount(){
      try {
        const response=await fetch(publicApi+'rpc/atk_public_host_favorite_count?'+new URLSearchParams({p_host_user_id:id}),{headers:{apikey:publicKey,Accept:'application/json',...(signedIn()?{Authorization:'Bearer '+session.access_token}:{})},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw Error('Count unavailable');
        const n=await response.json();
        if(!Number.isSafeInteger(n)||n<0)throw Error('Count unavailable');
        if(valid()){countReady=true;count.textContent='Favorited by '+n+(n===1?' member':' members');}
      }catch{if(valid()){countReady=false;count.textContent='Favorite count unavailable';}}
    }
    async function refreshState(){
      ready=false;paint();
      if(!client){inform('Sign-in unavailable. Refresh to try again.');return;}
      if(!member){ready=true;paint();return;}
      try {
        const {data,error}=await client.from('host_favorites').select('host_user_id').eq('user_id',member).eq('host_user_id',id).maybeSingle();
        if(error)throw error;
        if(valid()){saved=Boolean(data);ready=true;paint();}
      }catch{inform('Could not load your favorites. Refresh to try again.');}
    }
    button.addEventListener('click',async()=>{
      if(!valid()||!ready||busy)return;
      if(!member){atkRememberReturn();location.assign(atkPreviewRoot+'signin.html');return;}
      busy=true;paint();inform('');
      let failed=false;
      try {
        const result=saved
          ?await client.from('host_favorites').delete().eq('user_id',member).eq('host_user_id',id)
          :await client.from('host_favorites').upsert({user_id:member,host_user_id:id},{onConflict:'user_id,host_user_id',ignoreDuplicates:true});
        if(result.error)throw result.error;
      }catch{failed=true;}
      finally{
        if(valid()){await Promise.all([refreshState(),refreshCount()]);busy=false;paint();if(failed)inform('Unable to update favorites. Please try again.');}
      }
    });
    void refreshCount();void refreshState();
  }
  async function profile(target) {
    const rows=await read('member_profiles',{select:hostFields+',bio',[target.key]:'eq.'+target.value,karaoke_interests:'cs.{kj}',directory_visible:'eq.true',profile_visibility:visibilityFilter()},'user_id.asc');
    const host=rows.find(r=>r[target.key]===target.value&&visibleHost(r));
    if(!host){set('host-message','This host profile is not available.');return;}
    const details=await memberDetails([host]);
    if(invalidated)return;
    const id=host.user_id;
    // Only canonicalize after the viewer is allowed to see the host.
    atkCanonicalProfile(hostHref(host));
    set('host-name',host.stage_name);document.title=host.stage_name+' | Addicted to Karaoke';
    get('host-account-verified').hidden=!details.verified.has(id);
    atkTextEditor.render(get('host-bio'),host.bio,'No biography has been added.');
    const avatar=details.avatars.get(id)||defaultAvatar;
    setAvatar(get('host-cover'),avatar);
    get('host-status').hidden=true;get('host-content').hidden=false;
    initHostFavorites(id);
    if(details.prefs.get(id)?.show_kj_schedule===true)await Promise.all([venues(id),schedule(id),reviews(id)]);
    else {
      set('host-venue-note','Hosting venues are not shared.');
      set('host-schedule-note','Hosting schedule is not shared.');
      renderHostWeek([],new Map(),'private');
      await reviews(id);
    }
  }
  async function init() {
    try {
      client=await atkAccountClient();
      avatarResolver = A2KAvatar.createAvatarResolver({
        client,
        storageOrigin: new URL(publicApi).origin,
      });
      const {data,error}=await client.auth.getSession();
      if(!error)session=data?.session||null;
      const identity=()=>signedIn()?session.user.id:null;
      client.auth.onAuthStateChange((event,next)=>{
        const before=identity();session=next;
        if(before!==identity()){
          invalidated=true;
          avatarResolver?.invalidate();
          get('host-cover').removeAttribute('src');
          get('host-directory').replaceChildren();get('host-content').hidden=true;
          get('host-status').hidden=false;set('host-message','Refreshing host visibility…');
          location.reload();
        }
      });
    } catch { session=null;client=null;avatarResolver=null; }
    if(invalidated)return;
    if(route===null){if(atkPreviewRoot)atkCanonicalProfile(atkPreviewRoot+'hosts/');await directory();}
    else if(!route)set('host-message','This host profile is not available.');
    else await profile(route);
  }
  init().catch(()=>{if(!invalidated)set('host-message','Host information temporarily unavailable. Please refresh to try again.');});
})();
