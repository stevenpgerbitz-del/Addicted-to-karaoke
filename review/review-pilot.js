'use strict';
// Pilot access is held in the tab only, never put in source or sent in a URL.
const pilotStorageKey='atk-review-pilot-v1',pilotAttemptKey='atk-review-pilot-attempt-v1';
let pilotCode=null,pilotAttempt=null;
try{
 const hash=new URLSearchParams(location.hash.slice(1)),incoming=hash.get('pilot');
 if(incoming&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(incoming)){
  pilotCode=incoming.toLowerCase();sessionStorage.setItem(pilotStorageKey,pilotCode);sessionStorage.removeItem(pilotAttemptKey);
  history.replaceState(null,'',location.pathname+location.search);
 }else pilotCode=sessionStorage.getItem(pilotStorageKey);
 pilotAttempt=JSON.parse(sessionStorage.getItem(pilotAttemptKey)||'null');
}catch{}
function pilotRequestId(review){
 const payload=JSON.stringify(review);
 if(pilotAttempt&&pilotAttempt.payload===payload&&pilotAttempt.id)return pilotAttempt.id;
 // Keep stable request ID across uncertain failures, but never reuse it for edited payload.
 pilotAttempt={id:crypto.randomUUID(),payload};
 try{sessionStorage.setItem(pilotAttemptKey,JSON.stringify(pilotAttempt))}catch{}
 return pilotAttempt.id;
}
function showPilotReceipt(id,displayName){
 try{sessionStorage.removeItem(pilotStorageKey);sessionStorage.removeItem(pilotAttemptKey);sessionStorage.removeItem('atk-review-preview-v1')}catch{}
 pilotCode=null;pilotAttempt=null;
 for(const section of document.querySelectorAll('[data-step]'))section.hidden=true;
 document.querySelector('.progress').hidden=true;document.querySelector('.preview').hidden=true;
 document.getElementById('reset').hidden=true;
 const receipt=document.getElementById('review-receipt');receipt.hidden=false;
 document.getElementById('receipt-id').textContent=id;
 const name=typeof displayName==='string'?displayName.trim():'';
 const heading=receipt.querySelector('h1');
 heading.textContent=name?'Thank you for your review, '+name+'!':'Thank you for your review!';
 heading.focus();window.scrollTo(0,0);
}
function initPilot(){
 if(!pilotCode)return;
 document.querySelector('.preview').textContent='Private pilot · Anonymous reviews are saved for moderation. Do not share this test link.';
 document.getElementById('submit-status').textContent='Anonymous pilot submission enabled. Member accounts are not connected yet.';
}
