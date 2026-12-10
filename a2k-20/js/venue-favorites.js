'use strict';

// Reuse the legacy site's Supabase session and its RLS-protected favorite table.
// The anonymous count endpoint exposes only a scalar for published venues.
function initVenueFavorites(venue) {
  const button = document.getElementById('venue-favorite');
  const count = document.getElementById('venue-favorite-count');
  const message = document.getElementById('venue-favorite-message');
  if (!button || !count || !message) return;
  let client, user = null, saved = false, ready = false, busy = false, revision = 0, countRevision = 0;
  const inform = value => { message.textContent = value; message.hidden = !value; };
  const paint = () => {
    button.setAttribute('aria-pressed', String(saved));
    button.querySelector('span').textContent = saved ? 'Favorited' : 'Favorite';
    button.disabled = !ready || busy;
  };
  async function refreshCount() {
    const ticket = ++countRevision;
    try {
      const response = await fetch(publicApi + 'rpc/atk_public_venue_favorite_count?' + new URLSearchParams({p_venue_id:venue.id}), {
        headers:{apikey:publicKey,Accept:'application/json'}, credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(15000)
      });
      if (!response.ok) throw Error('Count unavailable');
      const n = await response.json();
      if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid count');
      if(ticket===countRevision) count.textContent = 'Favorited by ' + n + (n===1?' member':' members');
    } catch { if(ticket===countRevision) count.textContent = 'Favorite count unavailable'; }
  }
  async function refreshState(session) {
    const ticket = ++revision;
    user = session?.user && !session.user.is_anonymous ? session.user : null;
    saved = false; ready = false; paint();
    if (!user) { ready = true; paint(); return; }
    const id = user.id;
    try {
      const {data,error} = await client.from('venue_favorites').select('venue_id').eq('user_id',id).eq('venue_id',venue.id).maybeSingle();
      if(error) throw error;
      if(ticket!==revision) return;
      saved = Boolean(data); ready = true; inform('');
    } catch { if(ticket===revision) inform('Could not load your favorites. Refresh to try again.'); }
    if(ticket===revision) paint();
  }
  button.addEventListener('click',async () => {
    if(!ready || busy) return;
    if(!user) {
      try {
        sessionStorage.setItem('atk-signin-return-v1',JSON.stringify({url:location.pathname+location.search+location.hash,createdAt:Date.now()}));
      } catch { /* Authentication still works if browser storage is blocked. */ }
      location.assign('/#signin');
      return;
    }
    const id = user.id, wasSaved = saved, ticket = revision;
    busy = true; paint(); inform('');
    try {
      const result = wasSaved
        ? await client.from('venue_favorites').delete().eq('user_id',id).eq('venue_id',venue.id)
        : await client.from('venue_favorites').upsert({user_id:id,venue_id:venue.id},{onConflict:'user_id,venue_id',ignoreDuplicates:true});
      if(result.error) throw result.error;
    } catch { if(ticket===revision) inform('Unable to update favorites. Please try again.'); }
    finally {
      busy = false;
      try {
        const {data,error} = await client.auth.getSession();
        if(error) throw error;
        await refreshState(data.session);
      } catch { ready=false; inform('Unable to check your sign-in. Refresh to try again.'); paint(); }
      void refreshCount();
    }
  });
  async function connect() {
    try {
      if (!window.supabase?.createClient) await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
        script.async=true; script.onload=resolve; script.onerror=reject;
        document.head.append(script);
      });
      client=window.supabase.createClient(new URL(publicApi).origin,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
      const {data,error}=await client.auth.getSession();
      if(error) throw error;
      await refreshState(data.session);
      client.auth.onAuthStateChange((event,session) => {
        // Do not await client operations inside the auth callback.
        if(event==='SIGNED_OUT'||event==='SIGNED_IN'||event==='INITIAL_SESSION'||event==='USER_UPDATED')
          setTimeout(() => {
            const next=session?.user&&!session.user.is_anonymous?session.user:null;
            if(next?.id!==user?.id||!ready) { void refreshState(session); void refreshCount(); }
          },0);
      });
    } catch { inform('Sign-in unavailable. Refresh to try again.'); }
  }
  void refreshCount();
  void connect();
}
