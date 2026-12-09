// Signed-in member intake. Identity verified by Auth server; never log JWT, token or payload.
const origin="https://addictedtokaraoke.com";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type, authorization","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const reply=(status:number,code:string,extra:Record<string,unknown>={})=>new Response(JSON.stringify({status:code,...extra}),{status,headers});
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const digest=async (value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin")!==origin)return reply(403,"origin_not_allowed");
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,"method_not_allowed");
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415,"invalid_content");
 const secret=Deno.env.get("TURNSTILE_SECRET_KEY"),url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!secret||!url||!key)return reply(503,"submission_unavailable");
 let data;
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,"invalid_request");
  const decoder=new TextDecoder();let body="",bytes=0;
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>18000){await reader.cancel();return reply(413,"invalid_request")}body+=decoder.decode(value,{stream:true})}
  body+=decoder.decode();data=JSON.parse(body);
 }catch{return reply(400,"invalid_request")}
 if(!data||Object.keys(data).length!==3||!uuid(data.request_id)||typeof data.token!=="string"||!data.token.trim()||data.token.length>2048||!data.review||typeof data.review!=="object"||Array.isArray(data.review))return reply(400,"invalid_request");
 try{
  const bearer=req.headers.get("authorization");
  if(!bearer||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8192)return reply(401,"sign_in_required");
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:bearer},signal:AbortSignal.timeout(10000)});
  if(!auth.ok)return reply(auth.status===401||auth.status===403?401:503,auth.status===401||auth.status===403?"sign_in_required":"submission_unavailable");
  const user=await auth.json();
  if(!uuid(user.id)||user.is_anonymous===true||user.role!=="authenticated")return reply(401,"sign_in_required");
  const response=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret,response:data.token}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)return reply(503,"verification_unavailable");
  const result=await response.json();
  if(result.success!==true||result.hostname!=="addictedtokaraoke.com"||result.action!=="review_submit")return reply(403,"verification_failed");
  const db=await fetch(url+"/rest/v1/rpc/atk_submit_member_v1",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({p_request:data.review,p_request_id:data.request_id,p_member_id:user.id,p_token_hash:await digest(data.token)}),signal:AbortSignal.timeout(15000)});
  const saved=await db.json();
  if(!db.ok){
   if(saved.code==="42501")return reply(403,"member_not_eligible");
   if(saved.code==="55000")return reply(503,"submission_unavailable");
   if(saved.code==="P0001")return reply(429,"review_limit");
   if(saved.code==="23505")return reply(409,"duplicate_or_conflict");
   if(["22023","22007","22008","22P02","23514"].includes(saved.code))return reply(400,"invalid_review");
   return reply(503,"submission_unavailable");
  }
  if(saved.status==="suspended")return reply(403,"member_suspended");
  if(saved.status!=="received"||!uuid(saved.review_id))return reply(503,"submission_unavailable");
  // Optional personalization must never turn an already successful save into an error.
  let displayName:string|null=null;
  try{
   const query=new URLSearchParams({select:"display_name",id:"eq."+saved.review_id,reviewer_id:"eq."+user.id,limit:"1"});
   const nameResponse=await fetch(url+"/rest/v1/reviews?"+query.toString(),{headers:{apikey:key,Authorization:"Bearer "+key},signal:AbortSignal.timeout(3000)});
   if(nameResponse.ok){
    const rows=await nameResponse.json();
    const name=rows?.[0]?.display_name;
    if(typeof name==="string"&&name.trim())displayName=name.trim();
   }
  }catch{/* A generic thank-you still confirms the committed review. */}
  return reply(200,"received",{review_id:saved.review_id,...(displayName?{display_name:displayName}:{})});
 }catch{return reply(503,"submission_unavailable")}
});
