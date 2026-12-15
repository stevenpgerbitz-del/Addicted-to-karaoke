'use strict';
const api='https://jgddvfkufkhcputdsbez.supabase.co/rest/v1/';
const key='sb_publishable_vI1It56Oimr2Sawf5ITLlw_VkECduez';
const $=id=>document.getElementById(id), make=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n};
const draftKey='atk-review-preview-v1';
let rows=[],events=[],near=[],chosen=null,step=1,draft={date:localDate(),ratings:{},host:'',role:'',comment:''},locating=false;
try{const saved=JSON.parse(sessionStorage.getItem(draftKey)||'null');if(saved&&typeof saved==='object'){draft={...draft,...saved,ratings:draftRatings(saved.ratings||{})}}}catch{}
// Directory links may preselect a published venue; they never submit a review.
const reviewParams = new URLSearchParams(location.search);
const reviewSite = reviewParams.get('site');
const linkedVenueId = reviewParams.get('venue');
const embeddedReview = reviewParams.get('embed') === '1' && window.parent !== window;
if (embeddedReview) {
    document.documentElement.classList.add('embedded-review');
    const notifyClose = completed => {
        window.parent.postMessage({type: 'atk-review-close', completed}, location.origin);
    };
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            notifyClose(false);
        }
    });
    const returnLink = $('review-return-home');
    returnLink.addEventListener('click', event => {
        event.preventDefault();
        notifyClose(true);
    });
}
if (reviewSite === 'preview' || reviewSite === 'main') {
    const root = reviewSite === 'preview' ? '/a2k-20/' : '/';
    const signIn = $('review-optional-signin');
    signIn.href = root + 'signin.html';
    signIn.target = '_blank';
    signIn.rel = 'noopener';
    signIn.textContent = 'Sign in (optional)';
    $('review-signin-instructions').textContent = ' in a new tab, then return here.';
    $('review-return-home').href = root;
    if (embeddedReview) $('review-return-home').textContent = 'Close review';
}
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && step === 4 && !reviewVerificationBusy) {
        updateReviewIdentity();
    }
});
function save(){try{sessionStorage.setItem(draftKey,JSON.stringify(draft))}catch{}}
async function read(table,params){const out=[];for(let offset=0;;offset+=200){const q=new URLSearchParams({...params,order:'id.asc',limit:'200',offset:String(offset)});const res=await fetch(api+table+'?'+q,{headers:{apikey:key,Accept:'application/json'},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Directory unavailable');const batch=await res.json();if(!Array.isArray(batch))throw Error('Invalid response');out.push(...batch);if(batch.length<200)return out}}
function label(v){return v.name+' — '+[v.city,v.state].filter(Boolean).join(', ')}
let visibleVenues=[],venueInteraction=0;
function showSelection(){
 const s=$('venue-list'),v=visibleVenues.find(x=>x.id===s.value&&x.id===chosen?.id);
 $('chosen-card').hidden=!v;$('confirm-venue').hidden=!v;
 $('chosen').textContent=v?label(v):'';
 $('chosen-address').textContent=v?.address_line1||'';
 $('chosen-distance').hidden=!v||!Number.isFinite(v.distance);
 $('chosen-distance').textContent=v&&Number.isFinite(v.distance)?(v.distance<.1?'< 0.1':v.distance.toFixed(1))+' miles away':'';
}
function displayResults(list,nearby=false){
 visibleVenues=list;
 const s=$('venue-list');s.replaceChildren(new Option(nearby?'Choose a nearby venue':'Choose a venue',''));
 for(const v of list){const suffix=nearby?' · '+(v.distance<.1?'< 0.1':v.distance.toFixed(1))+' mi':'';s.add(new Option(label(v)+suffix,v.id))}
 s.value=chosen&&list.some(v=>v.id===chosen.id)?chosen.id:'';
 showSelection();
}
function choose(id){
 const next=rows.find(v=>v.id===id);
 if(!next||!visibleVenues.some(v=>v.id===id))return false;
 if((chosen?.id||draft.venueId)!==id){
  const previous=chosen?.id||draft.venueId;
  if(previous&&(Object.keys(draft.ratings).length||draft.comment.trim())&&!confirm('Changing venues clears your previous ratings and comment. Continue?')){
   $('venue-list').value=chosen&&visibleVenues.some(v=>v.id===chosen.id)?chosen.id:'';
   showSelection();return false
  }
  draft.host='';draft.hostUnknown=false;draft.ratings={};draft.comment='';$('comment').value='';paint()
 }
 chosen=next;draft.venueId=id;save();
 $('venue-list').value=id;$('venue-error').textContent='';showSelection();return true
}
function geo(){
 if(locating||!rows.length)return;
 if(!navigator.geolocation){$('location-status').textContent='Location is unavailable. Search below.';return}
 locating=true;const interaction=++venueInteraction;
 $('near').disabled=true;$('location-status').textContent='Looking for nearby venues…';
 navigator.geolocation.getCurrentPosition(pos=>{
  locating=false;$('near').disabled=false;
  near=nearest(rows,pos.coords.latitude,pos.coords.longitude);
  if(interaction!==venueInteraction||step!==1){$('location-status').textContent='Nearby venues are ready. Clear the search to view them.';return}
  $('search').value='';displayResults(near,true);
  if(near.length){
   const selected=choose(near[0].id);
   $('location-status').textContent=selected?'Nearest '+near.length+' venues. Confirm or choose another below.':'Nearest '+near.length+' venues. Choose the venue you visited.';
  }else $('location-status').textContent='No nearby venues found. Search below.';
 },()=>{
  locating=false;$('near').disabled=false;
  $('location-status').textContent='Location unavailable or not allowed. Search below.'
 },{enableHighAccuracy:false,timeout:10000,maximumAge:60000})
}
function go(n){step=n;for(const x of document.querySelectorAll('[data-step]'))x.hidden=Number(x.dataset.step)!==n;$('progress').textContent='Step '+n+' of 4';$('progress-bar').value=n;$('step-'+n).querySelector('h1').focus();window.scrollTo(0,0)}
function suggestHosts(){const list=$('host-suggestions');list.replaceChildren();const names=hostSuggestions(chosen,draft.date,events);for(const name of names){const b=make('button',name);b.type='button';b.className='choice';b.addEventListener('click',()=>{$('host').value=name;$('unknown').checked=false;$('host').disabled=false;syncDetails()});list.append(b)}$('host-hint').textContent=names.length?'Suggested from the schedule. Confirm or enter the actual host.':'No matching public schedule found. Enter the host if you know them.'}
function syncDetails(){draft.date=$('visit').value;draft.hostUnknown=$('unknown').checked;draft.host=draft.hostUnknown?'':$('host').value.trim();draft.role=$('role').value;save()}
function initDetails(){ $('visit').max=localDate();$('visit').value=draft.date&&draft.date<=localDate()?draft.date:localDate();$('host').value=draft.host||'';$('unknown').checked=!!draft.hostUnknown;$('host').disabled=!!draft.hostUnknown;$('role').value=draft.role||'';$('venue-summary').textContent=label(chosen);suggestHosts()}
const mic='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M6 10a6 6 0 0 0 12 0M12 16v6m-4 0h8"/></svg>';
function paint(){for(const b of document.querySelectorAll('[data-rating]')){const selected=b.dataset.value==='na'?draft.ratings[b.dataset.rating]===null:draft.ratings[b.dataset.rating]===Number(b.dataset.value);b.setAttribute('aria-pressed',String(selected))}}
function renderRatings(){for(const [k,q] of questions){const f=make('fieldset'),l=make('legend',q),g=make('div');g.className='rating-row';f.append(l,g);for(const val of [1,2,3,4,5,'na']){const b=make('button');b.type='button';b.dataset.rating=k;b.dataset.value=val;b.setAttribute('aria-label',val==='na'?'Not applicable':val+' out of 5');if(val==='na')b.textContent='N/A';else{b.innerHTML=mic;b.append(make('span',val))}b.addEventListener('click',()=>{draft.ratings[k]=val==='na'?null:val;save();paint()});g.append(b)}$('questions').append(f)}$('comment').value=draft.comment||'';paint()}
function finish(){
 $('summary').textContent=label(chosen);$('summary-date').textContent=draft.date;
 $('summary-host').textContent=draft.host||'Not sure';
 $('summary-role').textContent=({singer:'I sang',spectator:'I watched',both:'I sang and watched'})[draft.role]||'Not specified';
 $('summary-count').textContent=completionSummary(draft.ratings);
 $('submit-status').textContent=pilotCode?'Anonymous pilot submission enabled.':'Your review will be saved for moderation.';
 go(4);updateReviewIdentity();
}
$('search').addEventListener('input',()=>{venueInteraction++;const q=$('search').value.trim();displayResults(q?searchVenues(rows,q):(near.length?near:searchVenues(rows,'')),!q&&near.length>0);});
$('venue-list').addEventListener('change',e=>{venueInteraction++;if(e.target.value)choose(e.target.value);else showSelection()});
$('near').onclick=geo;$('confirm-venue').onclick=()=>{if(chosen&&$('venue-list').value===chosen.id&&visibleVenues.some(v=>v.id===chosen.id)){venueInteraction++;initDetails();go(2)}};
$('visit').onchange=()=>{syncDetails();suggestHosts()};$('host').oninput=syncDetails;$('role').onchange=syncDetails;
$('unknown').onchange=()=>{$('host').disabled=$('unknown').checked;syncDetails()};
$('details').onsubmit=e=>{e.preventDefault();syncDetails();if(!draft.date||draft.date>localDate()){ $('detail-error').textContent='Select a valid visit date.';return}if(!draft.host&&!draft.hostUnknown){$('detail-error').textContent='Enter a host or choose “I’m not sure.”';return}$('detail-error').textContent='';go(3)};
$('comment').oninput=()=>{draft.comment=$('comment').value;save()};
$('ratings').onsubmit=e=>{e.preventDefault();if(!Object.keys(validScores(draft.ratings)).length){$('rating-error').textContent='Choose at least one rating.';return}const c=draft.comment.trim();if(c&&c.length<10){$('rating-error').textContent='Enter at least 10 characters or leave the comment blank.';return}$('rating-error').textContent='';finish()};
for(const b of document.querySelectorAll('[data-back]'))b.onclick=()=>go(Number(b.dataset.back));
for(const b of document.querySelectorAll('[data-preview-action]'))b.onclick=()=>{
 try{
  const request=experienceRequest(draft,chosen?.id);
  const count=Object.keys(validScores(request.ratings)).length;
  $('submit-status').textContent=b.dataset.previewAction==='Anonymous submission'
   ?'Starting human verification…'
   :'Preview check passed. '+b.dataset.previewAction+' is not connected yet. Your draft remains in this tab.';
  if(b.dataset.previewAction==='Anonymous submission')verifyReviewPreview(request);
 }catch(error){$('submit-status').textContent='Please check your review: '+error.message+' Nothing was submitted.'}
};
$('reset').onclick=()=>{if(!confirm('Clear your review answers?'))return;try{sessionStorage.removeItem(draftKey)}catch{}location.reload()};
renderRatings();go(1);initPilot();
(async()=>{try{rows=await read('venues',{select:'id,name,city,state,postal_code,address_line1,latitude,longitude,karaoke_schedule,special_events_only',published:'eq.true',publication_status:'eq.published'});$('near').disabled=!rows.length;$('search').disabled=false;const initial=searchVenues(rows,'');const restored=rows.find(v=>v.id===draft.venueId);
    const linked = rows.find(v => v.id === linkedVenueId);
    for (const venue of [restored, linked]) {
        if (venue && !initial.some(v => v.id === venue.id)) {
            initial.unshift(venue);
        }
    }
    displayResults(initial);
    $('location-status').textContent=rows.length?'Use your location or search by name, city or ZIP.':'No published venues available.';
    if (restored) choose(restored.id);
    if (linked && choose(linked.id)) {
        $('location-status').textContent = 'Venue selected from its profile. Confirm or choose another below.';
    } else if (linkedVenueId && !linked) {
        $('location-status').textContent = 'This venue is not available for review. Search for another venue.';
    }
    try{events=await read('karaoke_special_events',{select:'id,venue_id,host_name,start_at,timezone',status:'eq.published'})}catch{}if(step===2)suggestHosts()}catch{$('location-status').textContent='Could not load venues. Reload to try again.'}})();
