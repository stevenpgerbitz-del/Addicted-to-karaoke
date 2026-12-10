'use strict';
// One source for the matcher and visible reference. State-qualified identities.
const normalizeSearch = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const searchGroups = [
 {terms:['DSM'], places:[['Des Moines','IA']]},
 {terms:['WDSM','WDM'], places:[['West Des Moines','IA']]},
 {terms:['IC'], places:[['Iowa City','IA']]},
 {terms:['CR'], places:[['Cedar Rapids','IA']]},
 {terms:['Quad Cities','QC'], places:[['Davenport','IA'],['Bettendorf','IA'],['Moline','IL'],['East Moline','IL'],['Rock Island','IL']]},
 {terms:['Dubuque Area'], places:[['Dubuque','IA'],['East Dubuque','IL']]},
 {terms:['Twin Cities'], places:[['Minneapolis','MN'],['St Paul','MN'],['Saint Paul','MN']]},
 {terms:['Omaha Metro'], places:[['Omaha','NE'],['Council Bluffs','IA'],['Bellevue','NE'],['Papillion','NE'],['La Vista','NE'],['Ralston','NE']]},
 {terms:['Greater Des Moines'], places:[['Des Moines','IA'],['West Des Moines','IA'],['Ankeny','IA'],['Urbandale','IA'],['Clive','IA'],['Johnston','IA'],['Waukee','IA'],['Grimes','IA'],['Norwalk','IA'],['Altoona','IA'],['Pleasant Hill','IA'],['Windsor Heights','IA']]},
 {terms:['NYC'], places:[['New York','NY'],['New York City','NY']]},
 {terms:['KC'], places:[['Kansas City','MO'],['Kansas City','KS']]},
 {terms:['STL'], places:[['St Louis','MO'],['Saint Louis','MO']]}
];
function matchesKaraokeSearch(venue, raw, hosts=[], stateNames=states) {
 const q=normalizeSearch(raw); if(!q)return true;
 const city=normalizeSearch(venue.city), state=String(venue.state||'').toUpperCase();
 const group=searchGroups.find(g=>g.terms.some(t=>normalizeSearch(t)===q));
 if(group)return group.places.some(([c,s])=>normalizeSearch(c)===city&&s===state);
 const exactState=[...stateNames].find(([code,name])=>normalizeSearch(code)===q||normalizeSearch(name)===q);
 if(exactState)return state===exactState[0];
 // A city followed by a state is a location query, not a substring search.
 for(const [code,name] of stateNames){
   for(const suffix of [normalizeSearch(name),normalizeSearch(code)]){
     if(q.endsWith(' '+suffix)){
       const location=q.slice(0,-suffix.length-1);
       const alias=searchGroups.find(g=>g.terms.some(t=>normalizeSearch(t)===location));
       if(alias)return state===code&&alias.places.some(([c,s])=>s===state&&normalizeSearch(c)===city);
       if(state===code&&city===location)return true;
     }
   }
 }
 const fields=[venue.name,venue.city,venue.postal_code,state,stateNames.get(state),...hosts].map(normalizeSearch);
 // Exact short terms only; longer terms may match partial words while typing.
 return q.split(' ').every(t=>fields.some(f=>t.length<=2?f.split(' ').includes(t):f.includes(t)));
}
function renderSearchTerms() {
 const list=document.getElementById('search-term-list');
 for(const group of searchGroups){
   const dt=document.createElement('dt'),dd=document.createElement('dd');
   dt.textContent=group.terms.join(' / ');
   dd.textContent=group.places.map(([city,state])=>city+', '+state).join(' · ');
   list.append(dt,dd);
 }
}
