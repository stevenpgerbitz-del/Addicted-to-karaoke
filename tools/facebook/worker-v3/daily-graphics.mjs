// Vintage card poster v5. Pure SVG layout; photo is illustrative, never a venue photo.
export function renderDailyGraphics({date,mode="lineup",items,brand={}}){
 const states={IA:"Iowa",IL:"Illinois",IN:"Indiana",MI:"Michigan",MN:"Minnesota",NE:"Nebraska",WI:"Wisconsin"};
 const clean=s=>String(s??"").replace(/[\u0000-\u001f\u007f]/g," ").trim();
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
 const time=s=>{if(s==="close")return "Close";if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s??""))return "";if(s==="00:00")return "Midnight";if(s==="12:00")return "Noon";const [h,m]=s.split(":").map(Number);return (h%12||12)+(m?":"+String(m).padStart(2,"0"):"")+(h<12?" AM":" PM");};
 const wrap=(s,max)=>{const lines=[];let line="";for(const w of clean(s).split(/\s+/)){if(!w)continue;const pieces=w.match(new RegExp(".{1,"+max+"}","gu"))||[];for(const p of pieces){if(line&&(line+" "+p).length>max){lines.push(line);line="";}line+=(line?" ":"")+p;}}if(line)lines.push(line);return lines;};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(items)||!["lineup","additions"].includes(mode))throw Error("Invalid graphic input");
 const d=new Date(date+"T12:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)throw Error("Invalid date");
 if(!items.length)return [];
 const all=items.map(x=>{if(!states[x.state]||!clean(x.name)||!clean(x.city))throw Error("Invalid venue");return {...x,name:clean(x.name),city:clean(x.city)};}).sort((a,b)=>a.state.localeCompare(b.state)||a.city.localeCompare(b.city)||a.name.localeCompare(b.name)||String(a.id??"").localeCompare(String(b.id??"")));
 const venues=new Set(all.map(x=>x.venue_id??x.state+"|"+x.city+"|"+x.name)).size,cities=new Set(all.map(x=>x.state+"|"+x.city)).size,regions=new Set(all.map(x=>x.state)).size;
 const cards=all.map(x=>{
 const lines=[...wrap(x.city+", "+states[x.state],29).map(s=>[s,24,"#a83532",700]),...wrap(x.name,25).map(s=>[s,29,"#211715",700])];
 if(x.title)lines.push(...wrap(x.title,31).map(s=>[s,23,"#49372e",500]));
 if(x.event_date)lines.push(...wrap(x.event_date,31).map(s=>[s,23,"#49372e",500]));
 const start=time(x.start),end=time(x.end);const hours=start?(end?start+" – "+end:"Starts "+start):"See website";
 lines.push([hours,25,"#fff0d6",700]);
 return {lines,height:Math.max(154,16+lines.reduce((n,l)=>n+l[1]+7,0)+13)};
 });
 const pages=[];let page=[],used=0;const max=880;
 for(let i=0;i<cards.length;i+=2){const pair=cards.slice(i,i+2),h=Math.max(...pair.map(c=>c.height));if(h>max)throw Error("Single listing exceeds page");if(used+h>max&&page.length){pages.push(page);page=[];used=0;}page.push({pair,h,y:used});used+=h+12;}
 if(page.length)pages.push(page);
 const dateLabel=new Intl.DateTimeFormat("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(d);
 const txt=(x,y,s,size,fill="#f7e7c7",weight=700,anchor="start",family="DejaVu Sans")=>`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
 const valid=s=>typeof s==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
 return pages.map((rows,i)=>{
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#310c0e"/><stop offset=".32" stop-color="#120c0b"/><stop offset="1" stop-color="#240b0c"/></linearGradient><radialGradient id="glow"><stop stop-color="#d05432" stop-opacity=".55"/><stop offset="1" stop-color="#d05432" stop-opacity="0"/></radialGradient><linearGradient id="fade"><stop stop-color="#170a09"/><stop offset="1" stop-color="#170a09" stop-opacity=".15"/></linearGradient><clipPath id="hero"><rect x="20" y="20" width="1040" height="300" rx="26"/></clipPath><clipPath id="logo"><circle cx="175" cy="160" r="130"/></clipPath></defs><rect width="1080" height="1350" fill="url(#bg)"/><g clip-path="url(#hero)"><rect x="20" y="20" width="1040" height="300" fill="#170a09"/><ellipse cx="880" cy="80" rx="400" ry="320" fill="url(#glow)"/>`;
 if(valid(brand.photo))svg+=`<image x="702" y="20" width="358" height="300" preserveAspectRatio="xMidYMid slice" xlink:href="${brand.photo}"/><rect x="702" y="20" width="358" height="300" fill="#3b0c0b" opacity=".52"/><rect x="620" y="20" width="440" height="300" fill="url(#fade)"/>`;
 svg+=`<path d="M760 20 L985 320 H685 Z M1010 20 L900 320 H1060 Z" fill="#e4ac69" opacity=".075"/></g><rect x="20" y="20" width="1040" height="300" rx="26" fill="none" stroke="#c68c58" stroke-width="2"/><circle cx="175" cy="160" r="134" fill="#100909" stroke="#e0ba82" stroke-width="3"/>`;
 if(valid(brand.logo))svg+=`<image x="45" y="30" width="260" height="260" clip-path="url(#logo)" xlink:href="${brand.logo}"/>`;
 else svg+=txt(175,140,"Addicted to",27,"#f7e7c7",700,"middle","DejaVu Serif")+txt(175,181,"Karaoke",36,"#f7e7c7",700,"middle","DejaVu Serif");
 svg+=txt(337,72,mode==="lineup"?"TONIGHT'S":"JUST ADDED",37,"#f1c384",700)+txt(337,137,mode==="lineup"?"KARAOKE":"NEW KARAOKE",58,"#fff0d6",700,"start","DejaVu Serif")+txt(337,195,mode==="lineup"?"LINEUP":"LISTINGS",52,"#fff0d6",700,"start","DejaVu Serif")+txt(337,240,dateLabel,27,"#fff0d6",700)+txt(337,278,mode==="lineup"?`${venues} venues  •  ${cities} cities  •  ${regions} states`:`${all.length} new listings  •  ${regions} states`,25,"#f1c384",700);
 svg+=`<path d="M40 340 H1040" stroke="#c68c58" stroke-width="2"/>`;
 for(const row of rows)row.pair.forEach((c,j)=>{
 const x=40+j*510,y=354+row.y,w=490,h=row.h;
 svg+=`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="17" fill="#f5e6c9" stroke="#c49b72" stroke-width="2"/><rect x="${x}" y="${y+14}" width="7" height="${h-28}" rx="3.5" fill="#a83532"/>`;
 let cy=y+16;
 c.lines.forEach((l,k)=>{const [s,fs,color,weight]=l;if(k===c.lines.length-1){svg+=`<rect x="${x+17}" y="${y+h-45}" width="${w-34}" height="34" rx="8" fill="#9c2929"/>`+txt(x+w/2,y+h-20,s,fs,color,weight,"middle");}else{cy+=fs;svg+=txt(x+24,cy,s,fs,color,weight);cy+=7;}});
 });
 svg+=`<path d="M40 1243 H1040" stroke="#c68c58" stroke-width="2"/>`+txt(540,1281,"AddictedToKaraoke.com",35,"#fff0d6",700,"middle")+txt(540,1310,`Page ${i+1} of ${pages.length}  •  All times local`,22,"#f1c384",500,"middle");
 if(valid(brand.photo))svg+=txt(540,1333,"Illustrative mic photo: Shixart1985 / Nenad Stojković • CC BY 2.0 • cropped/tinted • creativecommons.org/licenses/by/2.0",15,"#e1c7a4",500,"middle");
 return svg+"</svg>";
 });
}
