'use strict';
// Public site key; private secret never appears in browser code.
const reviewTurnstileSiteKey='0x4AAAAAAGn-0cis78OFW3f2';
let reviewVerificationBusy=false,reviewWidgetId=null,reviewScriptPromise=null;
function loadReviewTurnstile(){
 if(window.turnstile)return Promise.resolve();
 if(reviewScriptPromise)return reviewScriptPromise;
 reviewScriptPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async=true;script.onload=()=>window.turnstile?resolve():reject(Error('Verification unavailable'));
  script.onerror=()=>{script.remove();reject(Error('Could not load verification'))};
  document.head.append(script);
 }).catch(error=>{reviewScriptPromise=null;throw error});
 return reviewScriptPromise;
}
function cancelReviewVerification(){
 if(reviewWidgetId!==null&&window.turnstile){try{window.turnstile.remove(reviewWidgetId)}catch{}}
 reviewWidgetId=null;
}
// Browser ID is a resettable random identifier, not authentication. Never transmit IP or GPS.
const guestIdKey='atk-review-guest-id-v1',guestAttemptKey='atk-review-guest-attempt-v1';
const guestUuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
let guestBrowserId=null,guestAttempt=null;
function getGuestId(){
 if(guestUuid(guestBrowserId))return guestBrowserId;
 try{guestBrowserId=localStorage.getItem(guestIdKey)}catch{}
 if(!guestUuid(guestBrowserId)){guestBrowserId=crypto.randomUUID();try{localStorage.setItem(guestIdKey,guestBrowserId)}catch{}}
 return guestBrowserId;
}
function guestRequestId(review,browserId){
 const payload=JSON.stringify(review);
 try{if(!guestAttempt)guestAttempt=JSON.parse(sessionStorage.getItem(guestAttemptKey)||'null')}catch{}
 if(guestAttempt&&guestAttempt.browserId===browserId&&guestAttempt.payload===payload&&guestUuid(guestAttempt.id))return guestAttempt.id;
 guestAttempt={id:crypto.randomUUID(),payload,browserId};try{sessionStorage.setItem(guestAttemptKey,JSON.stringify(guestAttempt))}catch{}
 return guestAttempt.id;
}
function getMemberSession(){
 // Local session is only a hint; the Auth server verifies the access token and supplies the identity.
 try{const s=JSON.parse(localStorage.getItem('sb-jgddvfkufkhcputdsbez-auth-token')||'null');return s&&typeof s.access_token==='string'&&s.access_token&&s.user?.is_anonymous!==true&&guestUuid(s.user?.id)?s:null}catch{return null}
}
function updateReviewIdentity(){
 const member=!pilotCode&&getMemberSession();
 const btn=document.querySelector('[data-preview-action="Anonymous submission"]');
 btn.textContent=member?'Submit my review':'Submit anonymously';
 document.getElementById('review-identity-note').textContent=member?'Signed in · Your review will be linked to your member account. Verified membership is required.':'No account required. Anonymous reviews cannot be edited or claimed later.';
 document.getElementById('review-signin-note').hidden=!!member||!!pilotCode;
}
async function verifyReviewPreview(request, native = null){
 if(reviewVerificationBusy)return;
 const status=native?.status||document.getElementById('submit-status'),box=native?.box||document.getElementById('review-turnstile');
 const isPilot=native?false:!!pilotCode,member=isPilot?null:getMemberSession();
 const refreshIdentity = native ? native.onIdentity : updateReviewIdentity;
 refreshIdentity();
 let browserId,requestId;
 try{browserId=isPilot||member?null:getGuestId();requestId=isPilot?pilotRequestId(request):guestRequestId(request,member?'member:'+member.user.id:browserId)}catch{status.textContent='Could not prepare your submission. Please try again.';return}
 reviewVerificationBusy=true;const controls=native?native.controls:[...document.querySelectorAll('#step-4 button,#reset')];controls.forEach(b=>b.disabled=true);
 let finished=false,sending=false;
 const done=message=>{if(finished)return;finished=true;reviewVerificationBusy=false;controls.forEach(b=>b.disabled=false);status.textContent=message;cancelReviewVerification();native?.setCancel(null)};
 native?.setCancel(() => { if (!sending) done('Verification canceled. Nothing was submitted.'); });
 status.textContent='Checking that you are human…';
 try{
  await loadReviewTurnstile();
  if(finished)return;
  cancelReviewVerification();
  if(native?!native.isActive():document.getElementById('step-4').hidden){done('Verification canceled. Nothing was submitted.');return}
  reviewWidgetId=window.turnstile.render(box,{sitekey:reviewTurnstileSiteKey,action:'review_submit',theme:'light',size:'flexible',callback:async token=>{
   if(finished||sending)return;sending=true;native?.setCancel(null);status.textContent='Saving your review…';
   try{
    const current=isPilot?null:getMemberSession();
    if((member?.user.id||null)!==(current?.user.id||null)){done('Your sign-in changed. Check the submission option and try again.');refreshIdentity();return}
    const endpoint=isPilot?'atk-review-pilot':member?'atk-review-member':'atk-review-guest';
    const headers={'Content-Type':'application/json'};
    if(member)headers.Authorization='Bearer '+current.access_token;
    const payload=isPilot?{token,pilot_code:pilotCode,request_id:requestId,review:request}:member?{token,request_id:requestId,review:request}:{token,browser_id:browserId,request_id:requestId,review:request};
    const response=await fetch('https://jgddvfkufkhcputdsbez.supabase.co/functions/v1/'+endpoint,{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
    const result=await response.json();
    if(response.ok&&result.status==='received'&&guestUuid(result.review_id)){
     if(!isPilot){guestAttempt=null;try{sessionStorage.removeItem(guestAttemptKey)}catch{}}
     done('Review received.');
     if (native) native.onReceipt(result.review_id,member?result.display_name:null);
     else showPilotReceipt(result.review_id,member?result.display_name:null);
     return
    }
    const message=({pilot_expired_or_used:'This pilot link is expired or already used.',duplicate_or_conflict:'A duplicate or conflicting review was detected.',invalid_review:'Please check the review answers.',verification_failed:'Human verification failed. Try again.',review_limit:'Review submission limit reached. Please try again later.',sign_in_required:'Your session expired. Sign in again on the main site, then return here. Your draft is kept.',member_not_eligible:'Verified membership and a completed profile are required to submit as a member.',member_suspended:'Your review privileges are currently suspended.'})[result.status];
    done(message||'Could not confirm the save. Your draft is kept. Retry with the same answers.');
    if(result.status==='sign_in_required'&&!native)document.getElementById('review-signin-note').hidden=false;
   }catch{done('Could not confirm the save. Your draft is kept. Retry with the same answers.')}
  },'error-callback':()=>{if(!sending)done('Verification unavailable. Please try again.')},'expired-callback':()=>{if(!sending)done('Verification expired. Please try again.')}});
 }catch{done('Could not load human verification. Please try again.')}
}

// Shared transport: same human verification, endpoints, identity checks and request IDs.
globalThis.atkReviewTransport = Object.freeze({
    submit: verifyReviewPreview,
    member: getMemberSession,
    busy: () => reviewVerificationBusy
});
