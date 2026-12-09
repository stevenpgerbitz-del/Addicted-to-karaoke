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
export async function makeGraphics(job:any,mode:string) {
 if(!Array.isArray(job.items)||job.items.length===0||job.items.length>180)throw new Error("Invalid image batch");
 const actualCount=mode==="lineup"?new Set(job.items.map((x:any)=>x.venue_id)).size:job.items.length;
 if(actualCount!==Number(job.count))throw new Error("Image count mismatch");
 const pages=renderDailyGraphics({date:job.date,mode,items:job.items});
 if(!pages.length||pages.length>10)throw new Error("Too many photo pages");
 const {Resvg,fonts}=await engine();
 return pages.map((svg:string)=>{
  const renderer=new Resvg(svg,{fitTo:{mode:"width",value:864},font:{fontBuffers:fonts,loadSystemFonts:false,defaultFontFamily:"DejaVu Sans",sansSerifFamily:"DejaVu Sans",serifFamily:"DejaVu Serif"}});
  const image=renderer.render();
  try{
   const data=new Uint8Array(image.asPng());
   if(data.length<1000||data[0]!==137||data[1]!==80||data[2]!==78||data[3]!==71)throw new Error("Invalid PNG output");
   return data;
  }finally{image.free?.();renderer.free?.();}
 });
}
