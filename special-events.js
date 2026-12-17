/* A2K 198 — upcoming one-time karaoke events, integrated with Find Karaoke */
(function () {
  'use strict';
  const TIME_ZONE='America/Chicago';
  let rows=[], mode='all', loaded=false, detailsDialog=null, submitDialog=null, busy=false;
  // A fresh visit begins in discovery mode. Filtering starts only on deliberate visitor action.
  let discoveryStarted=false;
  // Steven (Nov 23, 2026): a fresh visit should not open on an empty
  // page - it opens on the karaoke happening today (visitor's local
  // site timezone). Any deliberate visitor action (search, filter,
  // tab, nearby) ends the today-only view and starts full discovery.
  let todayOnly=true;
  // Sophie + Steven (Nov 26, 2026): date deep links. #find/YYYY-MM-DD pins
  // Find Karaoke to one Chicago calendar date (the daily Facebook roundup
  // links here); #find/today is the same view for today. A dated link never
  // advances on its own - it shows its date forever. Invalid dates parse to
  // null and the page behaves as plain #find.
  let findDate=parseFindDate(location.hash);
  function parseFindDate(hash){
    const match=/^#find\/(\d{4}-\d{2}-\d{2}|today)$/.exec(String(hash||''));
    if(!match)return null;
    if(match[1]==='today')return chicagoDateKey(new Date());
    const probe=new Date(match[1]+'T12:00:00Z');
    if(Number.isNaN(probe.getTime()))return null;
    return probe.toISOString().slice(0,10)===match[1]?match[1]:null;
  }
  const byId=id=>document.getElementById(id);
  const node=(tag,className,text)=>{
    const item=document.createElement(tag);
    if(className)item.className=className;
    if(text!==undefined)item.textContent=String(text);
    return item;
  };

  // State and City filters replace the old Iowa-only region buckets.
  const US_STATES=[
    ['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],
    ['CA','California'],['CO','Colorado'],['CT','Connecticut'],['DE','Delaware'],
    ['FL','Florida'],['GA','Georgia'],['HI','Hawaii'],['ID','Idaho'],
    ['IL','Illinois'],['IN','Indiana'],['IA','Iowa'],['KS','Kansas'],
    ['KY','Kentucky'],['LA','Louisiana'],['ME','Maine'],['MD','Maryland'],
    ['MA','Massachusetts'],['MI','Michigan'],['MN','Minnesota'],['MS','Mississippi'],
    ['MO','Missouri'],['MT','Montana'],['NE','Nebraska'],['NV','Nevada'],
    ['NH','New Hampshire'],['NJ','New Jersey'],['NM','New Mexico'],['NY','New York'],
    ['NC','North Carolina'],['ND','North Dakota'],['OH','Ohio'],['OK','Oklahoma'],
    ['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],['SC','South Carolina'],
    ['SD','South Dakota'],['TN','Tennessee'],['TX','Texas'],['UT','Utah'],
    ['VT','Vermont'],['VA','Virginia'],['WA','Washington'],['WV','West Virginia'],
    ['WI','Wisconsin'],['WY','Wyoming'],['DC','District of Columbia']
  ];
  function syncStates(){
    const state=byId('region-filter');if(!state)return;
    const places=typeof sampleVenues!=='undefined'&&Array.isArray(sampleVenues)?sampleVenues:[];
    // Only publicly listed venues contribute state choices.
    const present=new Set(places.map(v=>String(v.state||'').trim().toUpperCase()).filter(Boolean));
    const available=US_STATES.filter(([code])=>present.has(code));
    const signature=available.map(([code])=>code).join('|');
    if(state.dataset.signature===signature)return;
    const previous=state.value;
    state.replaceChildren();
    if(available.length!==1){
      const all=node('option','',available.length?'All States':'No States Available');
      all.value='';state.append(all);
    }
    for(const [code,name] of available){
      const opt=node('option','',name);opt.value=code;state.append(opt);
    }
    state.value=available.length===1?available[0][0]:
      available.some(([code])=>code===previous)?previous:'';
    state.dataset.signature=signature;
    if(previous!==state.value){
      const city=byId('city-filter');
      if(city){city.value='';city.dataset.signature='';}
    }
    state.dispatchEvent(new Event('a2k-update-label'));
  }
  function syncCities(){
    const city=byId('city-filter'),state=byId('region-filter')?.value||'';
    if(!city)return;
    const places=typeof sampleVenues!=='undefined'&&Array.isArray(sampleVenues)?sampleVenues:[];
    const cities=[...new Set(places.filter(v=>!state||String(v.state||'').toUpperCase()===state)
      .map(v=>String(v.city||'').trim()).filter(Boolean))]
      .sort((a,b)=>a.localeCompare(b));
    const signature=state+'|'+cities.join('|');
    if(city.dataset.signature===signature)return;
    const selected=city.value;
    city.replaceChildren(node('option','','All Cities'));
    city.options[0].value='';
    for(const name of cities){
      const option=node('option','',name);option.value=name;city.append(option);
    }
    city.value=cities.includes(selected)?selected:'';
    city.dataset.signature=signature;
    city.dispatchEvent(new Event('a2k-update-label'));
  }
  function installLocationFilters(){
    const state=byId('region-filter');if(!state||byId('city-filter'))return;
    const label=state.closest('label');
    if(label?.firstChild?.nodeType===3)label.firstChild.textContent='State';
    state.replaceChildren();
    const cityLabel=node('label','a2k-city-filter-label','City');
    const city=node('select');city.id='city-filter';
    cityLabel.append(city);label.insertAdjacentElement('afterend',cityLabel);
    state.onchange=()=>{syncCities();window.filterVenues()};
    city.onchange=()=>window.filterVenues();
    syncStates();syncCities();
  }
  /* Android native option menus cannot be styled. The original selects still
     drive search; an accessible vintage dialog replaces only their appearance. */
  function enhanceFindSelect(select){
    if(!select||select.dataset.a2kEnhanced==='yes')return;
    select.dataset.a2kEnhanced='yes';
    const title=select.closest('label')?.childNodes[0]?.textContent?.trim()||'Filter';
    const trigger=node('button','a2k-vintage-select-trigger');
    trigger.type='button';trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-label','Choose '+title);
    // Plain text avoids the site's older ".filterline span" pill styling.
    const update=()=>{trigger.textContent=select.selectedOptions[0]?.textContent||'Choose';};
    select.addEventListener('change',update);
    select.addEventListener('a2k-update-label',update);
    select.insertAdjacentElement('afterend',trigger);
    select.classList.add('a2k-native-filter-hidden');
    select.tabIndex=-1;select.setAttribute('aria-hidden','true');
    trigger.onclick=()=>openVintagePicker(select,title);
    update();
  }
  function openVintagePicker(select,title){
    const dialog=node('dialog','a2k-vintage-picker');
    const isCity=select.id==='city-filter';
    const isState=select.id==='region-filter';
    if(isCity)dialog.classList.add('a2k-vintage-picker-city');
    if(isState)dialog.classList.add('a2k-vintage-picker-state');
    const shell=node('div','a2k-vintage-picker-shell');
    const heading=node('h2','', 'Choose '+title);
    shell.append(heading);
    const options=[...select.options].filter(opt=>!opt.disabled);
    const list=node('div','a2k-vintage-picker-list');

    // Match the counts to the currently loaded, publicly visible venues.
    // The state filter determines which venues count toward each city.
    const cityCounts=new Map(),stateCounts=new Map();
    let venueTotal=0;
    if(isCity||isState){
      const chosenState=isCity?(byId('region-filter')?.value||''):'';
      const places=typeof sampleVenues!=='undefined'&&Array.isArray(sampleVenues)?sampleVenues:[];
      for(const venue of places){
        const code=String(venue.state||'').trim().toUpperCase();
        if(chosenState&&code!==chosenState)continue;
        if(isCity){
          const name=String(venue.city||'').trim().toLowerCase();
          if(!name)continue;
          cityCounts.set(name,(cityCounts.get(name)||0)+1);
        }
        if(isState&&code)stateCounts.set(code,(stateCounts.get(code)||0)+1);
        venueTotal++;
      }
    }

    if(options.length>8){
      const search=node('input','a2k-vintage-picker-search');
      search.type='search';search.placeholder='Search '+title.toLowerCase();
      search.setAttribute('aria-label','Search '+title.toLowerCase());
      search.oninput=()=>{
        const q=search.value.trim().toLowerCase();
        for(const button of list.children){
          const label=button.dataset.search||button.textContent.toLowerCase();
          button.hidden=!label.includes(q);
        }
      };
      shell.append(search);
    }
    for(const option of options){
      const button=node('button','a2k-vintage-picker-option',(isCity||isState)?undefined:option.textContent);
      button.type='button';button.dataset.selected=String(option.value===select.value);
      button.setAttribute('aria-pressed',String(option.value===select.value));
      if(isCity||isState){
        const count=isCity?
          (option.value?cityCounts.get(option.value.trim().toLowerCase())||0:venueTotal):
          (option.value?stateCounts.get(option.value.trim().toUpperCase())||0:venueTotal);
        button.append(
          node('span','a2k-vintage-picker-place',option.textContent),
          node('span','a2k-vintage-picker-count','('+count.toLocaleString('en-US')+')')
        );
        button.dataset.search=option.textContent.toLowerCase();
        button.setAttribute('aria-label',option.textContent+', '+count+' '+(count===1?'venue':'venues'));
      }
      button.onclick=()=>{
        select.value=option.value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        dialog.close();
      };
      list.append(button);
    }
    shell.append(list);
    const close=node('button','a2k-vintage-picker-close','Close');
    close.type='button';close.onclick=()=>dialog.close();
    shell.append(close);dialog.append(shell);document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
    list.querySelector('[data-selected="true"]')?.scrollIntoView({block:'nearest'});
  }
  function enhanceFindFilters(){
    for(const id of ['region-filter','city-filter','genre-filter','review-filter'])
      enhanceFindSelect(byId(id));
  }
  const fmt=(value,opts)=>new Intl.DateTimeFormat('en-US',Object.assign({timeZone:TIME_ZONE},opts)).format(new Date(value));
  const dayDate=value=>fmt(value,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
  const time=value=>fmt(value,{hour:'numeric',minute:'2-digit',hour12:true}).replace(':00 ',' ');
  const venue=event=>{
    if(typeof sampleVenues==='undefined')return null;
    return sampleVenues.find(v=>v.databaseId===event.venue_id)||null;
  };
  // A special event may have no announced end time (end_at null). For
  // liveness and overlap math only, such an event runs to the end of
  // the Chicago day it starts - the same convention open-ended weekly
  // sessions use. The missing end is never displayed as a time.
  function eventEndAt(event){
    if(event.end_at)return new Date(event.end_at);
    const start=new Date(event.start_at);
    if(Number.isNaN(start.getTime()))return start;
    try{return new Date(toIso(addDays(chicagoDateKey(start),1),'00:00'));}
    catch(_){return start;}
  }
  function dateLine(event){
    if(!event.end_at)
      return dayDate(event.start_at)+' · Starts at '+time(event.start_at)+' · End time not announced';
    const a=fmt(event.start_at,{year:'numeric',month:'2-digit',day:'2-digit'});
    const b=fmt(event.end_at,{year:'numeric',month:'2-digit',day:'2-digit'});
    return dayDate(event.start_at)+' · '+time(event.start_at)+'–'+(a!==b?'Next day ':'')+time(event.end_at);
  }

  function installCompactSearchFilters(){
    const line=document.querySelector('#find-screen .filterline');
    if(!line||byId('a2k-search-filters'))return;
    const details=node('details','a2k-search-filters');
    details.id='a2k-search-filters';
    const header=node('summary','a2k-search-filters-toggle');
    const title=node('strong','a2k-search-filters-title','Filter results');
    const caption=node('span','a2k-search-filters-caption','State · City · Genre · Reviews');
    header.append(title,caption);
    line.insertAdjacentElement('beforebegin',details);
    details.append(header,line);
    const setCaption=()=>{
      const state=byId('region-filter');
      const city=byId('city-filter');
      const genre=byId('genre-filter');
      const review=byId('review-filter');
      const parts=[
        state?.selectedOptions[0]?.textContent||'All States',
        city?.selectedOptions[0]?.textContent||'All Cities'
      ];
      if(genre?.value)parts.push(genre.selectedOptions[0].textContent);
      if(review?.value&&review.value!=='0')parts.push(review.selectedOptions[0].textContent);
      caption.textContent=parts.join(' · ');
    };
    for(const id of ['region-filter','city-filter','genre-filter','review-filter']){
      const select=byId(id);
      select?.addEventListener('change',setCaption);
      select?.addEventListener('a2k-update-label',setCaption);
    }
    setCaption();
  }
  function buildSubmitChoice(){
    let dialog=byId('a2k-submit-choice-dialog');
    if(dialog)return dialog;
    dialog=node('dialog','a2k-submit-choice-dialog');
    dialog.id='a2k-submit-choice-dialog';
    const shell=node('div','a2k-submit-choice-shell');
    const title=node('h2','','What would you like to submit?');
    const note=node('p','','Anyone can suggest a place or a special karaoke night. Submissions are reviewed before appearing publicly.');
    const options=node('div','a2k-submit-choice-options');
    const venueChoice=node('button','a2k-submit-choice-option');
    venueChoice.type='button';
    venueChoice.append(node('strong','','Karaoke Venue'),node('small','','Add a place that hosts karaoke'));
    venueChoice.onclick=()=>{
      dialog.close();
      // Preserve the existing guest submission form and its approval process.
      byId('atk-suggest-venue-entry')?.click();
    };
    const eventChoice=node('button','a2k-submit-choice-option');
    eventChoice.type='button';
    eventChoice.append(node('strong','','One-Time Event'),node('small','','Share a special date and time'));
    eventChoice.onclick=()=>{
      dialog.close();
      buildSubmit();
      if(!submitDialog.open)submitDialog.showModal();
    };
    options.append(venueChoice,eventChoice);
    const close=node('button','a2k-submit-choice-close','Close');
    close.type='button';close.onclick=()=>dialog.close();
    shell.append(title,note,options,close);
    dialog.append(shell);
    document.body.append(dialog);
    return dialog;
  }
  function createFilter(){
    if(!byId('find-results')||byId('a2k-event-filter'))return;
    const search=byId('venue-search');
    if(search)search.placeholder='Search venues, cities, ZIP codes, events or KJs';
    const searchLabel=document.querySelector('label[for="venue-search"]');
    if(searchLabel)searchLabel.textContent='Search karaoke venues and events';
    const filter=node('div','a2k-event-filter');
    filter.id='a2k-event-filter';
    filter.setAttribute('role','group');
    filter.setAttribute('aria-label','Show karaoke venues or special events');
    for(const [key,title] of [['all','All Karaoke'],['venues','Venues'],['events','Special Events']]){
      const b=node('button','',title);
      b.type='button';b.dataset.mode=key;
      b.setAttribute('aria-pressed',String(mode===key));
      b.onclick=()=>{
        mode=key;
        for(const sibling of filter.children)sibling.setAttribute('aria-pressed',String(sibling.dataset.mode===mode));
        window.filterVenues();
      };
      filter.append(b);
    }
    byId('results-count').insertAdjacentElement('beforebegin',filter);
    const dateBar=node('div','a2k-find-date-bar');
    dateBar.id='a2k-find-date-bar';dateBar.hidden=true;
    dateBar.append(node('span','a2k-find-date-text'));
    const dateClear=node('button','a2k-find-date-clear','\u2715 Show all dates');
    dateClear.type='button';
    dateClear.onclick=()=>{
      findDate=null;
      try{history.replaceState(null,'','#find')}catch(e){}
      if(!discoveryStarted)discoveryStarted=true;
      syncFindDateBar();
      window.filterVenues?.();
    };
    dateBar.append(dateClear);
    byId('results-count').insertAdjacentElement('beforebegin',dateBar);
    // Batch 1 (Nov 30, 2026): weekday quick chips — Find's first in-page
    // date control. They drive the same dated-view machinery as the
    // #find/YYYY-MM-DD deep links (set findDate, keep the URL in sync via
    // replaceState, let filterCombined apply the start-on-date rules).
    const dateChips=node('div','a2k-find-date-chips');
    dateChips.id='a2k-find-date-chips';
    dateChips.setAttribute('role','group');
    dateChips.setAttribute('aria-label','Show karaoke for a day');
    const pickDate=(next,hash)=>{
      findDate=next;
      try{history.replaceState(null,'',hash)}catch(e){}
      if(!discoveryStarted)discoveryStarted=true;
      syncFindDateBar();
      window.filterVenues?.();
    };
    for(const key of ['all','today','friday','saturday']){
      const chip=node('button','',key==='all'?'All dates':key==='today'?'Today':'');
      chip.type='button';chip.dataset.chip=key;
      chip.setAttribute('aria-pressed','false');
      chip.onclick=()=>{
        if(key==='all')pickDate(null,'#find');
        else if(key==='today')pickDate(chicagoDateKey(new Date()),'#find/today');
        else if(key==='friday'){const d=nextWeekdayKey(5);pickDate(d,'#find/'+d);}
        else{const d=nextWeekdayKey(6);pickDate(d,'#find/'+d);}
      };
      dateChips.append(chip);
    }
    dateBar.insertAdjacentElement('afterend',dateChips);
    syncDateChips();
    installLocationFilters();enhanceFindFilters();installCompactSearchFilters();
    const originalVenueSubmit=document.querySelector('#find-screen .atk-suggest-venue-cta');
    if(originalVenueSubmit)originalVenueSubmit.classList.add('a2k-submit-source-hidden');
    const submitEntry=node('button','a2k-community-submit-entry','＋ Submit Karaoke');
    submitEntry.id='a2k-community-submit-entry';
    submitEntry.type='button';
    submitEntry.setAttribute('aria-haspopup','dialog');
    submitEntry.onclick=()=>{
      const chooser=buildSubmitChoice();
      if(!chooser.open)chooser.showModal();
    };
    byId('find-results').insertAdjacentElement('beforebegin',submitEntry);
  }
  // Present submitted ALL-CAPS event titles in the same style as ordinary titles.
  // Keep the original title in the database and in searchable text.
  function displayEventTitle(title){
    const raw=String(title||'').trim();
    if(!raw||raw!==raw.toLocaleUpperCase('en-US'))return raw;
    return raw.toLocaleLowerCase('en-US')
      .replace(/(^|[\s-])([a-z])/g,(_match,sep,letter)=>sep+letter.toLocaleUpperCase('en-US'))
      .replace(/\b(Kj|Dj|Usa|A2k)\b/g,word=>word.toLocaleUpperCase('en-US'));
  }
  function makeCard(event){
    const card=node('button','a2k-event-card');
    card.type='button';card.dataset.eventId=event.id;
    card.setAttribute('aria-label','View '+displayEventTitle(event.title)+' on '+dayDate(event.start_at));
    const date=node('div','a2k-event-date-tile');
    date.append(
      node('strong','',fmt(event.start_at,{month:'short'}).toUpperCase()),
      node('b','',fmt(event.start_at,{day:'numeric'})),
      node('small','',fmt(event.start_at,{year:'numeric'}))
    );
    const copy=node('div','a2k-event-card-copy'),v=venue(event);
    copy.append(
      node('span','a2k-event-tag','✦ ONE-TIME EVENT'),
      node('b','',displayEventTitle(event.title)),
      node('small','',(v?v.name+' · ':'')+(v?.city||'Iowa')+', '+(v?.state||'IA')),
      node('span','',(event.end_at?time(event.start_at)+'–'+time(event.end_at):'Starts at '+time(event.start_at))+(event.host_name?' · '+event.host_name:''))
    );
    card.append(date,copy);
    card.onclick=()=>openDetails(event.id);
    return card;
  }
  function draw(){
    const parent=byId('find-results');if(!parent)return;
    parent.querySelectorAll('.a2k-event-card').forEach(el=>el.remove());
    for(const event of rows.slice().reverse())parent.prepend(makeCard(event));
    if(typeof window.filterVenues==='function')window.filterVenues();
    renderVenueEvents();
  }
  // Next upcoming occurrence of each published weekly schedule.
  // Use Iowa local calendar days and actual timestamps, including after-midnight
  // finishes, instead of sorting by weekday text or venue name.
  const DAY_NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const nextCache={minute:-1,byId:new Map()};
  function chicagoDateKey(when){
    const parts=new Intl.DateTimeFormat('en-US',{
      timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'
    }).formatToParts(when);
    const part=type=>parts.find(p=>p.type===type)?.value;
    return part('year')+'-'+part('month')+'-'+part('day');
  }
  function addDays(day,offset){
    const d=new Date(day+'T12:00:00Z');
    d.setUTCDate(d.getUTCDate()+offset);
    return d.toISOString().slice(0,10);
  }
  function karaokeCancelledOn(venueItem,date){
    return Array.isArray(venueItem?.karaokeCancelledDates)&&venueItem.karaokeCancelledDates.includes(date);
  }
  function nextKaraoke(venueItem,now){
    const schedule=Array.isArray(venueItem?.karaokeSchedule)?venueItem.karaokeSchedule:[];
    if(!schedule.length || venueItem.specialEventsOnly)return null;
    const currentMinute=Math.floor(now.getTime()/60000);
    if(nextCache.minute!==currentMinute){
      nextCache.minute=currentMinute;nextCache.byId.clear();
    }
    const cacheKey=venueItem.id+'|'+(venueItem.karaokeCancelledDates||[]).join(',');
    if(nextCache.byId.has(cacheKey))return nextCache.byId.get(cacheKey);
    const today=chicagoDateKey(now);
    let next=null;
    for(let offset=-1;offset<=7;offset++){
      const date=addDays(today,offset);
      if(karaokeCancelledOn(venueItem,date))continue;
      const weekday=DAY_NAMES[new Date(date+'T12:00:00Z').getUTCDay()];
      for(const slot of schedule){
        if(String(slot?.day||'').toLowerCase()!==weekday.toLowerCase())continue;
        const start=String(slot.start||''),endRaw=slot.end;
        const endKind=endRaw==='close'?'close':(/^\d{2}:\d{2}$/.test(endRaw||'')?'fixed':(endRaw==null||endRaw===''?'onwards':null));
        if(!/^\d{2}:\d{2}$/.test(start)||!endKind)continue;
        const end=endKind==='fixed'?String(endRaw):null;
        if(end&&start===end)continue;
        let startAt,endAt;
        try{
          startAt=new Date(toIso(date,start));
          // Open-ended nights have no end time. For "is this tonight / is it
          // happening now" math only, the session runs to the end of its
          // calendar day (Chicago). This bound is never displayed or stored.
          endAt=endKind==='fixed'
            ?new Date(toIso(end<=start?addDays(date,1):date,end))
            :new Date(toIso(addDays(date,1),'00:00'));
        }catch(_){continue}
        if(endAt<=now||endAt<=startAt)continue;
        if(!next||startAt<next.startAt)next={startAt,endAt,ongoing:startAt<=now,endKind};
      }
    }
    nextCache.byId.set(cacheKey,next);
    return next;
  }
  // The session (if any) a venue has STARTING ON one Chicago calendar
  // date - the date-deep-link counterpart of nextKaraoke. Steven's call
  // (Nov 26, 2026, matching Sophie's roundup counts): a show belongs to
  // the date it starts; last night's after-midnight tail is yesterday's.
  const onDateCache=new Map();
  function karaokeOnDate(venueItem,dateKey){
    const schedule=Array.isArray(venueItem?.karaokeSchedule)?venueItem.karaokeSchedule:[];
    if(!schedule.length||venueItem.specialEventsOnly)return null;
    if(karaokeCancelledOn(venueItem,dateKey))return null;
    const cacheKey=venueItem.id+'|'+dateKey;
    if(onDateCache.has(cacheKey))return onDateCache.get(cacheKey);
    const now=new Date();
    const dayStart=new Date(toIso(dateKey,'00:00'));
    const dayEnd=new Date(toIso(addDays(dateKey,1),'00:00'));
    let found=null;
    for(const startDate of [dateKey]){
      const weekday=DAY_NAMES[new Date(startDate+'T12:00:00Z').getUTCDay()];
      for(const slot of schedule){
        if(String(slot?.day||'').toLowerCase()!==weekday.toLowerCase())continue;
        const start=String(slot.start||''),endRaw=slot.end;
        const endKind=endRaw==='close'?'close':(/^\d{2}:\d{2}$/.test(endRaw||'')?'fixed':(endRaw==null||endRaw===''?'onwards':null));
        if(!/^\d{2}:\d{2}$/.test(start)||!endKind)continue;
        const end=endKind==='fixed'?String(endRaw):null;
        if(end&&start===end)continue;
        let startAt,endAt;
        try{
          startAt=new Date(toIso(startDate,start));
          endAt=endKind==='fixed'
            ?new Date(toIso(end<=start?addDays(startDate,1):startDate,end))
            :new Date(toIso(addDays(startDate,1),'00:00'));
        }catch(_){continue}
        if(startAt>=dayEnd||endAt<=dayStart)continue;
        if(!found||startAt<found.startAt)
          found={startAt,endAt,ongoing:startAt<=now&&endAt>now,endKind};
      }
    }
    onDateCache.set(cacheKey,found);
    return found;
  }
  function findDateTitle(){
    if(!findDate)return '';
    return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric',year:'numeric'})
      .format(new Date(findDate+'T12:00:00Z'));
  }
  function syncFindDateBar(){
    const bar=byId('a2k-find-date-bar');if(!bar)return;
    bar.hidden=!findDate;
    if(findDate){
      const text=bar.querySelector('.a2k-find-date-text');
      if(text)text.textContent='\u{1F4C5} Karaoke for '+findDateTitle();
    }
    syncDateChips();
  }
  // Batch 1 (Nov 30, 2026): helpers for the weekday quick chips. A chip
  // resolves to the next occurrence of its weekday, today included.
  function nextWeekdayKey(targetDow){
    const today=chicagoDateKey(new Date());
    const dow=new Date(today+'T12:00:00Z').getUTCDay();
    return addDays(today,(targetDow-dow+7)%7);
  }
  function chipDateLabel(dateKey){
    return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'})
      .format(new Date(dateKey+'T12:00:00Z'));
  }
  function syncDateChips(){
    const wrap=byId('a2k-find-date-chips');if(!wrap)return;
    const today=chicagoDateKey(new Date());
    const friday=nextWeekdayKey(5),saturday=nextWeekdayKey(6);
    const active=!findDate?'all':findDate===today?'today':
      findDate===friday?'friday':findDate===saturday?'saturday':'';
    for(const chip of wrap.querySelectorAll('button[data-chip]')){
      chip.setAttribute('aria-pressed',String(chip.dataset.chip===active));
      if(chip.dataset.chip==='friday')chip.textContent=chipDateLabel(friday);
      if(chip.dataset.chip==='saturday')chip.textContent=chipDateLabel(saturday);
    }
  }
  function whenLabel(session){
    if(!session)return 'Karaoke times not confirmed';
    const day=datePart=>fmt(datePart,{weekday:'short',month:'short',day:'numeric'});
    const prefix=session.ongoing?'🎤 Happening now · ':'🎤 Next: ';
    if(session.endKind==='onwards')return prefix+day(session.startAt)+' · '+time(session.startAt)+' onwards';
    if(session.endKind==='close')return prefix+day(session.startAt)+' · '+time(session.startAt)+' until close';
    const endsNextDay=chicagoDateKey(session.startAt)!==chicagoDateKey(session.endAt);
    return prefix+
      day(session.startAt)+' · '+time(session.startAt)+'–'+
      (endsNextDay?'next day ':'')+time(session.endAt);
  }
  function filterCombined(){
    const parent=byId('find-results');if(!parent)return;
    const q=(byId('venue-search')?.value||'').trim().toLowerCase();
    /* ZIP-origin search (a2k-nearby.js): while a typed 5-digit ZIP is the
       active origin, the text is a location, not a substring — geographic
       matching happens through a2kNearbyVenueMatches instead. */
    const zipInfo=typeof window.a2kZipSearchInfo==='function'?window.a2kZipSearchInfo():null;
    const zipMode=!!(zipInfo&&zipInfo.active&&zipInfo.zip===q);
    const textQ=zipMode?'':q;
    syncStates();syncCities();
    const state=byId('region-filter')?.value||'';
    const city=byId('city-filter')?.value||'';
    const genre=byId('genre-filter')?.value||'';
    const rating=Number(byId('review-filter')?.value||0);
    const now=new Date();
    const todayKey=chicagoDateKey(now);
    const overlapsToday=(startAt,endAt)=>
      chicagoDateKey(startAt)<=todayKey&&chicagoDateKey(endAt)>=todayKey;
    const showingToday=todayOnly&&!discoveryStarted;
    const dateView=!!findDate;
    const startsOnFindDate=startAt=>chicagoDateKey(startAt)===findDate;
    let effectiveToday=showingToday;
    if(effectiveToday){
      // If nothing at all is scheduled today, fall back to the full
      // upcoming list so the page is never empty.
      const anyVenue=(typeof sampleVenues!=='undefined'&&Array.isArray(sampleVenues)?sampleVenues:[])
        .some(place=>{
          if(!place||place.specialEventsOnly)return false;
          const next=nextKaraoke(place,now);
          return !!next&&overlapsToday(next.startAt,next.endAt);
        });
      const anyEvent=rows.some(event=>
        eventEndAt(event)>now&&
        overlapsToday(new Date(event.start_at),eventEndAt(event)));
      effectiveToday=anyVenue||anyEvent;
    }
    let shownVenues=0,shownEvents=0,unscheduled=0;
    const byCard=new Map();
    // Date view only: a venue whose special event is shown for the date is
    // represented by that event card, not a second venue card (Sophie,
    // Nov 26, 2026: deduplicate venue cards; her daily counts are distinct
    // venues). Mirrors the event-card predicates in the loop below.
    const shownEventVenueIds=new Set();
    if(dateView&&mode!=='venues'){
      for(const event of rows){
        const place=venue(event);
        if(!place)continue;
        if(eventEndAt(event)<=now)continue;
        if(!startsOnFindDate(new Date(event.start_at)))continue;
        const corpus=[event.title,event.description,event.host_name,dayDate(event.start_at),
          place.name,place.city,place.state,place.postal_code,place.address]
          .filter(Boolean).join(' ').toLowerCase();
        if(textQ&&!corpus.includes(textQ))continue;
        if(state&&String(place.state||'').toUpperCase()!==state)continue;
        if(city&&place.city!==city)continue;
        if(genre&&!(place.genres||[]).includes(genre))continue;
        if(rating!==0&&!(Number.isFinite(place.rating)&&place.rating>=rating))continue;
        if(typeof window.a2kNearbyVenueMatches==='function'&&!window.a2kNearbyVenueMatches(place))continue;
        shownEventVenueIds.add(String(place.databaseId));
      }
    }
    parent.querySelectorAll('.venue-teaser').forEach(card=>{
      const place=typeof sampleVenues!=='undefined'?
        sampleVenues.find(v=>v.id===card.dataset.venue):null;
      const next=place?nextKaraoke(place,now):null;
      const session=dateView?(place?karaokeOnDate(place,findDate):null):next;
      const label=card.querySelector('.teaser-copy');
      if(place&&label){
        let nextText=label.querySelector('.a2k-next-session');
        if(!nextText){
          nextText=node('span','a2k-next-session');
          label.append(nextText);
        }
        nextText.textContent=whenLabel(session)+
          (session&&place.publication_status==='under_review'?' · Schedule under review':'');
      }
      // Search applies to dates and weekdays as well as venue details.
      // All existing region, genre and review filters are preserved.
      const text=[place?.name,place?.city,place?.state,place?.postal_code,place?.address,place?.region,
        ...(place?.genres||[]),
        ...(place?.karaokeSchedule||[]).map(slot=>slot.day),
        session?dayDate(session.startAt):''].filter(Boolean).join(' ').toLowerCase();
      const matchesText=!textQ||text.includes(textQ);
      const matchesState=!state||String(place?.state||'').toUpperCase()===state;
      const matchesCity=!city||place?.city===city;
      const matchesGenre=!genre||(place?.genres||[]).includes(genre);
      const matchesRating=rating===0||(Number.isFinite(place?.rating)&&place.rating>=rating);
      const matchesNearby=typeof window.a2kNearbyVenueMatches==='function'?
        window.a2kNearbyVenueMatches(place):true;
      // Venues added solely for one-time events are represented by their event
      // cards and can still be opened from those cards.
      card.hidden=!(discoveryStarted||showingToday||dateView)||mode==='events'||!place||place.specialEventsOnly||
        (dateView?(!session||shownEventVenueIds.has(String(place.databaseId))):
          (effectiveToday&&!(next&&overlapsToday(next.startAt,next.endAt))))||
        !matchesText||!matchesState||!matchesCity||!matchesGenre||!matchesRating||!matchesNearby;
      if(!card.hidden){
        shownVenues++;
        if(!next)unscheduled++;
      }
      byCard.set(card,session?session.startAt.getTime():Infinity);
    });
    parent.querySelectorAll('.a2k-event-card').forEach(card=>{
      const event=rows.find(item=>item.id===card.dataset.eventId);
      const place=event&&venue(event);
      if(!event){card.hidden=true;return}
      const corpus=[event.title,event.description,event.host_name,dayDate(event.start_at),
        place?.name,place?.city,place?.state,place?.postal_code,place?.address]
        .filter(Boolean).join(' ').toLowerCase();
      const matches=!textQ||corpus.includes(textQ);
      const matchesState=!state||String(place?.state||'').toUpperCase()===state;
      const matchesCity=!city||place?.city===city;
      const matchesGenre=!genre||(place?.genres||[]).includes(genre);
      const matchesRating=rating===0||(Number.isFinite(place?.rating)&&place.rating>=rating);
      const matchesNearby=typeof window.a2kNearbyVenueMatches==='function'?
        window.a2kNearbyVenueMatches(place):true;
      // Already-ended events are excluded both by the database query and here,
      // in case the user leaves this page open until the event passes.
      card.hidden=!(discoveryStarted||showingToday||dateView)||mode==='venues'||eventEndAt(event)<=now||
        (dateView?!startsOnFindDate(new Date(event.start_at)):
          (effectiveToday&&!overlapsToday(new Date(event.start_at),eventEndAt(event))))||
        !matches||!matchesState||!matchesCity||!matchesGenre||!matchesRating||!matchesNearby;
      if(!card.hidden)shownEvents++;
      byCard.set(card,new Date(event.start_at).getTime());
    });
    // Every visible result is in one chronological list: ongoing sessions first,
    // then the soonest weekly show or one-time event. Unscheduled venues come last.
    // Sorting DOM nodes retains their existing click, keyboard and profile handlers.
    const cards=Array.from(parent.querySelectorAll('.venue-teaser, .a2k-event-card'));
    cards.sort((a,b)=>{
      const aa=byCard.get(a)??Infinity,bb=byCard.get(b)??Infinity;
      if(aa!==bb)return aa-bb;
      return a.textContent.localeCompare(b.textContent);
    });
    parent.append(...cards);
    const noResults=byId('no-results');
    noResults.hidden=!(discoveryStarted||showingToday||dateView)||shownVenues+shownEvents>0;
    /* A ZIP search that finds nothing explains itself: name the radius and
       ZIP, or the coverage limit for a ZIP outside the centroid table. */
    const defaultNoResults='No matching published venues. Try another search or filter.';
    let zipHint='';
    if(!noResults.hidden&&zipInfo&&/^\d{5}$/.test(q)){
      if(zipMode)zipHint='No karaoke found within '+zipInfo.radius+' mi of ZIP '+q+
        ' \u2014 try a larger radius, the nearest city name, or Use My Location.';
      else if(zipInfo.unresolved&&zipInfo.zip===q)zipHint='ZIP '+q+
        ' isn\u2019t in our coverage area yet \u2014 try a city name or Use My Location.';
    }
    const wantedNoResults=zipHint||defaultNoResults;
    if(noResults.textContent!==wantedNoResults)noResults.textContent=wantedNoResults;
    syncFindDateBar();
    const count=byId('results-count');
    if(count){
      if(!discoveryStarted&&!showingToday&&!dateView){
        count.textContent='Search, choose a state or city, or use your location to find karaoke.';
        return;
      }
      if(dateView){
        const total=shownVenues+shownEvents;
        count.textContent=total?
          'Karaoke on '+findDateTitle()+': '+total+(total===1?' place':' places'):
          'No karaoke scheduled for '+findDateTitle();
        return;
      }
      if(showingToday){
        count.textContent=effectiveToday?
          'Karaoke today: '+(shownVenues+shownEvents)+
            (shownVenues+shownEvents===1?' place':' places'):
          'No karaoke scheduled today \u00b7 Coming up: '+(shownVenues-unscheduled+shownEvents)+
            ' scheduled nights'+(unscheduled?' \u00b7 '+unscheduled+' more venues':'');
        return;
      }
      count.textContent=
        (mode==='events'?'Upcoming special events: '+shownEvents:
         mode==='venues'?'Showing '+shownVenues+' venues':
         'Coming up: '+(shownVenues-unscheduled+shownEvents)+' scheduled nights')+
         (unscheduled&&mode!=='events'?' · '+unscheduled+' more venues':'');
    }
  }
  async function refresh(){
    if(busy)return;
    busy=true;
    try{
      // Only events published by the venue or Founder and still in the future.
      const now=encodeURIComponent(new Date().toISOString());
      const url='karaoke_special_events?select=id,venue_id,title,start_at,end_at,host_name,description,status,source_url'
        +'&status=eq.published&end_at=gt.'+now+'&order=start_at.asc&limit=250';
      const data=await supabaseRead(url);
      if(!Array.isArray(data))throw Error('Could not read special events.');
      // Events with no announced end time can never satisfy
      // end_at > now, so fetch them by start instead (from two days
      // ago onward; the draw filters decide what is still current).
      try{
        const since=encodeURIComponent(new Date(Date.now()-172800000).toISOString());
        const extra=await supabaseRead('karaoke_special_events?select=id,venue_id,title,start_at,end_at,host_name,description,status,source_url'
          +'&status=eq.published&end_at=is.null&start_at=gt.'+since+'&order=start_at.asc&limit=250');
        if(Array.isArray(extra)&&extra.length){
          const seen=new Set(data.map(e=>e.id));
          for(const e of extra)if(!seen.has(e.id))data.push(e);
          data.sort((a,b)=>new Date(a.start_at)-new Date(b.start_at));
        }
      }catch(_){/* The end_at query above already returned the rest. */}
      rows=data;loaded=true;draw();
    }catch(error){
      console.warn('Special karaoke events currently unavailable',error);
      if(!loaded){rows=[];draw()}
    }finally{busy=false}
  }
  function buildDetails(){
    if(detailsDialog)return;
    detailsDialog=node('dialog','a2k-special-dialog');
    detailsDialog.id='a2k-special-event-dialog';
    detailsDialog.innerHTML='<div class="a2k-special-shell">'+
      '<div class="a2k-special-status">✦ ONE-TIME KARAOKE EVENT</div>'+
      '<h2 id="a2k-special-detail-title"></h2>'+
      '<p class="a2k-event-datetime" id="a2k-special-detail-datetime"></p>'+
      '<h3 id="a2k-special-detail-venue"></h3>'+
      '<p id="a2k-special-detail-address"></p>'+
      '<p id="a2k-special-detail-host"></p>'+
      '<p id="a2k-special-detail-description"></p>'+
      '<div class="a2k-special-actions">'+
      '<button type="button" id="a2k-special-view-venue">View Venue</button>'+
      '<button type="button" id="a2k-special-share">↗ Share</button>'+
      '<button type="button" id="a2k-special-detail-close">Close</button>'+
      '</div>'+
      '<p class="a2k-special-feedback" id="a2k-special-share-feedback" aria-live="polite"></p></div>';
    document.body.append(detailsDialog);
    byId('a2k-special-detail-close').onclick=()=>detailsDialog.close();
    byId('a2k-special-view-venue').onclick=()=>{
      const place=typeof sampleVenues==='undefined'?null:
        sampleVenues.find(v=>v.databaseId===detailsDialog.dataset.venueId);
      detailsDialog.close();
      if(place)openVenue(place.id);
    };
    byId('a2k-special-share').onclick=async()=>{
      const title=byId('a2k-special-detail-title').textContent.trim();
      const when=byId('a2k-special-detail-datetime').textContent.trim();
      const venueName=byId('a2k-special-detail-venue').textContent.trim();
      const slug=detailsDialog.dataset.venueSlug||'';
      const url=location.origin+(slug?'/#venue/'+encodeURIComponent(slug):'/');
      const text=title+' · '+when+' at '+venueName;
      const feedback=byId('a2k-special-share-feedback');
      if(navigator.share){
        try{await navigator.share({title:title+' — Addicted to Karaoke',text:text,url});}
        catch(error){/* The visitor closed the share sheet. */}
        return;
      }
      try{
        await navigator.clipboard.writeText(text+' — '+url);
        if(feedback)feedback.textContent='Link copied — paste it anywhere to share this event.';
      }catch(error){
        if(feedback)feedback.textContent='Share this link: '+url;
      }
    };
  }
  function openDetails(id){
    const event=rows.find(row=>row.id===id);if(!event)return;
    buildDetails();
    const place=venue(event);
    detailsDialog.dataset.venueId=event.venue_id;
    detailsDialog.dataset.venueSlug=place?(place.shareSlug||place.slug||''):'';
    byId('a2k-special-detail-title').textContent=displayEventTitle(event.title);
    byId('a2k-special-detail-datetime').textContent=dateLine(event);
    byId('a2k-special-detail-venue').textContent=place?.name||'Karaoke venue';
    byId('a2k-special-detail-address').textContent=
      place?[place.address,place.city,place.state||'IA'].filter(Boolean).join(', '):'';
    byId('a2k-special-detail-host').textContent=event.host_name?'Host: '+event.host_name:'Host not listed';
    byId('a2k-special-detail-description').textContent=event.description||'Contact the venue for details.';
    byId('a2k-special-view-venue').hidden=!place;
    byId('a2k-special-share-feedback').textContent='';
    if(!detailsDialog.open)detailsDialog.showModal();
  }
  // Venue-specific one-time nights belong INSIDE Schedule, alongside
  // regular recurring nights. Reuse the same published event rows and date
  // cards shown in Find Karaoke; never make a duplicate event record.
  function makeVenueSection(){
    const panel=byId('content');
    const selected=document.querySelector('#venue-screen .tabs [data-tab="schedule"][aria-selected="true"]');
    if(!panel||!selected)return null;
    let section=byId('a2k-venue-special-events');
    if(section?.parentNode!==panel)section=null;
    if(!section){
      section=node('section','a2k-venue-events');
      section.id='a2k-venue-special-events';section.hidden=true;
      section.append(node('h3','', 'Upcoming Special Events'),node('div','a2k-venue-events-items'));
      panel.append(section);
    }
    return section;
  }
  function renderVenueEvents(){
    const section=makeVenueSection();
    if(!section)return;
    const place=typeof sampleVenues==='undefined'?null:sampleVenues.find(v=>v.id===selectedVenue);
    const list=section.querySelector('.a2k-venue-events-items');list.replaceChildren();
    if(!place?.databaseId){section.hidden=true;return}
    const matches=rows.filter(event=>String(event.venue_id)===String(place.databaseId));
    section.hidden=matches.length===0;
    for(const event of matches){
      const card=makeCard(event);
      card.classList.add('a2k-venue-schedule-event');
      list.append(card);
    }
  }
  function toIso(date,time){
    const dateTime=date+'T'+time+':00';
    const naive=new Date(dateTime+'Z');
    if(Number.isNaN(naive.getTime()))throw Error('Invalid date');
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:TIME_ZONE,timeZoneName:'shortOffset'}).formatToParts(naive);
    const tz=parts.find(p=>p.type==='timeZoneName')?.value||'GMT-6';
    const m=tz.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    const offset=m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0)):-360;
    return new Date(naive.getTime()-offset*60000).toISOString();
  }
  function incrementDate(date){
    const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);
    return d.toISOString().slice(0,10);
  }
  function buildSubmit(){
    if(submitDialog)return;
    submitDialog=node('dialog','a2k-special-dialog');
    submitDialog.id='a2k-special-submit-dialog';
    submitDialog.innerHTML='<form id="a2k-special-form" class="a2k-special-shell">'+
      '<h2>Submit a Special Karaoke Event</h2>'+
      '<p>Guests and members can suggest a one-time event. Every submission is reviewed before appearing publicly.</p>'+
      '<label>Event title<input name="title" required maxlength="180" minlength="5" placeholder="e.g. Holiday Karaoke"></label>'+
      '<label>Venue name<input name="venue_name" required maxlength="150"></label>'+
      '<label>City<input name="city" required maxlength="100"></label>'+
       '<label>State (two-letter code)<input name="state" required minlength="2" maxlength="2" pattern="[A-Za-z]{2}" value="IA" autocapitalize="characters" autocomplete="address-level1"></label>'+
      '<label>Street address (optional)<input name="address" maxlength="220"></label>'+
      '<label>Date<input type="date" name="day" required></label>'+
      '<label>Starts<input type="time" name="start" required></label>'+
      '<label>Ends (if known)<input type="time" name="end"></label>'+
      '<label>KJ or host (optional)<input name="host_name" maxlength="100"></label>'+
      '<label>Event details (optional)<textarea name="notes" maxlength="900"></textarea></label>'+
      '<label>Source link (optional)<input name="source_url" type="url" maxlength="500" placeholder="https://"></label>'+
      '<p>If an event ends after midnight, just select its end time; the next date is automatic.</p>'+
      '<p class="a2k-special-feedback" id="a2k-special-feedback" role="status"></p>'+
      '<div class="a2k-special-actions">'+
      '<button type="submit" id="a2k-special-save">Submit for Review</button>'+
      '<button type="button" id="a2k-special-cancel">Cancel</button>'+
      '</div></form>';
    document.body.append(submitDialog);
    byId('a2k-special-cancel').onclick=()=>submitDialog.close();
    byId('a2k-special-form').addEventListener('submit',submitSuggestion);
  }
  async function submitSuggestion(e){
    e.preventDefault();
    const form=e.currentTarget;
    if(!form.reportValidity())return;
    const data=new FormData(form),day=String(data.get('day')||''),
      start=String(data.get('start')||''),end=String(data.get('end')||''),
      status=byId('a2k-special-feedback'),button=byId('a2k-special-save');
    let start_at,end_at=null;
    try{
      start_at=toIso(day,start);
      if(end)end_at=toIso(end<=start?incrementDate(day):day,end);
    }catch(_){status.textContent='Choose a valid event date and time.';return}
    const payload={
      title:String(data.get('title')||'').trim(),
      venue_name:String(data.get('venue_name')||'').trim(),
      city:String(data.get('city')||'').trim(),state:String(data.get('state')||'').trim().toUpperCase(),
      address:String(data.get('address')||'').trim()||null,
      start_at,end_at,
      host_name:String(data.get('host_name')||'').trim()||null,
      notes:String(data.get('notes')||'').trim(),
      source_url:String(data.get('source_url')||'').trim()||null
    };
    if(!payload.title||payload.venue_name.length<2||payload.city.length<2){
      status.textContent='Please fill in the title, venue, and city.';return;
    }
    if(!US_STATES.some(([code])=>code===payload.state)){
      status.textContent='Enter a valid two-letter U.S. state code.';return;
    }
    if(end_at&&new Date(end_at)-new Date(start_at)>86400000){
      status.textContent='One-time events must be less than 24 hours.';return;
    }
    if(typeof authClient==='undefined'||!authClient){
      status.textContent='Submission is temporarily unavailable.';return;
    }
    button.disabled=true;status.textContent='Submitting…';
    try{
      const result=await authClient.from('karaoke_event_suggestions').insert(payload);
      if(result.error)throw result.error;
      form.reset();
      status.textContent='Thanks! Your event was submitted for approval.';
    }catch(err){
      status.textContent=err?.message||'Could not submit the event. Please try again.';
    }finally{button.disabled=false}
  }
  function init(){
    if(!byId('find-screen')||!byId('find-results'))return;
    createFilter();
    // The existing Schedule button renders its content during the click.
    // Populate the new Schedule-specific event section after that render.
    document.querySelector('#venue-screen .tabs')?.addEventListener('click',event=>{
      if(event.target.closest('[data-tab="schedule"]'))
        queueMicrotask(renderVenueEvents);
    });
    const originalFilter=window.filterVenues;
    if(typeof originalFilter==='function'){
      window.filterVenues=function(){
        const result=originalFilter.apply(this,arguments);
        filterCombined();return result;
      };
    }
    const originalOpen=window.openVenue;
    if(typeof originalOpen==='function'){
      window.openVenue=function(){
        const result=originalOpen.apply(this,arguments);
        renderVenueEvents();return result;
      };
    }
    // Only a visitor action opens discovery. Programmatically filled default
    // states and fresh database loads must not automatically reveal listings.
    const startDiscovery=()=>{
      if(!discoveryStarted){
        discoveryStarted=true;
        window.filterVenues?.();
      }
    };
    byId('venue-search')?.addEventListener('input',()=>{
      if(byId('venue-search')?.value.trim())startDiscovery();
    });
    for(const id of ['region-filter','city-filter','genre-filter','review-filter']){
      byId(id)?.addEventListener('change',startDiscovery);
    }
    byId('a2k-event-filter')?.addEventListener('click',event=>{
      if(event.target.closest('button[data-mode]'))startDiscovery();
    });
    document.addEventListener('a2k-nearby-activated',startDiscovery);
    // Returning to Find Karaoke updates the list after time passes.
    const oldNavigate=window.navigate;
    if(typeof oldNavigate==='function'){
      window.navigate=function(page){
        const result=oldNavigate.apply(this,arguments);
        if(page==='find'){
          if(typeof window.filterVenues==='function')window.filterVenues();
          refresh();
        }
        return result;
      };
    }
    // A dated link can also arrive while the site is already open
    // (address-bar edit, browser back/forward). Plain #find clears it.
    window.addEventListener('hashchange',()=>{
      if(/^#find\//.test(location.hash)){
        const next=parseFindDate(location.hash);
        if(next!==findDate){findDate=next;window.filterVenues?.();}
      }else if(location.hash==='#find'&&findDate){
        findDate=null;window.filterVenues?.();
      }
    });
    // A malformed dated hash (e.g. #find/next-friday) falls back to the
    // normal Find Karaoke page and tidies the address bar.
    if(/^#find\//.test(location.hash)&&!findDate){
      try{history.replaceState(null,'','#find')}catch(e){}
    }
    syncFindDateBar();
    Promise.resolve(window.liveVenueLoadPromise).then(refresh,refresh);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
  window.a2kSpecialEvents={refresh,open:openDetails};
})();