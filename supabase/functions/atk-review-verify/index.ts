// Turnstile verification-only preview. No database credentials, reads or writes.
const origin = "https://addictedtokaraoke.com";
const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const reply=(status:number,code:string)=>new Response(JSON.stringify({status:code}),{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin")!==origin)return reply(403,"origin_not_allowed");
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,"method_not_allowed");
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415,"invalid_content");
 const secret=Deno.env.get("TURNSTILE_SECRET_KEY");
 if(!secret)return reply(503,"verification_unavailable");
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,"invalid_request");
  const decoder=new TextDecoder();let body="",bytes=0;
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();return reply(413,"invalid_request")}body+=decoder.decode(value,{stream:true})}
  body+=decoder.decode();
  const data=JSON.parse(body);
  if(!data||Object.keys(data).length!==1||typeof data.token!=="string"||!data.token.trim()||data.token.length>2048)return reply(400,"invalid_request");
  const response=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret,response:data.token}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)return reply(503,"verification_unavailable");
  const result=await response.json();
  if(result.success!==true||result.hostname!=="addictedtokaraoke.com"||result.action!=="review_submit")return reply(403,"verification_failed");
  return reply(200,"verified_preview");
 }catch{return reply(400,"verification_failed")}
});
