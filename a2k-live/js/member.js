'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const fallback='/assets/a2k-avatar-microphone-theatrical.png';
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const clean=v=>typeof v==='string'?v.trim():'';
  let client,identity,revision=0,leaving=false;
  let avatarResolver;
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
  // Settings is navigation, deliberately independent of the Cards/List collection preference.
  const settingsCards=[...document.querySelectorAll('[data-settings-section]')];
  let settingsSection='';
  function showSettingsSection(section='',focus=false){
    if(!['','display','privacy'].includes(section))return;
    const previous=settingsSection;settingsSection=section;
    $('member-settings-menu').hidden=section!=='';
    $('member-settings-back').hidden=section==='';
    for(const card of settingsCards){
      const selected=card.dataset.settingsSection===section;
      card.setAttribute('aria-expanded',String(selected));
      $(card.getAttribute('aria-controls')).hidden=!selected;
    }
    if(focus){
      if(section)$(section==='display'?'member-settings-display-title':'member-privacy-title').focus();
      else (settingsCards.find(card=>card.dataset.settingsSection===previous)||settingsCards[0])?.focus();
    }
  }
  for(const card of settingsCards)card.addEventListener('click',()=>showSettingsSection(card.dataset.settingsSection,true));
  $('member-settings-back').addEventListener('click',()=>showSettingsSection('',true));
  // Shared display preference for both favorites tabs.
  function initFavoriteViews(){
    const buttons=[...document.querySelectorAll('[data-favorite-view],[data-settings-view]')];
    const lists=['member-venues-list','member-hosts-list'].map($);
    const read=b=>b.dataset.favoriteView||b.dataset.settingsView;
    function select(view){
      for(const list of lists)list.classList.toggle('is-list',view==='list');
      for(const button of buttons)button.setAttribute('aria-pressed',String(read(button)===view));
      $('member-settings-layout-summary').textContent=view==='list'?'List':'Cards';
    }
    atkLayout.bind(buttons,read,select,$('member-layout-status'));
    atkLayout.subscribe((view,state)=>{
      for(const id of ['member-venues-layout-status','member-hosts-layout-status'])$(id).textContent=state.message;
    });
  }
  initFavoriteViews();
  // Reserve layout, but do not display the fallback before profile lookup.
  let portraitRequest=0;
  function resetPortrait(){
    portraitRequest++;
    const img=$('member-avatar');img.hidden=true;img.removeAttribute('src');
  }
  async function showPortrait(url,ticket,request=++portraitRequest){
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
  // Reserve the request before signing so an older image cannot replace a newer save.
  async function showMemberPortrait(memberId, avatarPath, ticket) {
    if (ticket !== revision || leaving) {
      return;
    }

    const request = ++portraitRequest;
    const url = await avatarResolver.resolve({ memberId, avatarPath });

    if (url === null || ticket !== revision ||
        request !== portraitRequest || leaving) {
      return;
    }

    await showPortrait(url, ticket, request);
  }

  // Primary photo editor: use the existing owner-scoped avatar object and profile row.
  const photoPresets={mic:fallback,male:'/assets/a2k-avatar-male-theatrical.png',female:'/assets/a2k-avatar-female-theatrical.png'};
  let photoOwner=null,photoSource=null,photoChoice=null,photoRequest=0,photoBusy=false;
  const photoButtons=[...document.querySelectorAll('[data-photo-preset]')];
  const cropIds=['member-photo-zoom','member-photo-x','member-photo-y'];
  function photoControls(){
    const available=!!photoOwner&&photoOwner===identity&&!leaving;
    $('member-photo-open').hidden=!available;
    $('member-photo-open').disabled=photoBusy;
    $('member-photo-save').disabled=!available||photoBusy||!photoSource||!photoChoice;
    $('member-photo-cancel').disabled=photoBusy;
    $('member-photo-file').disabled=photoBusy;
    for(const el of [...photoButtons,...cropIds.map($)])el.disabled=photoBusy;
  }
  function disposePhoto(){if(photoSource&&typeof photoSource.close==='function')photoSource.close();photoSource=null;photoChoice=null;}
  function resetPhotoEditor(){
    photoRequest++;photoBusy=false;photoOwner=null;disposePhoto();
    $('member-photo-editor').hidden=true;$('member-photo-open').setAttribute('aria-expanded','false');
    $('member-photo-preview').hidden=true;$('member-photo-crop').hidden=true;
    $('member-photo-file').value='';$('member-photo-status').textContent='';
    $('member-photo-canvas').getContext('2d')?.clearRect(0,0,400,400);
    for(const button of photoButtons)button.setAttribute('aria-pressed','false');
    photoControls();
  }
  function cropRect(width,height,zoom,x,y){
    const side=Math.min(width,height)/Math.max(1,Math.min(3,zoom));
    return [(width-side)*Math.max(0,Math.min(1,x)),(height-side)*Math.max(0,Math.min(1,y)),side,side];
  }
  function drawPhoto(){
    if(!photoSource)return;
    const width=photoSource.naturalWidth||photoSource.width,height=photoSource.naturalHeight||photoSource.height;
    const [sx,sy,sw,sh]=cropRect(width,height,Number($('member-photo-zoom').value),Number($('member-photo-x').value)/100,Number($('member-photo-y').value)/100);
    const ctx=$('member-photo-canvas').getContext('2d');
    if(!ctx)throw Error('Canvas unavailable');
    ctx.fillStyle='#fff8e6';ctx.fillRect(0,0,400,400);
    ctx.drawImage(photoSource,sx,sy,sw,sh,0,0,400,400);
  }
  async function selectPhoto(choice,file){
    if(!photoOwner||photoOwner!==identity||photoBusy||leaving)return;
    const ticket=revision,request=++photoRequest;
    const active=()=>ticket===revision&&request===photoRequest&&photoOwner===identity&&!leaving;
    disposePhoto();$('member-photo-preview').hidden=true;$('member-photo-crop').hidden=true;
    for(const button of photoButtons)button.setAttribute('aria-pressed','false');
    $('member-photo-status').textContent='Preparing preview…';photoControls();
    let source;
    try{
      if(choice==='upload'){
        if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw Error('Choose a JPEG, PNG or WebP up to 15 MB.');
        source=await createImageBitmap(file);
      }else{
        if(!Object.prototype.hasOwnProperty.call(photoPresets,choice))throw Error('Invalid choice');
        source=new Image();source.src=photoPresets[choice];await source.decode();
      }
      if(!active()){source.close?.();return;}
      const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
      if(!w||!h||w*h>40000000)throw Error('Choose an image smaller than 40 megapixels.');
      photoSource=source;photoChoice=choice;
      $('member-photo-zoom').value='1';$('member-photo-x').value='50';$('member-photo-y').value='50';
      drawPhoto();$('member-photo-preview').hidden=false;$('member-photo-crop').hidden=choice!=='upload';
      for(const button of photoButtons)button.setAttribute('aria-pressed',String(button.dataset.photoPreset===choice));
      $('member-photo-status').textContent='Preview ready. Save to apply.';
    }catch(e){if(active()){if(source!==photoSource)source?.close?.();disposePhoto();$('member-photo-status').textContent=e.message||'Unable to open this picture.';}}
    finally{if(active())photoControls();}
  }
  function closePhotoEditor(){
    photoRequest++;disposePhoto();$('member-photo-file').value='';
    $('member-photo-editor').hidden=true;$('member-photo-open').setAttribute('aria-expanded','false');
    $('member-photo-preview').hidden=true;$('member-photo-crop').hidden=true;
    $('member-photo-canvas').getContext('2d')?.clearRect(0,0,400,400);
    for(const b of photoButtons)b.setAttribute('aria-pressed','false');
    photoControls();
  }
  $('member-photo-open').addEventListener('click',()=>{
    if(photoOwner!==identity||!photoOwner||photoBusy)return;
    const alreadyVisible=!$('member-profile').hidden&&!$('member-photo-editor').hidden;
    activateTab(0);
    if(alreadyVisible){closePhotoEditor();$('member-photo-status').textContent='';return;}
    $('member-photo-editor').hidden=false;$('member-photo-open').setAttribute('aria-expanded','true');$('member-photo-status').textContent='';
    photoButtons[0]?.focus();
  });
  $('member-photo-cancel').addEventListener('click',()=>{if(photoBusy)return;closePhotoEditor();$('member-photo-status').textContent='';$('member-photo-open').focus();});
  for(const button of photoButtons)button.addEventListener('click',()=>{$('member-photo-file').value='';void selectPhoto(button.dataset.photoPreset);});
  $('member-photo-file').addEventListener('change',()=>{const file=$('member-photo-file').files?.[0];if(file)void selectPhoto('upload',file);});
  for(const id of cropIds)$(id).addEventListener('input',drawPhoto);
  $('member-photo-save').addEventListener('click',async()=>{
    if(photoBusy||!photoChoice||!photoSource||!photoOwner||photoOwner!==identity||leaving)return;
    const id=photoOwner,ticket=revision,choice=photoChoice;
    const active=()=>ticket===revision&&identity===id&&!leaving;
    let uploaded=false;photoBusy=true;photoControls();$('member-photo-status').textContent='Saving picture…';
    try{
      let path=null;
      if(choice!=='mic'){
        drawPhoto();
        const blob=await new Promise((resolve,reject)=>$('member-photo-canvas').toBlob(b=>b?resolve(b):reject(Error('Unable to prepare picture')),'image/jpeg',0.86));
        if(!active())return;
        if(blob.size>2097152)throw Error('Prepared picture is too large.');
        path=id+'/avatar.jpg';
        const result=await client.storage.from('member-avatars').upload(path,blob,{contentType:'image/jpeg',upsert:true,cacheControl:'60'});
        if(result.error)throw result.error;uploaded=true;
      }
      if(!active())return;
      const {data,error}=await client.from('member_profiles').update({avatar_path:path,updated_at:new Date().toISOString()}).eq('user_id',id).select('user_id,avatar_path,updated_at').single();
      if(!active())return;
      if(error||data?.user_id!==id||data.avatar_path!==path)throw Error('Profile update not confirmed');
      closePhotoEditor();$('member-photo-status').textContent='Profile picture updated.';
      void showMemberPortrait(id, data.avatar_path, ticket);
    }catch{if(active())$('member-photo-status').textContent=uploaded?'Photo uploaded, but the profile update could not be confirmed. Retry Save Picture.':'Could not save your picture. Please try again.';}
    finally{if(active()){photoBusy=false;photoControls();}}
  });
  // Only edit personal fields; preserve interests, public visibility, slug and roles.
  let infoProfile=null,infoBusy=false;
  const bioEditor=atkTextEditor.attach({input:$('member-edit-bio'),toolbar:$('member-bio-toolbar'),preview:$('member-bio-preview'),count:$('member-bio-count'),limit:500});
  function infoControls(){
    $('member-info-open').hidden=!infoProfile||infoProfile.user_id!==identity;
    for(const id of ['member-info-open','member-edit-name','member-edit-bio','member-info-save','member-info-cancel'])$(id).disabled=infoBusy;
    bioEditor.setDisabled(infoBusy);
  }
  function closeInfoEditor(){
    $('member-info-editor').hidden=true;$('member-info-display').hidden=false;
    $('member-info-open').setAttribute('aria-expanded','false');
    $('member-edit-name').value='';$('member-edit-bio').value='';bioEditor.refresh();
  }
  function resetInfoEditor(){infoProfile=null;infoBusy=false;closeInfoEditor();$('member-info-status').textContent='';infoControls();}
  function paintInfo(p){
    infoProfile=p;
    $('member-name').textContent=p.stage_name;
    $('member-title').textContent='Welcome back, '+p.stage_name+'!';
    atkTextEditor.render($('member-bio'),p.bio,'Not set');
    const date=new Date(p.created_at);
    $('member-since').textContent=p.created_at&&Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(date):'Not available';
    infoControls();
  }
  function validPersonal(name,bio){return [...name].length>=3&&[...name].length<=30&&[...bio].length<=500;}
  $('member-info-open').addEventListener('click',()=>{
    if(!infoProfile||infoProfile.user_id!==identity||infoBusy||leaving)return;
    if(!$('member-info-editor').hidden){closeInfoEditor();$('member-info-status').textContent='';return;}
    $('member-edit-name').value=infoProfile.stage_name||'';$('member-edit-bio').value=infoProfile.bio||'';bioEditor.refresh();
    $('member-info-editor').hidden=false;$('member-info-display').hidden=true;
    $('member-info-open').setAttribute('aria-expanded','true');$('member-info-status').textContent='';$('member-edit-name').focus();
  });
  $('member-info-cancel').addEventListener('click',()=>{
    if(infoBusy)return;closeInfoEditor();$('member-info-status').textContent='';$('member-info-open').focus();
  });
  $('member-info-editor').addEventListener('submit',async event=>{
    event.preventDefault();
    if(infoBusy||!infoProfile||infoProfile.user_id!==identity||leaving)return;
    const name=clean($('member-edit-name').value),bio=clean($('member-edit-bio').value);
    if(!validPersonal(name,bio)){$('member-info-status').textContent='Display name must be 3–30 characters and biography no more than 500.';return;}
    const id=identity,ticket=revision,active=()=>id===identity&&ticket===revision&&!leaving;
    infoBusy=true;infoControls();$('member-info-status').textContent='Saving changes…';
    try{
      const {data,error}=await client.from('member_profiles').update({stage_name:name,bio,updated_at:new Date().toISOString()}).eq('user_id',id).select('user_id,stage_name,bio,created_at,profile_slug').single();
      if(!active())return;
      if(error||data?.user_id!==id||data.stage_name!==name||data.bio!==bio)throw Error('Save not confirmed');
      paintInfo(data);
      if(!$('member-host-link').hidden)$('member-host-link').href=atkValidSlug(data.profile_slug)?atkProfileHref('hosts',data.profile_slug):'host.html?id='+encodeURIComponent(id);
      closeInfoEditor();$('member-info-status').textContent='Profile updated.';$('member-info-open').focus();
    }catch{if(active())$('member-info-status').textContent='Could not save your profile. Please try again.';}
    finally{if(active()){infoBusy=false;infoControls();}}
  });
  // Privacy settings use the existing protected profile row, not user metadata.
  let privacyProfile=null,privacyBusy=false;
  const audiences=['public','members','private'];
  const privacyRadios=[...document.querySelectorAll('input[name="member-audience"]')];
  const validAudience=v=>audiences.includes(v);
  function privacyValues(){
    const audience=privacyRadios.find(r=>r.checked)?.value;
    return {profile_visibility:audience,directory_visible:audience!=='private'&&$('member-directory-visible').checked};
  }
  function privacyControls(){
    const available=!!privacyProfile&&privacyProfile.user_id===identity;
    const next=privacyValues();
    const dirty=available&&validAudience(next.profile_visibility)&&(next.profile_visibility!==privacyProfile.profile_visibility||next.directory_visible!==privacyProfile.directory_visible);
    $('member-settings-privacy-summary').textContent=!available?'Profile visibility':privacyBusy?'Saving…':dirty?'Unsaved changes':({public:'Everyone',members:'Members only',private:'Private'}[privacyProfile.profile_visibility]||'Profile visibility');
    $('member-privacy-form').hidden=!available;
    $('member-privacy-unavailable').hidden=available;
    $('member-privacy-fields').disabled=privacyBusy;
    $('member-directory-visible').disabled=privacyBusy||next.profile_visibility==='private';
    $('member-privacy-save').disabled=!dirty||privacyBusy;
    $('member-privacy-cancel').disabled=!dirty||privacyBusy;
  }
  function paintPrivacy(p){
    privacyProfile=p;
    const audience=validAudience(p.profile_visibility)?p.profile_visibility:'private';
    for(const radio of privacyRadios)radio.checked=radio.value===audience;
    $('member-directory-visible').checked=audience!=='private'&&p.directory_visible===true;
    privacyControls();
  }
  function resetPrivacy(){
    privacyProfile=null;privacyBusy=false;
    for(const radio of privacyRadios)radio.checked=false;
    $('member-directory-visible').checked=false;
    $('member-privacy-status').textContent='';
    $('member-privacy-unavailable').textContent='Loading privacy settings…';
    privacyControls();
  }
  function paintOwnHostLink(p){
    const link=$('member-host-link');
    link.hidden=!(p.karaoke_interests?.includes('kj')&&p.directory_visible===true&&['public','members'].includes(p.profile_visibility));
    if(!link.hidden)link.href=atkValidSlug(p.profile_slug)?atkProfileHref('hosts',p.profile_slug):'host.html?id='+encodeURIComponent(p.user_id);
  }
  $('member-privacy-fields').addEventListener('change',()=>{
    if(privacyValues().profile_visibility==='private')$('member-directory-visible').checked=false;
    $('member-privacy-status').textContent='';privacyControls();
  });
  $('member-privacy-cancel').addEventListener('click',()=>{
    if(privacyBusy||!privacyProfile)return;paintPrivacy(privacyProfile);$('member-privacy-status').textContent='';
  });
  $('member-privacy-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(privacyBusy||!privacyProfile||privacyProfile.user_id!==identity||leaving)return;
    const next=privacyValues();
    if(!validAudience(next.profile_visibility))return;
    const id=identity,ticket=revision,active=()=>id===identity&&ticket===revision&&!leaving;
    privacyBusy=true;privacyControls();$('member-privacy-status').textContent='Saving privacy settings…';
    try{
      const {data,error}=await client.from('member_profiles').update({...next,updated_at:new Date().toISOString()}).eq('user_id',id).select('user_id,profile_visibility,directory_visible,karaoke_interests,profile_slug').single();
      if(!active())return;
      if(error||data?.user_id!==id||data.profile_visibility!==next.profile_visibility||data.directory_visible!==next.directory_visible)throw Error('Save not confirmed');
      paintPrivacy(data);paintOwnHostLink(data);$('member-privacy-status').textContent='Privacy settings saved.';
    }catch{if(active())$('member-privacy-status').textContent='Could not confirm the privacy update. Please try again.';}
    finally{if(active()){privacyBusy=false;privacyControls();}}
  });
  function clear() {
    revision++;
    avatarResolver?.invalidate();
    $('member-content').hidden=true; activateTab(0);
    for(const id of ['member-name','member-email','member-number','member-interests','member-title','member-profile-note','member-signout-note'])$(id).textContent='';
    $('member-number').hidden=true;$('member-badges').replaceChildren();$('member-badges').hidden=true;
    resetPortrait();resetPhotoEditor();resetInfoEditor();resetPrivacy();showSettingsSection();$('member-since').textContent='Not available';$('member-bio').textContent='Not set';$('member-host-link').hidden=true;
    $('member-venues-list').replaceChildren();$('member-hosts-list').replaceChildren();
    $('member-venues-note').textContent='Loading…';$('member-hosts-note').textContent='Loading…';
  }
  function goGuest(){if(leaving)return;leaving=true;clear();location.replace('signin.html');}
  function error(msg){clear();$('member-loading').hidden=true;$('member-error-message').textContent=msg;$('member-error').hidden=false;}
  const venueFallback='/a2k-live/assets/venue-placeholder.webp';
  async function favoriteHostPhoto(row, preference, ticket) {
    if (ticket !== revision || leaving || !uuid(row.user_id) ||
        row.directory_visible !== true ||
        !['public', 'members'].includes(row.profile_visibility) ||
        !row.karaoke_interests?.includes('kj') ||
        preference?.user_id !== row.user_id || preference.show_photo !== true ||
        row.avatar_path !== row.user_id + '/avatar.jpg') {
      return fallback;
    }

    const url = await avatarResolver.resolve({
      memberId: row.user_id,
      avatarPath: row.avatar_path,
    });

    return ticket === revision && !leaving ? url : null;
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
          for (let j = 0; j < chunk.length; j += 8) {
            if (ticket !== revision || leaving) return result;

            await Promise.all(chunk.slice(j, j + 8).map(async r => {
              const url = await favoriteHostPhoto(r, map.get(r.user_id), ticket);

              if (ticket === revision && !leaving && url !== null) {
                result.set(r.user_id, url);
              }
            }));
          }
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
    a.href=href;a.className='member-favorite-link';img.alt='';img.width=64;img.height=64;img.loading = kind === 'hosts' ? 'eager' : 'lazy';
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
      const {data:p,error}=await client.from('member_profiles').select('user_id,stage_name,bio,created_at,avatar_path,updated_at,karaoke_interests,profile_slug,profile_visibility,directory_visible').eq('user_id',id).maybeSingle();
      if(error)throw error;
      if(!active())return;
      if(!p||p.user_id!==id){$('member-privacy-unavailable').textContent='Complete your member profile to edit privacy settings.';$('member-profile-note').textContent='Your member profile is not complete yet.';$('member-interests').textContent='Not set';void showPortrait(fallback,ticket);return;}
      photoOwner=id;photoControls();paintPrivacy(p);
      const name=clean(p.stage_name)||accountNavLabel({user});
      paintInfo({...p,stage_name:name});
      const labels={singer:'Singer',kj:'Karaoke host',venue:'Venue staff',venue_staff:'Venue staff',venue_owner:'Venue staff'};
      const interests=Array.isArray(p.karaoke_interests)?p.karaoke_interests.map(x=>labels[x]).filter(Boolean):[];
      $('member-interests').textContent=[...new Set(interests)].join(', ')||'Not set';
      void showMemberPortrait(id, p.avatar_path, ticket);
      paintOwnHostLink(p);
    }catch{if(active()){$('member-privacy-unavailable').textContent='Privacy settings temporarily unavailable.';$('member-profile-note').textContent='Profile information temporarily unavailable.';$('member-interests').textContent='Unavailable';void showPortrait(fallback,ticket);}}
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
      avatarResolver = A2KAvatar.createAvatarResolver({
        client,
        storageOrigin: new URL(publicApi).origin,
      });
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
