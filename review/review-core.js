'use strict';
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const questions=[
 ['atmosphere','How was the atmosphere?','venue'],
 ['sound_quality','How was the sound quality?','host'],
 ['staff_friendliness','How friendly was the staff?','venue'],
 ['song_selection','How was the song selection?','host'],
 ['menu_selection','How was the food and drink selection?','venue'],
 ['food_taste','How did the food and drinks taste?','venue'],
 ['food_price','How reasonable were the food and drink prices?','venue'],
 ['rotation_fairness','How fair was the singer rotation?','host'],
 ['cleanliness','How clean was the establishment?','venue'],
 ['host_engagement','How engaging was the host?','host']
];
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function miles(a,b,c,d){const rad=x=>x*Math.PI/180;const h=Math.sin(rad(c-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(rad(d-b)/2)**2;return 3958.76*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))))}
function nearest(rows,lat,lon){return rows.filter(v=>v.latitude!=null&&v.longitude!=null&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))&&Math.abs(Number(v.latitude))<=90&&Math.abs(Number(v.longitude))<=180).map(v=>({...v,distance:miles(lat,lon,Number(v.latitude),Number(v.longitude))})).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name)).slice(0,10)}
function searchVenues(rows,q){const words=norm(q).split(' ').filter(Boolean);return rows.filter(v=>words.every(w=>norm([v.name,v.city,v.state,v.postal_code,v.address_line1].join(' ')).includes(w))).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,30)}
function eventDate(e){try{const p=new Intl.DateTimeFormat('en-US',{timeZone:e.timezone||'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(e.start_at));return ['year','month','day'].map(t=>p.find(x=>x.type===t).value).join('-')}catch{return ''}}
function hostSuggestions(v,date,events){if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(date))return [];const weekday=weekdays[new Date(date+'T12:00:00Z').getUTCDay()];const special=events.filter(e=>e.venue_id===v.id&&eventDate(e)===date).map(e=>e.host_name);const weekly=v.special_events_only?[]:(Array.isArray(v.karaoke_schedule)?v.karaoke_schedule:[]).filter(x=>x?.day===weekday).map(x=>x.hostName);return [...new Map([...special,...weekly].map(s=>String(s||'').trim()).filter(Boolean).map(s=>[norm(s),s])).values()]}
function validScores(r){return Object.fromEntries(questions.filter(([k])=>Number.isInteger(r[k])&&r[k]>=1&&r[k]<=5).map(([k])=>[k,r[k]]))}

// Explicit N/A is retained in a draft but never counted as a numeric score.
function draftRatings(r){const source=r&&typeof r==='object'?r:{};return Object.fromEntries(questions.filter(([k])=>Object.prototype.hasOwnProperty.call(source,k)&&(source[k]===null||(Number.isInteger(source[k])&&source[k]>=1&&source[k]<=5))).map(([k])=>[k,source[k]]))}
function ratingSummary(r){const clean=draftRatings(r);return questions.map(([k,q])=>({question:q,answer:!Object.prototype.hasOwnProperty.call(clean,k)?'Skipped':clean[k]===null?'N/A':clean[k]+' / 5'}))}

/* Versioned review request contract. No account identity, moderation status,
   canonical host/company identity or GPS may be supplied by the client.
   The server must independently validate the same contract. */
function validateExperienceRequest(input,today=localDate()){
 const fail=message=>{throw Error(message)};
 if(!input||typeof input!=='object'||Array.isArray(input))fail('Invalid review.');
 const fields=['version','venue_id','attended_on','reported_host','experience_role','ratings','comment'];
 if(Object.keys(input).some(k=>!fields.includes(k))||input.version!==1)fail('Invalid review format.');
 if(typeof input.venue_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.venue_id))fail('Choose a venue.');
 const date=input.attended_on;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||date<'1900-01-01')fail('Choose a valid visit date.');
 const parsed=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)fail('Choose a valid visit date.');
 if(input.reported_host!==null&&(typeof input.reported_host!=='string'||!input.reported_host.trim()||input.reported_host.trim().length>150))fail('Enter a host or choose “I’m not sure.”');
 if(![null,'singer','spectator','both'].includes(input.experience_role))fail('Choose a valid experience type.');
 if(!input.ratings||typeof input.ratings!=='object'||Array.isArray(input.ratings))fail('Choose at least one rating.');
 const keys=new Set(questions.map(q=>q[0]));
 for(const [k,v] of Object.entries(input.ratings))if(!keys.has(k)||!(v===null||Number.isInteger(v)&&v>=1&&v<=5))fail('One or more ratings are invalid.');
 if(!Object.keys(validScores(input.ratings)).length)fail('Choose at least one rating.');
 if(typeof input.comment!=='string')fail('Invalid comment.');
 const comment=input.comment.trim();
 if(comment.length>1500||(comment.length>0&&comment.length<10))fail('Write 10–1500 characters or leave the comment blank.');
 return {version:1,venue_id:input.venue_id.toLowerCase(),attended_on:date,reported_host:input.reported_host===null?null:input.reported_host.trim(),experience_role:input.experience_role,ratings:draftRatings(input.ratings),comment};
}
function experienceRequest(draft,venueId,today=localDate()){
 return validateExperienceRequest({version:1,venue_id:venueId,attended_on:draft.date,reported_host:draft.hostUnknown?null:draft.host,experience_role:draft.role||null,ratings:draft.ratings,comment:draft.comment},today)
}

// Count explicit N/A as completed, never as a numeric rating.
function completionSummary(r){const clean=draftRatings(r),total=Object.keys(clean).length;return total+' of '+questions.length+' questions completed'}

// The native directory dialog imports this file as a module, keeping its names scoped.
globalThis.atkReviewCore = Object.freeze({
    questions, localDate, nearest, searchVenues, hostSuggestions,
    validScores, draftRatings, experienceRequest, completionSummary, ratingSummary
});
