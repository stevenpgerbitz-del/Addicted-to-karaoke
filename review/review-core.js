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
