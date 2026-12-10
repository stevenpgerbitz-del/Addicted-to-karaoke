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
  return name ? name.trim().replace(/\s+/g,' ').slice(0,50) : 'My Profile';
}
(function initAccountNav(){
  const link=document.getElementById('nav-account');
  if(!link)return;
  let signedIn=false, revision=0;
  function paint(session){
    signedIn=Boolean(session?.user&&!session.user.is_anonymous);
    const label=accountNavLabel(session);
    link.querySelector('span').textContent=label;
    link.setAttribute('aria-label',signedIn?'My Profile — '+label:'Sign In');
    link.title=signedIn?'My Profile':'Sign In';
  }
  link.addEventListener('click',()=>{
    // Until native 2.0 auth is implemented, preserve the verified venue return flow.
    try {
      if(!signedIn&&location.pathname==='/a2k-20/venue.html')
        sessionStorage.setItem('atk-signin-return-v1',JSON.stringify({url:location.pathname+location.search+location.hash,createdAt:Date.now()}));
      else sessionStorage.removeItem('atk-signin-return-v1');
    }catch{}
  });
  atkAccountClient().then(async client=>{
    const ticket=revision;
    client.auth.onAuthStateChange((event,session)=>{revision++;paint(session)});
    const {data,error}=await client.auth.getSession();
    if(!error&&ticket===revision)paint(data.session);
  }).catch(()=>{/* The ordinary sign-in link remains available. */});
})();
