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
const assert=(v,m)=>{if(!v)throw Error(m)};const a={id:'a',name:'Back Roads',city:'Johnston',state:'IA',postal_code:'50131',latitude:41.7,longitude:-93.7,karaoke_schedule:[{day:'Wednesday',hostName:'Showtime'}]}, b={id:'b',name:'Other',latitude:42,longitude:-94};
assert(nearest([b,a,{id:'x',latitude:null,longitude:null}],41.7,-93.7).map(v=>v.id).join(',')==='a,b','nearest');
assert(nearest(Array.from({length:15},(_,i)=>({...a,id:String(i),latitude:41+i/100})),41,-93.7).length===10,'limit');
assert(searchVenues([a,b],'johnston 50131')[0].id==='a','search');
assert(searchVenues([a,b],'missing').length===0,'no matches');
assert(hostSuggestions(a,'2026-12-09',[])[0]==='Showtime','weekly');
assert(hostSuggestions({...a,special_events_only:true},'2026-12-09',[]).length===0,'event only');
assert(hostSuggestions(a,'2026-12-09',[{venue_id:'a',host_name:'Guest Host',start_at:'2026-12-10T02:00:00Z',timezone:'America/Chicago'}]).join(',')==='Guest Host,Showtime','special date');
assert(Object.keys(validScores({atmosphere:5,food_price:null,cleanliness:7,unknown:4})).join(',')==='atmosphere','ratings');
assert(questions.filter(q=>q[2]==='host').length===4&&questions.filter(q=>q[2]==='venue').length===6,'routing');
assert(miles(41,-93,41,-93)===0,'distance');
console.log('10 helper checks passed');
// Explicit N/A is retained in a draft but never counted as a numeric score.
function draftRatings(r){const source=r&&typeof r==='object'?r:{};return Object.fromEntries(questions.filter(([k])=>Object.prototype.hasOwnProperty.call(source,k)&&(source[k]===null||(Number.isInteger(source[k])&&source[k]>=1&&source[k]<=5))).map(([k])=>[k,source[k]]))}
function ratingSummary(r){const clean=draftRatings(r);return questions.map(([k,q])=>({question:q,answer:!Object.prototype.hasOwnProperty.call(clean,k)?'Skipped':clean[k]===null?'N/A':clean[k]+' / 5'}))}

assert(JSON.stringify(draftRatings({atmosphere:5,food_price:null,cleanliness:7,unknown:4}))==='{"atmosphere":5,"food_price":null}','draft N/A preserved');
assert(Object.keys(validScores(draftRatings({food_price:null,atmosphere:5}))).length===1,'N/A excluded');
assert(ratingSummary({atmosphere:5,food_price:null}).length===10,'all questions in summary');
assert(ratingSummary({atmosphere:5,food_price:null})[0].answer==='5 / 5'&&ratingSummary({atmosphere:5,food_price:null})[6].answer==='N/A'&&ratingSummary({})[0].answer==='Skipped','summary distinctions');
console.log('4 additional review summary checks passed');
