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
  const m=raw.match(/^\/(?:a2k-20\/)?(?:index\.html|find\.html|venue\.html|host\.html|member\.html|management\.html|hosts\/|(?:hosts|venues)\/[a-z0-9][a-z0-9-]{0,249}\/?)?(?:\?[^#]*)?(?:#[a-zA-Z0-9_-]+)?$/);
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

/* One non-security display preference, saved to the account or guest browser. */
const atkLayout=(()=>{
  const key='a2k.layout.guest.v1',field='a2k_layout_v1';
  const valid=v=>v==='cards'||v==='list';
  const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
  const put=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
  const guest=()=>[get(key),get('a2k.discovery.view'),get('a2k.member.favorites.view')].find(valid)||'cards';
  const who=user=>user&&!user.is_anonymous&&typeof user.id==='string'?user.id:null;
  const listeners=new Set();
  let value=guest(),owner,client,ready=false,busy=false,revision=0,message='';
  function emit(){for(const fn of listeners)fn(value,{ready,busy,message,account:!!owner});}
  function subscribe(fn){listeners.add(fn);fn(value,{ready,busy,message,account:!!owner});return()=>listeners.delete(fn);}
  function apply(user){
    const id=who(user);
    if(owner===id&&ready)return;
    const ticket=++revision;owner=id;busy=false;message='';
    if(!id){value=guest();ready=true;emit();return;}
    ready=false;value=valid(user.user_metadata?.[field])?user.user_metadata[field]:'cards';emit();
    // Fetch fresh account metadata rather than relying solely on a cached token.
    setTimeout(async()=>{
      try{
        const {data,error}=await client.auth.getUser();
        if(ticket!==revision)return;
        if(error||who(data?.user)!==id)throw Error('Account unavailable');
        value=valid(data.user.user_metadata?.[field])?data.user.user_metadata[field]:'cards';
      }catch{if(ticket===revision)message='Could not refresh your saved preference.';}
      finally{if(ticket===revision){ready=true;emit();}}
    },0);
  }
  async function choose(next){
    if(!valid(next)||!ready||busy)return;
    if(!owner){value=next;put(key,next);message='Saved in this browser.';emit();return;}
    const id=owner,ticket=revision,previous=value;busy=true;value=next;message='Saving preference…';emit();
    try{
      const {data:session,error:sessionError}=await client.auth.getSession();
      if(ticket!==revision)return;
      if(sessionError||who(session?.session?.user)!==id)throw Error('Account changed');
      const {data,error}=await client.auth.updateUser({data:{[field]:next}});
      if(ticket!==revision)return;
      if(error||who(data?.user)!==id||data.user.user_metadata?.[field]!==next)throw Error('Save not confirmed');
      message='Saved to your account.';
    }catch{if(ticket===revision){value=previous;message='Could not save your preference. Please try again.';}}
    finally{if(ticket===revision){busy=false;emit();}}
  }
  function bind(buttons,read,paint,status){
    subscribe((view,state)=>{
      paint(view);
      for(const b of buttons)b.disabled=!state.ready||state.busy;
      if(status)status.textContent=state.message;
    });
    for(const b of buttons)b.addEventListener('click',()=>void choose(read(b)));
  }
  atkAccountClient().then(async c=>{
    client=c;let starting=true,received=false,latest;
    c.auth.onAuthStateChange((event,session)=>{
      if(starting){received=true;latest=session;return;}
      if(who(session?.user)!==owner){apply(session?.user);return;}
      if(event==='USER_UPDATED'&&ready&&!busy&&owner){
        const next=session?.user?.user_metadata?.[field];
        if(valid(next)){value=next;message='';emit();}
      }
    });
    const {data,error}=await c.auth.getSession();starting=false;
    if(error)throw error;
    apply((received?latest:data.session)?.user);
  }).catch(()=>{if(owner===undefined){owner=null;ready=true;value=guest();message='Account unavailable; using browser preference.';emit();}});
  window.addEventListener('storage',e=>{if(!owner&&ready&&e.key===key){value=guest();emit();}});
  return {subscribe,choose,bind};
})();
