'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const fallback='/assets/a2k-avatar-microphone-theatrical.png';
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const clean=v=>typeof v==='string'?v.trim():'';
  let client,identity,revision=0,leaving=false;
  const member=s=>s?.user&&!s.user.is_anonymous&&uuid(s.user.id)?s.user:null;
  const tabs=[...document.querySelectorAll('.member-tabs [role="tab"]')];
  const panels=tabs.map(tab=>$(tab.getAttribute('aria-controls')));
  function activateTab(index,focus=false){
    if(index<0||index>=tabs.length)return;
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
      panels[i].hidden=i!==index;
    });
    if(focus)tabs[index].focus();
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>activateTab(i));
    tab.addEventListener('keydown',event=>{
      const next=event.key==='ArrowRight'?(i+1)%tabs.length:
        event.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:
        event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
      if(next>=0){event.preventDefault();activateTab(next,true);}
    });
  });
  // One browser-local display preference for both favorites tabs.
  function initFavoriteViews(){
    const buttons=[...document.querySelectorAll('[data-favorite-view]')];
    const lists=['member-venues-list','member-hosts-list'].map($);
    const key='a2k.member.favorites.view';
    function select(value,remember=false){
      const view=value==='list'?'list':'cards';
      for(const list of lists)list.classList.toggle('is-list',view==='list');
      for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.favoriteView===view));
      if(remember)try{localStorage.setItem(key,view);}catch{}
    }
    let preferred='cards';
    try{preferred=localStorage.getItem(key)||preferred;}catch{}
    select(preferred);
    for(const button of buttons)button.addEventListener('click',()=>select(button.dataset.favoriteView,true));
  }
  initFavoriteViews();
  // Reserve layout, but do not display the fallback before profile lookup.
  let portraitRequest=0;
  function resetPortrait(){
    portraitRequest++;
    const img=$('member-avatar');img.hidden=true;img.removeAttribute('src');
  }
  async function showPortrait(url,ticket){
    const request=++portraitRequest;
    const active=()=>ticket===revision&&request===portraitRequest&&!leaving;
    const load=src=>new Promise(resolve=>{
      const img=new Image();let timer;
      const finish=ok=>{clearTimeout(timer);img.onload=null;img.onerror=null;resolve(ok?src:null);};
      img.onload=()=>finish(true);img.onerror=()=>finish(false);
      timer=setTimeout(()=>finish(false),12000);img.src=src;
    });
    let ready=await load(url);
    if(!active())return;
    if(!ready&&url!==fallback)ready=await load(fallback);
    if(!active())return;
    if(ready){const img=$('member-avatar');img.src=ready;img.hidden=false;}
  }
  function clear() {
    revision++; $('member-content').hidden=true; activateTab(0);
    for(const id of ['member-name','member-email','member-number','member-interests','member-title','member-profile-note','member-signout-note'])$(id).textContent='';
    $('member-number').hidden=true;$('member-badges').replaceChildren();$('member-badges').hidden=true;
    resetPortrait();$('member-host-link').hidden=true;
    $('member-venues-list').replaceChildren();$('member-hosts-list').replaceChildren();
    $('member-venues-note').textContent='Loading…';$('member-hosts-note').textContent='Loading…';
  }
  function goGuest(){if(leaving)return;leaving=true;clear();location.replace('signin.html');}
  function error(msg){clear();$('member-loading').hidden=true;$('member-error-message').textContent=msg;$('member-error').hidden=false;}
  const venueFallback='assets/venue-placeholder.webp';
  function favoriteHostPhoto(row,preference){
    if(!uuid(row.user_id)||row.directory_visible!==true||!['public','members'].includes(row.profile_visibility)||
      !row.karaoke_interests?.includes('kj')||preference?.user_id!==row.user_id||preference.show_photo!==true||
      row.avatar_path!==row.user_id+'/avatar.jpg')return fallback;
    return new URL('/storage/v1/object/public/member-avatars/'+row.user_id+'/avatar.jpg',publicApi).href+'?v='+encodeURIComponent(row.updated_at||'1');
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

  async function favoritePhotos(rows,hosts,ticket){
    const result=new Map();
    for(let i=0;i<rows.length;i+=100){
      if(ticket!==revision)return result;
      const chunk=rows.slice(i,i+100),ids=chunk.map(r=>hosts?r.user_id:r.id).filter(uuid);
      if(!ids.length)continue;
      try{
        if(hosts){
          const prefs=await readPages(()=>client.from('member_public_preferences').select('user_id,show_photo').in('user_id',ids).order('user_id',{ascending:true}));
          if(ticket!==revision)return result;
          const map=new Map(prefs.filter(x=>ids.includes(x.user_id)).map(x=>[x.user_id,x]));
          for(const r of chunk)result.set(r.user_id,favoriteHostPhoto(r,map.get(r.user_id)));
        }else{
          const photos=await readPublicRows('venue_photos',{select:'id,venue_id,storage_path,sort_order,is_cover,published,moderation_status',venue_id:'in.('+ids.join(',')+')',published:'eq.true',moderation_status:'eq.approved'});
          if(ticket!==revision)return result;
          const sorted=photos.filter(x=>ids.includes(x.venue_id)&&x.published===true&&x.moderation_status==='approved')
            .sort((a,b)=>Number(Boolean(b.is_cover))-Number(Boolean(a.is_cover))||(a.sort_order??0)-(b.sort_order??0)||String(a.id).localeCompare(String(b.id)));
          for(let j=0;j<ids.length;j+=8){
            if(ticket!==revision)return result;
            await Promise.all(ids.slice(j,j+8).map(async id=>{
              for(const photo of sorted.filter(x=>x.venue_id===id)){
                if(ticket!==revision)return;
                try{const url=await signPhoto(photo.storage_path);if(ticket===revision)result.set(id,url);break;}catch{}
              }
            }));
          }
        }
      }catch{ /* Missing preferences or approved photos use the generic illustration. */ }
    }
    return result;
  }
  function item(list,name,detail,href,photo,defaultPhoto,user,ticket,kind,id){
    const li=document.createElement('li'),a=document.createElement('a'),strong=document.createElement('strong');
    const img=document.createElement('img'),copy=document.createElement('div'),button=document.createElement('button');
    li.className='member-favorite-card'+(kind==='hosts'?' is-host':'');
    a.href=href;a.className='member-favorite-link';img.alt='';img.width=64;img.height=64;img.loading='lazy';
    img.addEventListener('error',()=>{if(img.getAttribute('src')!==defaultPhoto)img.src=defaultPhoto;else img.hidden=true;});
    img.src=photo||defaultPhoto;strong.textContent=name;copy.append(strong);
    if(detail){const sub=document.createElement('span');sub.textContent=detail;copy.append(sub);}
    a.append(img,copy);
    button.type='button';button.className='member-favorite-remove';button.setAttribute('aria-label','Remove '+name+' from favorites');button.title='Remove from favorites';button.setAttribute('aria-pressed','true');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d','M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l7.78-7.78a5.5 5.5 0 0 0 0-7.78Z');path.setAttribute('fill','currentColor');svg.append(path);button.append(svg);
    button.addEventListener('click',async()=>{
      if(ticket!==revision||identity!==user.id||leaving||button.disabled)return;
      button.disabled=true;const note=$('member-'+kind+'-note');note.textContent='';
      try{
        const hosts=kind==='hosts',column=hosts?'host_user_id':'venue_id',table=hosts?'host_favorites':'venue_favorites';
        const {data,error}=await client.from(table).delete().eq('user_id',user.id).eq(column,id).select(column);
        if(ticket!==revision||identity!==user.id)return;
        if(error||!Array.isArray(data)||!data.some(r=>r[column]===id))throw Error('Removal not confirmed');
        const next=li.nextElementSibling||li.previousElementSibling;li.remove();
        note.textContent=list.childElementCount?name+' removed from favorites.':'No visible favorite '+kind+' remaining.';
        if(next)next.querySelector('button')?.focus();else $('member-tab-'+kind).focus();
      }catch{if(ticket===revision&&identity===user.id){note.textContent='Could not remove '+name+'. Please try again.';button.disabled=false;}}
    });
    li.append(a,button);list.append(li);
  }
  async function readPages(make) {
    const rows=[];
    for(let start=0;;start+=200){
      const {data,error}=await make().range(start,start+199);
      if(error||!Array.isArray(data))throw Error('Unavailable');
      rows.push(...data);if(data.length<200)return rows;
    }
  }
  async function profile(user,ticket) {
    const active=()=>ticket===revision;
    const id=user.id;
    try{
      const {data:p,error}=await client.from('member_profiles').select('user_id,stage_name,avatar_path,updated_at,karaoke_interests,profile_slug,profile_visibility,directory_visible').eq('user_id',id).maybeSingle();
      if(error)throw error;
      if(!active())return;
      if(!p||p.user_id!==id){$('member-profile-note').textContent='Your member profile is not complete yet.';$('member-interests').textContent='Not set';void showPortrait(fallback,ticket);return;}
      const name=clean(p.stage_name)||accountNavLabel({user});
      $('member-title').textContent='Welcome back, '+name+'!';$('member-name').textContent=name;
      const labels={singer:'Singer',kj:'Karaoke host',venue:'Venue staff',venue_staff:'Venue staff'};
      const interests=Array.isArray(p.karaoke_interests)?p.karaoke_interests.map(x=>labels[x]).filter(Boolean):[];
      $('member-interests').textContent=[...new Set(interests)].join(', ')||'Not set';
      const portrait=p.avatar_path===id+'/avatar.jpg'?new URL('/storage/v1/object/public/member-avatars/'+id+'/avatar.jpg',publicApi).href+'?v='+encodeURIComponent(p.updated_at||'1'):fallback;
      void showPortrait(portrait,ticket);
      if(p.karaoke_interests?.includes('kj')&&p.directory_visible===true&&['public','members'].includes(p.profile_visibility)){
        $('member-host-link').href=atkValidSlug(p.profile_slug)?atkProfileHref('hosts',p.profile_slug):'host.html?id='+encodeURIComponent(id);
        $('member-host-link').hidden=false;
      }
    }catch{if(active()){$('member-profile-note').textContent='Profile information temporarily unavailable.';$('member-interests').textContent='Unavailable';void showPortrait(fallback,ticket);}}
  }
  // Match the approved legacy badge artwork; do not infer awards from asset names.
  const badgeArtwork=new Set(['song_1','song_25','song_75','song_100','favorite_1','favorite_5','favorite_10','favorite_25','review_1','review_25','review_75','review_100','venue_1','venue_10','venue_25','venue_100','founder','founding_tester','community_supporter','verified_kj','verified_venue_owner','super_admin','admin','moderator']);
  function memberBadge(code,label){
    const badge=document.createElement('span');
    badge.className='member-badge'+(code==='founder'?' founder':'');
    if(!badgeArtwork.has(code)){badge.textContent=label;return badge;}
    const img=document.createElement('img');
    img.alt=label;img.title=label;img.width=92;img.height=92;
    badge.classList.add('has-artwork');
    img.addEventListener('error',()=>{
      badge.classList.remove('has-artwork');badge.textContent=label;
    },{once:true});
    img.src='/assets/badges/'+code+'.png?v=319';
    badge.append(img);
    return badge;
  }
  async function membership(user,ticket){
    try{
      const {data,error}=await client.from('atk_membership_numbers').select('member_number').eq('user_id',user.id).maybeSingle();
      if(ticket!==revision)return;
      if(!error&&data?.member_number!=null&&/^\d+$/.test(String(data.member_number))){
        $('member-number').textContent='Member #'+String(data.member_number).padStart(6,'0');$('member-number').hidden=false;
      }
    }catch{}
    try{
      const {data,error}=await client.from('profile_badge_awards').select('badge_code,profile_badge_types(label,category,sort_order)').eq('user_id',user.id);
      if(ticket!==revision||error||!Array.isArray(data))return;
      const seen=new Set();
      for(const row of data.sort((a,b)=>(a.profile_badge_types?.sort_order??100)-(b.profile_badge_types?.sort_order??100))){
        const type=row.profile_badge_types,code=row.badge_code;
        if(!type?.label||seen.has(code)||!(code==='founder'||['achievement','verification_display'].includes(type.category)))continue;
        seen.add(code);$('member-badges').append(memberBadge(code,type.label));if(seen.size>=4)break;
      }
      $('member-badges').hidden=!seen.size;
    }catch{}
  }
  async function favorites(user,ticket,kind){
    const hosts=kind==='hosts',column=hosts?'host_user_id':'venue_id',table=hosts?'host_favorites':'venue_favorites';
    const list=$('member-'+kind+'-list'),note=$('member-'+kind+'-note');
    try{
      const saved=await readPages(()=>client.from(table).select(column).eq('user_id',user.id).order(column,{ascending:true}));
      const ids=[...new Set(saved.map(r=>r[column]).filter(uuid))],visible=[];
      for(let i=0;i<ids.length;i+=100){
        if(ticket!==revision)return;
        const chunk=ids.slice(i,i+100);
        const {data,error}=await (hosts
          ?client.from('member_profiles').select('user_id,stage_name,profile_slug,karaoke_interests,profile_visibility,directory_visible,avatar_path,updated_at').in('user_id',chunk).eq('directory_visible',true).in('profile_visibility',['public','members']).contains('karaoke_interests',['kj'])
          :client.from('venues').select('id,name,slug,city,state,published,publication_status').in('id',chunk).eq('published',true).eq('publication_status','published'));
        if(error||!Array.isArray(data))throw Error('Unavailable');
        visible.push(...data.filter(r=>chunk.includes(hosts?r.user_id:r.id)));
      }
      if(ticket!==revision)return;
      visible.sort((a,b)=>clean(hosts?a.stage_name:a.name).localeCompare(clean(hosts?b.stage_name:b.name)));
      const photos=await favoritePhotos(visible,hosts,ticket);
      if(ticket!==revision)return;
      list.replaceChildren();
      for(const r of visible){
        if(hosts&&r.directory_visible===true&&['public','members'].includes(r.profile_visibility)&&r.karaoke_interests?.includes('kj')&&clean(r.stage_name))
          item(list,r.stage_name,'Karaoke host',atkValidSlug(r.profile_slug)?atkProfileHref('hosts',r.profile_slug):'host.html?id='+encodeURIComponent(r.user_id),photos.get(r.user_id),fallback,user,ticket,kind,r.user_id);
        if(!hosts&&r.published===true&&r.publication_status==='published'&&atkValidSlug(r.slug)&&clean(r.name))
          item(list,r.name,[r.city,r.state].filter(Boolean).join(', '),atkProfileHref('venues',r.slug),photos.get(r.id),venueFallback,user,ticket,kind,r.id);
      }
      note.textContent=list.childElementCount?'':ids.length?'None of your saved '+kind+' are currently visible.':'No favorite '+kind+' yet.';
    }catch{if(ticket===revision){list.replaceChildren();note.textContent='Could not load your favorite '+kind+'. Refresh to try again.';}}
  }
  $('member-signout').addEventListener('click',async()=>{
    if(!client)return;$('member-signout').disabled=true;
    try{const {error}=await client.auth.signOut();if(error)throw error;try{sessionStorage.removeItem('atk-signin-return-v1')}catch{}goGuest();}
    catch{$('member-signout-note').textContent='Sign-out failed. Try again.';$('member-signout').disabled=false;}
  });
  function applySession(session){
    const user=member(session);
    if(leaving)return;
    if(!user){goGuest();return;}
    if(identity===user.id)return;
    clear();identity=user.id;const ticket=++revision;
    $('member-error').hidden=true;
    $('member-title').textContent='Welcome back, '+accountNavLabel(session)+'!';
    $('member-name').textContent=accountNavLabel(session);$('member-email').textContent=user.email||'';
    $('member-loading').hidden=true;$('member-content').hidden=false;
    void Promise.all([profile(user,ticket),membership(user,ticket),favorites(user,ticket,'venues'),favorites(user,ticket,'hosts')]);
  }
  async function start(){
    try{
      client=await atkAccountClient();
      let initializing=true,latestSession,received=false;
      client.auth.onAuthStateChange((event,session)=>{
        if(initializing){latestSession=session;received=true;return;}
        // Ignore same-member refreshes; clear prior account data before deferred reads.
        latestSession=session;
        if(member(session)?.id===identity)return;
        clear();identity=undefined;
        setTimeout(()=>applySession(latestSession),0);
      });
      const {data,error:e}=await client.auth.getSession();if(e)throw e;
      initializing=false;
      applySession(received?latestSession:data.session);
    }catch{error('Your account is temporarily unavailable. Refresh or sign in again.');}
  }
  start();
})();