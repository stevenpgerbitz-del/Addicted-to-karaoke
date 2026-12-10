'use strict';

// One shared browser auth client per page; the legacy and 2.0 sites share the session.
let atkAccountClientPromise;
function atkAccountClient() {
  if (!atkAccountClientPromise) atkAccountClientPromise = (async () => {
    if (!window.supabase?.createClient) await new Promise((resolve,reject) => {
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
      script.async=true; script.onload=resolve; script.onerror=reject; document.head.append(script);
    });
    return window.supabase.createClient(new URL(publicApi).origin,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  })();
  return atkAccountClientPromise;
}
function accountNavLabel(session) {
  const user=session?.user;
  if(!user||user.is_anonymous) return 'Sign In';
  const name=[user.user_metadata?.display_name,user.user_metadata?.full_name].find(value=>typeof value==='string'&&value.trim());
  return name ? name.trim().replace(/\s+/g,' ').slice(0,50) : 'My Account';
}
// Preserve a safe same-site page, never a credential-bearing fragment.
function atkSafeReturn(raw){
  if(typeof raw!=='string'||raw.length>4096||/[\r\n\\]/.test(raw))return null;
  const m=raw.match(/^\/a2k-20\/(?:index\.html|find\.html|venue\.html|host\.html|member\.html|management\.html|hosts\/|(?:hosts|venues)\/[a-z0-9][a-z0-9-]{0,249}\/?)?(?:\?[^#]*)?(?:#[a-zA-Z0-9_-]+)?$/);
  return m&&m[0]===raw?raw:null;
}
function atkRememberReturn(){
  try {
    const url=atkSafeReturn(location.pathname+location.search+location.hash);
    if(url)sessionStorage.setItem('atk-signin-return-v1',JSON.stringify({url,createdAt:Date.now()}));
    else sessionStorage.removeItem('atk-signin-return-v1');
  }catch{}
}
function atkTakeReturn(storage,now){
  try {
    const item=JSON.parse(storage.getItem('atk-signin-return-v1')||'null');
    storage.removeItem('atk-signin-return-v1');
    if(!item||!Number.isFinite(item.createdAt)||now-item.createdAt<0||now-item.createdAt>1800000)return null;
    return atkSafeReturn(item.url);
  }catch{return null}
}

(function initAccountNav(){
  const link=document.getElementById('nav-account');
  if(!link)return;
  let signedIn=false, revision=0;
  function paint(session){
    signedIn=Boolean(session?.user&&!session.user.is_anonymous);
    const label=accountNavLabel(session);
    link.querySelector('span').textContent=label;
    link.setAttribute('aria-label',signedIn?'My Account — '+label:'Sign In');
    link.title=signedIn?'My Account':'Sign In';
    link.href=atkPreviewRoot+(signedIn?'member.html':'signin.html');
  }
  link.addEventListener('click',()=>{if(!signedIn&&!location.pathname.endsWith('/signin.html'))atkRememberReturn()});
  atkAccountClient().then(async client=>{
    const ticket=revision;
    client.auth.onAuthStateChange((event,session)=>{revision++;paint(session)});
    const {data,error}=await client.auth.getSession();
    if(!error&&ticket===revision)paint(data.session);
  }).catch(()=>{/* The ordinary sign-in link remains available. */});
})();
