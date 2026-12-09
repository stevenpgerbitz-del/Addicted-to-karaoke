// Pure SVG layout generator. No network, secrets, or third-party dependencies.
// Render each returned SVG to PNG before attaching to Facebook.
const STATES={IA:"Iowa",IL:"Illinois",IN:"Indiana",MI:"Michigan",MN:"Minnesota",NE:"Nebraska",WI:"Wisconsin"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const clean=s=>String(s??"").replace(/[\u0000-\u001f\u007f]/g," ").trim();
const time=s=>{if(s==="close")return "Close";if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s??""))return "";if(s==="00:00")return "Midnight";if(s==="12:00")return "Noon";const [h,m]=s.split(":").map(Number);return (h%12||12)+(m?":"+String(m).padStart(2,"0"):"")+(h<12?" AM":" PM");};
function wrap(s,max=39){const out=[];let line="";for(const word of clean(s).split(/\s+/)){if(!word)continue;if(line&&(line+" "+word).length>max){out.push(line);line="";}if(word.length>max){if(line){out.push(line);line="";}for(let i=0;i<word.length;i+=max)out.push(word.slice(i,i+max));}else line+=(line?" ":"")+word;}if(line)out.push(line);return out;}
export function renderDailyGraphics({date,mode="lineup",items}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(items)||!["lineup","additions"].includes(mode))throw new Error("Invalid graphic input");
 const d=new Date(date+"T12:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)throw new Error("Invalid date");
 if(!items.length)return [];
 const all=items.map(x=>{const state=STATES[x.state];if(!state||!clean(x.name)||!clean(x.city))throw new Error("Invalid venue");return {...x,stateName:state,name:clean(x.name),city:clean(x.city)};}).sort((a,b)=>a.state.localeCompare(b.state)||a.city.localeCompare(b.city)||a.name.localeCompare(b.name)||String(a.id??"").localeCompare(String(b.id??"")));
 const venueCount=new Set(all.map(x=>x.venue_id??x.state+"|"+x.city+"|"+x.name)).size, cityCount=new Set(all.map(x=>x.state+"|"+x.city)).size,stateCount=new Set(all.map(x=>x.state)).size;
 const dateLabel=new Intl.DateTimeFormat("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(d);
 const pages=[];let rows=[],y=0,lastState="",lastCity="";
 function flush(){if(rows.length)pages.push(rows);rows=[];y=0;lastState="";lastCity="";}
 function push(kind,lines,height){rows.push({kind,lines,y,height});y+=height;}
 for(const x of all){
  const names=wrap(x.name,28),event=wrap(x.title??"",35),start=time(x.start),end=time(x.end);
  const hours=start?(end?start+" – "+end:"Starts "+start):"";
  const compact=mode==="lineup"&&!event.length&&!x.event_date;
  const details=[...event,...(x.event_date?[clean(x.event_date)]:[]),...(!compact&&hours?[hours]:[])];
  const h=compact?names.length*37+12:names.length*43+details.length*35+18;
  if(h+102>900)throw new Error("Single listing exceeds page capacity");
  let extra=(x.state!==lastState?64:0)+(x.state!==lastState||x.city!==lastCity?38:0);
  if(y+extra+h>900)flush();
  if(x.state!==lastState){push("state",[x.stateName.toUpperCase()],64);lastState=x.state;lastCity="";}
  if(x.city!==lastCity){push("city",[x.city],38);lastCity=x.city;}
  push("venue",names.concat(details),h);rows[rows.length-1].nameLines=names.length;rows[rows.length-1].compact=compact;rows[rows.length-1].hours=hours;
 }
 flush();
 const text=(x,y,s,size,fill="#211a16",weight=700,anchor="start",family="DejaVu Sans")=>'<text x="'+x+'" y="'+y+'" font-family="'+family+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'" text-anchor="'+anchor+'">'+esc(s)+'</text>';
 return pages.map((page,i)=>{
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#171311"/><rect x="19" y="19" width="1042" height="1312" rx="22" fill="none" stroke="#bb3b36" stroke-width="3"/>';
  // Original vector microphone, no external assets.
  svg+='<g transform="translate(65 46) rotate(-13 54 80)"><rect x="14" y="0" width="90" height="129" rx="43" fill="#d8d1c6" stroke="#f7e8ca" stroke-width="4"/><g stroke="#302823" stroke-width="7" stroke-linecap="round"><path d="M32 24h54M25 40h68M24 56h70M24 72h70M26 88h66M33 104h52"/></g><path d="M59 130v44m-34 0h68" stroke="#d8d1c6" stroke-width="10" stroke-linecap="round" fill="none"/></g>';
  svg+=text(600,82,"Addicted to",52,"#f6e6c5",700,"middle","DejaVu Serif")+text(600,149,"Karaoke",76,"#f6e6c5",700,"middle","DejaVu Serif");
  svg+='<rect x="55" y="179" width="970" height="64" rx="9" fill="#9d2528"/>'+text(540,224,mode==="lineup"?"TONIGHT’S KARAOKE LINEUP":"WHAT’S NEW AT ADDICTED TO KARAOKE",mode==="lineup"?36:28,"#fff0d4",800,"middle");
  svg+=text(540,281,dateLabel,34,"#f6e6c5",700,"middle");
  const stats=mode==="lineup"?venueCount+" venue"+(venueCount===1?"":"s")+"  •  "+cityCount+" cit"+(cityCount===1?"y":"ies")+"  •  "+stateCount+" state"+(stateCount===1?"":"s"):all.length+" new listing"+(all.length===1?"":"s")+"  •  "+stateCount+" state"+(stateCount===1?"":"s");
  svg+=text(540,320,stats,29,"#f6e6c5",600,"middle");
  svg+='<rect x="48" y="342" width="984" height="906" rx="15" fill="#f6e6c5"/>';
  for(const r of page){const yy=345+r.y;if(r.kind==="state"){svg+='<rect x="62" y="'+(yy+4)+'" width="956" height="54" rx="10" fill="#9d2528"/>'+text(540,yy+44,r.lines[0],38,"#fff0d4",800,"middle","DejaVu Serif");}
   else if(r.kind==="city"){svg+=text(86,yy+31,r.lines[0],31,"#5c2825",700);}
   else if(r.compact){r.lines.forEach((line,j)=>{svg+=text(98,yy+32+j*37,(j===0?"• ":"")+line,30,"#211a16",700);});svg+=text(997,yy+32,r.hours||"See website",26,"#63453a",600,"end");}
   else{r.lines.forEach((line,j)=>{const primary=j<r.nameLines;const offset=primary?j*43:r.nameLines*43+(j-r.nameLines)*35;svg+=text(98,yy+34+offset,(j===0?"• ":"")+line,primary?35:28,primary?"#211a16":"#63453a",primary?700:500);});}
  }
  svg+=text(540,1283,"AddictedToKaraoke.com",35,"#f6e6c5",800,"middle")+text(540,1312,pages.length>1?"Page "+(i+1)+" of "+pages.length+"  •  All times local":"All times local  •  Built for singers, powered by KJs.",22,"#f6e6c5",500,"middle")+"</svg>";
  return svg;
 });
}
