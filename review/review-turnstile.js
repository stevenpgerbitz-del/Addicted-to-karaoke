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
async function verifyReviewPreview(){
 if(reviewVerificationBusy)return;
 const status=document.getElementById('submit-status'),box=document.getElementById('review-turnstile');
 const button=document.querySelector('[data-preview-action="Anonymous submission"]');
 reviewVerificationBusy=true;button.disabled=true;
 const done=(message)=>{reviewVerificationBusy=false;button.disabled=false;status.textContent=message;cancelReviewVerification()};
 status.textContent='Checking that you are human…';
 try{
  await loadReviewTurnstile();cancelReviewVerification();
  if(document.getElementById('step-4').hidden){done('Verification canceled. Nothing was submitted.');return}
  reviewWidgetId=window.turnstile.render(box,{sitekey:reviewTurnstileSiteKey,action:'review_submit',theme:'light',size:'flexible',callback:async token=>{
   status.textContent='Verifying with Cloudflare…';
   try{
    const response=await fetch('https://jgddvfkufkhcputdsbez.supabase.co/functions/v1/atk-review-verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(!response.ok||result.status!=='verified_preview')throw Error('Verification rejected');
    done('Human verification passed! This is still a preview. No review was submitted.');
   }catch{done('Verification could not be completed. Please try again. Nothing was submitted.')}
  },'error-callback':()=>{done('Verification unavailable. Please try again. Nothing was submitted.')},'expired-callback':()=>{done('Verification expired. Please try again. Nothing was submitted.')}});
 }catch{done('Could not load human verification. Please try again. Nothing was submitted.')}
}
