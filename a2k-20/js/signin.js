'use strict';
function validateStageName(raw){const name=raw.trim().replace(/\s+/g,' ');if(name.length<3||name.length>30)return 'Display name must be 3–30 characters.';if(/[<>\u0000-\u001f]/.test(name))return 'Please use a different display name.';if(/\b(admin|super\s*admin|moderator|official\s*support|addicted\s*to\s*karaoke)\b/i.test(name))return 'That name could be mistaken for an official account.';const blocked=['fuck','shit','bitch','cunt','nigger','faggot','retard'];const normalized=name.toLowerCase().replace(/[^a-z]/g,'');if(blocked.some(word=>normalized.includes(word)))return 'Please choose a name without profanity or derogatory language.';return ''}
(function(){
 const $=id=>document.getElementById(id);
 const status=msg=>{$('auth-status').textContent=msg};
 const guest=$('auth-guest'), account=$('auth-account'), form=$('auth-form'), submit=$('auth-submit');
 const password=$('auth-password'), confirm=$('auth-confirm'), name=$('auth-name');
 let client, mode='login', busy=false, signedIn=false, rawNonce=null, googleReady=false, googleUsed=false, leaving=false;
 function setBusy(value){busy=value;submit.disabled=value;$('auth-switch').disabled=value;$('auth-forgot').disabled=value;$('auth-signout').disabled=value;}
 function renderMode(next){
   mode=next;const register=next==='register', reset=next==='reset';
   $('auth-title').textContent=register?'Join the Stage!':reset?'Reset Password':'Welcome Back!';
   $('auth-intro').textContent=register?'Create your karaoke community account.':reset?'Enter your email to receive a password-reset link.':'Sign in to your karaoke community.';
   $('auth-name-field').hidden=!register;name.required=register;
   $('auth-password-field').hidden=reset;password.required=!reset;
   password.autocomplete=register?'new-password':'current-password';
   $('auth-confirm-field').hidden=!register;confirm.required=register;
   $('auth-google').hidden=reset;$('auth-forgot').hidden=next!=='login';
   submit.textContent=register?'Create Account':reset?'Send Reset Link':'Sign In';
   $('auth-switch-prompt').textContent=next==='login'?'New here?':'Already a member?';
   $('auth-switch').textContent=next==='login'?'Create an account':'Back to Sign In';
   password.value='';confirm.value='';password.type='password';$('auth-show').textContent='Show';$('auth-show').setAttribute('aria-label','Show password');$('auth-show').setAttribute('aria-pressed','false');status('');
 }
 let cardRevision=0;
 let cardAvatarResolver;
 const defaultAvatar='/assets/a2k-avatar-microphone-theatrical.png';
 function providerLabel(session,method){
   if(method==='google')return 'Signed in with Google';
   if(method==='password')return 'Signed in with Email';
   try{
     const raw=session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
     const claims=JSON.parse(atob(raw));
     const methods=(claims.amr||[]).filter(m=>m&&typeof m.method==='string').sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));
     const last=methods.find(m=>['password','oauth','otp','magiclink','google','id_token'].includes(m.method))?.method;
     if(last==='password')return 'Signed in with Email';
     const providers=session.user.app_metadata?.providers;
     if(last==='google'||(['oauth','id_token'].includes(last)&&Array.isArray(providers)&&providers.length===1&&providers[0]==='google'))return 'Signed in with Google';
   }catch{}
   return 'Signed in';
 }
 function clearCard(){
   $('auth-account-name').textContent='';$('auth-account-email').textContent='';
   $('account-number').hidden=true;$('account-number').textContent='';
   $('account-badges').replaceChildren();$('account-badges').hidden=true;
   $('account-provider').textContent='';$('account-google-icon').hidden=true;
   cardAvatarResolver?.invalidate();
   $('account-avatar').src=defaultAvatar;
 }
 async function loadCard(user,revision){
   const id=user.id, active=()=>signedIn&&revision===cardRevision;
   try{
     const {data,error}=await client.from('member_profiles').select('stage_name,avatar_path,updated_at').eq('user_id',id).maybeSingle();
     if(active()&&!error&&data){
       if(typeof data.stage_name==='string'&&data.stage_name.trim())$('auth-account-name').textContent=data.stage_name;
       const url = await cardAvatarResolver?.resolve({
         memberId: id,
         avatarPath: data.avatar_path,
       });
       if (active() && url) $('account-avatar').src = url;
     }
   }catch{}
   try{
     const {data,error}=await client.from('atk_membership_numbers').select('member_number').eq('user_id',id).maybeSingle();
     if(active()&&!error&&data?.member_number!=null){
       const number=String(data.member_number);
       if(/^\d+$/.test(number)){$('account-number').textContent='Member #'+number.padStart(6,'0');$('account-number').hidden=false;}
     }
   }catch{}
   try{
     const {data,error}=await client.from('profile_badge_awards').select('badge_code,profile_badge_types(label,category,sort_order)').eq('user_id',id);
     if(active()&&!error&&Array.isArray(data)){
       const seen=new Set(), badges=$('account-badges');
       for(const item of data.sort((a,b)=>(a.profile_badge_types?.sort_order??100)-(b.profile_badge_types?.sort_order??100))){
         const code=item.badge_code, type=item.profile_badge_types;
         if(seen.has(code)||!type?.label||!(code==='founder'||type.category==='achievement'||type.category==='verification_display'))continue;
         seen.add(code);const badge=document.createElement('span');badge.textContent=type.label;
         if(code==='founder')badge.className='founder';badges.append(badge);
         if(seen.size>=4)break;
       }
       badges.hidden=!badges.childElementCount;
     }
   }catch{}
 }
 $('account-avatar').addEventListener('error',()=>{const img=$('account-avatar');if(img.getAttribute('src')!==defaultAvatar)img.src=defaultAvatar;});
 function paint(session,method){
   const user=session?.user, revision=++cardRevision;
   signedIn=Boolean(user&&!user.is_anonymous);guest.hidden=signedIn;account.hidden=!signedIn;
   account.closest('.auth-card').classList.toggle('is-account',signedIn);
   $('account-card-brand').hidden=!signedIn;$('auth-intro').hidden=signedIn;
   clearCard();
   if(signedIn){
     $('auth-title').textContent='My Account';
     $('auth-account-name').textContent=accountNavLabel(session);$('auth-account-email').textContent=user.email||'';
     const label=providerLabel(session,method);$('account-provider').textContent=label;$('account-google-icon').hidden=label!=='Signed in with Google';
     void loadCard(user,revision);
   }else renderMode('login');
 }
 function complete(session,method){
   if(!session?.user?.id||session.user.is_anonymous)throw Error('Sign-in did not return a member session.');
   if(leaving)return;password.value='';confirm.value='';
   let target=null;try{target=atkTakeReturn(sessionStorage,Date.now())}catch{}
   if(target){leaving=true;location.replace(target);return;}
   leaving=true;location.replace('member.html');
 }
 $('auth-switch').addEventListener('click',()=>renderMode(mode==='login'?'register':'login'));
 $('auth-forgot').addEventListener('click',()=>renderMode('reset'));
 $('auth-show').addEventListener('click',()=>{const show=password.type==='password';password.type=show?'text':'password';$('auth-show').textContent=show?'Hide':'Show';$('auth-show').setAttribute('aria-label',show?'Hide password':'Show password');$('auth-show').setAttribute('aria-pressed',String(show));});
 form.addEventListener('submit',async event=>{
   event.preventDefault();if(busy||!client)return;
   const email=$('auth-email').value.trim(), pass=password.value, chosenMode=mode;
   if(chosenMode==='register'){
     const error=validateStageName(name.value);if(error)return status(error);
     if(pass!==confirm.value)return status('Passwords do not match.');
   }
   setBusy(true);status('Working…');
   try{
     // Preserve the already configured production email callback; no provider config changes.
     const callback=location.origin+'/';
     if(chosenMode==='reset'){
       const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:callback});
       if(error)throw error;status('If an account exists, a password-reset link will be sent.');return;
     }
     const result=chosenMode==='register'?await client.auth.signUp({email,password:pass,options:{data:{display_name:name.value.trim()},emailRedirectTo:callback}}):await client.auth.signInWithPassword({email,password:pass});
     if(result.error)throw result.error;
     if(chosenMode==='register'&&!result.data.session){password.value='';confirm.value='';status('Check your email for the confirmation link, then sign in.');return;}
     complete(result.data.session,'password');
   }catch(e){status(e?.message||'Unable to complete the request. Please try again.');}
   finally{setBusy(false)}
 });
 $('auth-signout').addEventListener('click',async()=>{
   if(busy||!client)return;setBusy(true);
   try{const {error}=await client.auth.signOut();if(error)throw error;try{sessionStorage.removeItem('atk-signin-return-v1')}catch{}paint(null);status('Signed out.');}
   catch(e){status(e?.message||'Sign-out failed. Try again.');}finally{setBusy(false)}
 });
 async function startGoogle(){
   if(!crypto?.subtle)throw Error('Secure Google sign-in unavailable.');
   rawNonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawNonce)))].map(b=>b.toString(16).padStart(2,'0')).join('');
   const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
   await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.head.append(script)});
   google.accounts.id.initialize({client_id:'75179673314-lknpg32ss1aakbrqoovohlvfvtld6ift.apps.googleusercontent.com',nonce:hash,ux_mode:'popup',use_fedcm_for_button:true,auto_select:false,callback:async response=>{
     if(busy||googleUsed||!rawNonce||!response?.credential)return;
     googleUsed=true;setBusy(true);status('Finishing secure Google sign-in…');
     try{const {data,error}=await client.auth.signInWithIdToken({provider:'google',token:response.credential,nonce:rawNonce});if(error)throw error;complete(data.session,'google');}
     catch(e){status('Google sign-in could not complete. Refresh to retry or use email.');$('google-button').replaceChildren();}
     finally{rawNonce=null;setBusy(false)}
   }});
   const width=Math.min(400,Math.floor($('google-button').getBoundingClientRect().width));
   if(width<200)throw Error('Google button cannot fit.');
   google.accounts.id.renderButton($('google-button'),{type:'standard',theme:'outline',size:'large',shape:'rectangular',text:'continue_with',logo_alignment:'left',width});
   $('google-message').hidden=true;googleReady=true;
 }
 (async()=>{
   try{
     client=await atkAccountClient();
     cardAvatarResolver = A2KAvatar.createAvatarResolver({
       client,
       storageOrigin: new URL(publicApi).origin,
     });
     const {data,error}=await client.auth.getSession();if(error)throw error;
     if(data.session?.user&&!data.session.user.is_anonymous){
       // Existing session may have become available while the guest navigated.
       complete(data.session);
     }else{paint(null);startGoogle().catch(()=>{$('google-message').textContent='Google sign-in unavailable. You can still use email.';});}
     client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'&&!busy)paint(null);});
   }catch{status('Sign-in is unavailable. Refresh to try again.');}
 })();
})();
