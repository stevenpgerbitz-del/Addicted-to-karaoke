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
  function item(list,name,detail,href) {
    const li=document.createElement('li'),a=document.createElement('a'),strong=document.createElement('strong');
    a.href=href;strong.textContent=name;a.append(strong);
    if(detail){const p=document.createElement('span');p.textContent=detail;a.append(p);}
    li.append(a);list.append(li);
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
          ?client.from('member_profiles').select('user_id,stage_name,profile_slug,karaoke_interests,profile_visibility,directory_visible').in('user_id',chunk).eq('directory_visible',true).in('profile_visibility',['public','members']).contains('karaoke_interests',['kj'])
          :client.from('venues').select('id,name,slug,city,state,published,publication_status').in('id',chunk).eq('published',true).eq('publication_status','published'));
        if(error||!Array.isArray(data))throw Error('Unavailable');
        visible.push(...data.filter(r=>chunk.includes(hosts?r.user_id:r.id)));
      }
      if(ticket!==revision)return;
      visible.sort((a,b)=>clean(hosts?a.stage_name:a.name).localeCompare(clean(hosts?b.stage_name:b.name)));
      list.replaceChildren();
      for(const r of visible){
        if(hosts&&r.directory_visible===true&&['public','members'].includes(r.profile_visibility)&&r.karaoke_interests?.includes('kj')&&clean(r.stage_name))
          item(list,r.stage_name,'',atkValidSlug(r.profile_slug)?atkProfileHref('hosts',r.profile_slug):'host.html?id='+encodeURIComponent(r.user_id));
        if(!hosts&&r.published===true&&r.publication_status==='published'&&atkValidSlug(r.slug)&&clean(r.name))
          item(list,r.name,[r.city,r.state].filter(Boolean).join(', '),atkProfileHref('venues',r.slug));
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