import { renderDailyGraphics } from "./daily-graphics.mjs";

let enginePromise: Promise<any> | undefined;
async function bytes(url: string) {
 const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error("Image dependency unavailable");
 return new Uint8Array(await r.arrayBuffer());
}
async function engine(){
 if(!enginePromise)enginePromise=(async()=>{
   const lib=await import("npm:@resvg/resvg-wasm@2.6.2");
   const root="https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/";
   const [wasm,regular,bold,serif]=await Promise.all([
    bytes("https://cdn.jsdelivr.net/npm/@resvg/resvg-wasm@2.6.2/index_bg.wasm"),
    bytes(root+"DejaVuSans.ttf"),bytes(root+"DejaVuSans-Bold.ttf"),bytes(root+"DejaVuSerif-Bold.ttf")
   ]);
   await lib.initWasm(wasm);
   return {Resvg:lib.Resvg,fonts:[regular,bold,serif]};
 })();
 return await enginePromise;
}
let brandPromise:Promise<any>|undefined;
async function jpegData(url:string){
 try{
  const r=await fetch(url,{redirect:"follow",signal:AbortSignal.timeout(6500),headers:{"User-Agent":"AddictedToKaraoke daily poster / addictedtokaraoke.com"}});
  if(!r.ok)return "";
  const b=new Uint8Array(await r.arrayBuffer());
  if(b.length>1500000||b[0]!==255||b[1]!==216)return "";
  let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));
  return "data:image/jpeg;base64,"+btoa(s);
 }catch{return "";}
}
export function brandAssets(){
 if(!brandPromise)brandPromise=Promise.all([
  jpegData("https://raw.githubusercontent.com/stevenpgerbitz-del/Addicted-to-karaoke/e7ca1e5d2c94fa9b209e9043ab7fda260a048357/a2k-20/assets/logo.jpg"),
  jpegData("https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/A_microphone_stands_ready_on_a_stand%2C_awaiting_use_during_an_evening_event.jpg/500px-A_microphone_stands_ready_on_a_stand%2C_awaiting_use_during_an_evening_event.jpg")
 ]).then(([logo,photo])=>({logo,photo}));
 return brandPromise;
}
export async function makeGraphics(job:any,mode:string) {
 if(!Array.isArray(job.items)||job.items.length===0||job.items.length>180)throw new Error("Invalid image batch");
 const actualCount=mode==="lineup"?new Set(job.items.map((x:any)=>x.venue_id)).size:job.items.length;
 if(actualCount!==Number(job.count))throw new Error("Image count mismatch");
 const pages=renderDailyGraphics({date:job.date,mode,items:job.items,brand:await brandAssets()});
 if(!pages.length||pages.length>10)throw new Error("Too many photo pages");
 const {Resvg,fonts}=await engine();
 return pages.map((svg:string)=>{
  const renderer=new Resvg(svg,{fitTo:{mode:"width",value:1080},font:{fontBuffers:fonts,loadSystemFonts:false,defaultFontFamily:"DejaVu Sans",sansSerifFamily:"DejaVu Sans",serifFamily:"DejaVu Serif"}});
  const image=renderer.render();
  try{
   const data=new Uint8Array(image.asPng());
   if(data.length<1000||data[0]!==137||data[1]!==80||data[2]!==78||data[3]!==71)throw new Error("Invalid PNG output");
   return data;
  }finally{image.free?.();renderer.free?.();}
 });
}
