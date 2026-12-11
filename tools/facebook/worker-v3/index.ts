import { makeGraphics, brandAssets } from "./png-graphics.ts";
const PAGE="1450202341514527";
const GRAPH="https://graph.facebook.com/v27.0";
const project=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const token=Deno.env.get("FACEBOOK_PAGE_ACCESS_TOKEN")?.trim()||"";
const dbHeaders={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
function reply(body:unknown,status=200){return Response.json(body,{status,headers:{"Cache-Control":"no-store"}})}
async function rpc(name:string,body:unknown){
 const r=await fetch(project+"/rest/v1/rpc/"+name,{method:"POST",headers:dbHeaders,body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error("Database RPC failed");
 return await r.json();
}
async function finish(mode:string,date:string,state:string,postId:string|null,note:string|null){if(await rpc(mode==="lineup"?"a2k_facebook_lineup_finish":"a2k_facebook_daily_finish",{p_date:date,p_state:state,p_post_id:postId,p_note:note})!==true)throw new Error("Daily result not recorded");}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return reply({ok:false},405);
 const secret=req.headers.get("x-a2k-worker-key");
 if(!secret||secret.length!==64||!key||!project)return reply({ok:false},403);
 try{if(await rpc("a2k_facebook_authorize_worker",{p_key:secret})!==true)return reply({ok:false},403);}catch{return reply({ok:false,error:"Worker authorization unavailable"},503);}
 if(!token)return reply({ok:false,error:"Page token missing"},503);
 let identity:any;
 try{const r=await fetch(GRAPH+"/me?fields=id,name",{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(10000)});identity=await r.json();if(!r.ok||String(identity.id)!==PAGE)return reply({ok:false,error:"Facebook identity check failed",meta_code:identity.error?.code??null},502);}
 catch{return reply({ok:false,error:"Facebook connection unavailable"},502);}
 let mode="",input:any;try{input=await req.json();mode=input.mode||"";}catch{return reply({ok:false},400);}
 if(mode==="graphics_test"){
  try{
   const testMode=input.test_mode==="additions"?"additions":"lineup";
   const images=await makeGraphics(input.job,testMode);
   const assets=await brandAssets();
   return reply({ok:true,mode:"graphics_test",template:"vintage-cards-v5",logo_loaded:!!assets.logo,photo_loaded:!!assets.photo,pages:images.length,bytes:images.map(x=>x.length),public_post:false});
  }catch(e){return reply({ok:false,error:"Graphics rendering failed",detail:String(e).slice(0,180)},422);}
 }
 if(mode==="health")return reply({ok:true,page_id:PAGE,page_name:identity.name,mode:"read-only"});
 if(mode!=="additions"&&mode!=="lineup")return reply({ok:false},400);
 let job:any;
 try{job=await rpc(mode==="lineup"?"a2k_facebook_lineup_claim":"a2k_facebook_daily_claim",{});}catch{return reply({ok:false,error:"Claim failed"},503);}
 if(!job)return reply({ok:true,result:"No pending announcements"});
 let msg:string;
 try{msg=job.message;if(typeof msg!=="string"||!msg.trim())throw new Error("Empty batch");}catch{await finish(mode,job.date,"failed",null,"Unable to format announcement");return reply({ok:false,error:"Formatting failed"},422);}
 let images:Uint8Array[]=[];let fallback=false;
 try{images=await makeGraphics(job,mode);}catch(e){fallback=true;console.warn("Daily image preflight failed; preserving text-only delivery",String(e).slice(0,150));}
 const postBody=new URLSearchParams({message:msg,published:"true"});
 // Upload unpublished photos first. Never fall back/retry after any Meta write has started.
 try{
  for(let i=0;i<images.length;i++){
   const form=new FormData();form.append("published","false");
   form.append("source",new Blob([images[i]],{type:"image/png"}),"karaoke-"+job.date+"-"+(i+1)+".png");
   const upload=await fetch(GRAPH+"/"+PAGE+"/photos",{method:"POST",headers:{Authorization:"Bearer "+token},body:form,redirect:"error",signal:AbortSignal.timeout(15000)});
   const photo=await upload.json();
   if(!upload.ok||typeof photo.id!=="string"||!/^\d+$/.test(photo.id)){
    await finish(mode,job.date,upload.status>=500||upload.ok?"uncertain":"failed",null,"Unpublished photo upload not confirmed; review before retry");
    return reply({ok:false,error:"Photo upload failed",meta_code:photo.error?.code??null},502);
   }
   postBody.append("attached_media["+i+"]",JSON.stringify({media_fbid:photo.id}));
  }
 }catch{await finish(mode,job.date,"uncertain",null,"Photo upload interrupted; verify Facebook before retry");return reply({ok:false,error:"Photo upload uncertain"},502);}
 let response:Response,data:any;
 try{
  response=await fetch(GRAPH+"/"+PAGE+"/feed",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/x-www-form-urlencoded"},body:postBody,redirect:"error",signal:AbortSignal.timeout(15000)});
  data=await response.json();
 }catch{await finish(mode,job.date,"uncertain",null,"Network or response failure; check Facebook before retry");return reply({ok:false,error:"Delivery uncertain"},502);}
 if(!response.ok||!data.id){
  const code=typeof data.error?.code==="number"?data.error.code:null;
  await finish(mode,job.date,response.status>=500||response.ok?"uncertain":"failed",null,"Meta response "+response.status+(code?" code "+code:""));
  return reply({ok:false,error:"Facebook did not confirm publication",meta_code:code},502);
 }
 await finish(mode,job.date,"posted",String(data.id),fallback?"Image preflight failed; text-only post":("Graphics attached: "+images.length));
 return reply({ok:true,post_id:String(data.id),date:job.date,graphics:images.length,text_fallback:fallback});
});