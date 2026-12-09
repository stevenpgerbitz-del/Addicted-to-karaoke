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
async function verifyReviewPreview(request){
 if(reviewVerificationBusy)return;
 const status=document.getElementById('submit-status'),box=document.getElementById('review-turnstile');
 const button=document.querySelector('[data-preview-action="Anonymous submission"]');
 reviewVerificationBusy=true;const controls=[...document.querySelectorAll('#step-4 button,#reset')];controls.forEach(b=>b.disabled=true);const isPilot=!!pilotCode;const requestId=isPilot?pilotRequestId(request):null;
 const done=(message)=>{reviewVerificationBusy=false;controls.forEach(b=>b.disabled=false);status.textContent=message;cancelReviewVerification()};
 status.textContent='Checking that you are human…';
 try{
  await loadReviewTurnstile();cancelReviewVerification();
  if(document.getElementById('step-4').hidden){done('Verification canceled. Nothing was submitted.');return}
  reviewWidgetId=window.turnstile.render(box,{sitekey:reviewTurnstileSiteKey,action:'review_submit',theme:'light',size:'flexible',callback:async token=>{
   status.textContent='Verifying with Cloudflare…';
   try{
    const response=await fetch('https://jgddvfkufkhcputdsbez.supabase.co/functions/v1/'+(isPilot?'atk-review-pilot':'atk-review-verify'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(isPilot?{token,pilot_code:pilotCode,request_id:requestId,review:request}:{token}),signal:AbortSignal.timeout(30000)});
    const result=await response.json();
    if(isPilot){
     if(response.ok&&result.status==='received'&&/^[0-9a-f-]{36}$/i.test(result.review_id||'')){done('Review received.');showPilotReceipt(result.review_id);return}
     const message=({pilot_expired_or_used:'This pilot link is expired or already used.',duplicate_or_conflict:'A duplicate or conflicting review was detected.',invalid_review:'Please check the review answers.',verification_failed:'Human verification failed. Try again.'})[result.status];
     done(message||'Could not confirm the save. Retry with the same answers.');return;
    }
    if(!response.ok||result.status!=='verified_preview')throw Error('Verification rejected');
    done('Human verification passed! This is still a preview. No review was submitted.');
   }catch{done(isPilot?'Could not confirm the save. Retry with the same answers.':'Verification could not be completed. Please try again. Nothing was submitted.')}
  },'error-callback':()=>{done('Verification unavailable. Please try again. Nothing was submitted.')},'expired-callback':()=>{done('Verification expired. Please try again. Nothing was submitted.')}});
 }catch{done('Could not load human verification. Please try again. Nothing was submitted.')}
}
