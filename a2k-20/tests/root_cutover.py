"""Production-root routing and account UI acceptance using isolated fixtures."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit
import base64
import re

root = Path(__file__).resolve().parents[2]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
user_id = "11111111-1111-4111-8111-111111111111"
avatar = f"https://jgddvfkufkhcputdsbez.supabase.co/storage/v1/object/sign/member-avatars/{user_id}/avatar.jpg?token=fixture"
pixel = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC")
sdk = """
(() => {
  const id = '11111111-1111-4111-8111-111111111111';
  const user = {id, email:'fixture@example.test', is_anonymous:false,
    user_metadata:{display_name:'Fixture Singer'}, app_metadata:{providers:['email']}};
  const profile = {user_id:id,stage_name:'Fixture Singer',bio:'A fixture biography.',
    avatar_path:id+'/avatar.jpg',created_at:'2026-01-01',karaoke_interests:['singer'],
    profile_visibility:'public',directory_visible:true,profile_slug:'fixture-singer'};
  const session = () => localStorage.getItem('fixture-signed-in') === 'yes'
    ? {user,access_token:'fixture.token.fixture'} : null;
  const listeners = [];
  function row(table) {
    if(table==='member_profiles') return profile;
    if(table==='atk_membership_numbers') return {member_number:123};
    return null;
  }
  const query = table => {
    const q = {};
    for(const m of ['select','eq','in','order','contains','range','limit']) q[m]=()=>q;
    q.maybeSingle=async()=>({data:row(table),error:null});
    q.then=(resolve,reject)=>Promise.resolve({data:[],error:null}).then(resolve,reject);
    return q;
  };
  window.supabase={createClient:()=>({
    auth:{
      getSession:async()=>({data:{session:session()},error:null}),
      getUser:async()=>({data:{user:session()?.user},error:null}),
      onAuthStateChange:fn=>{listeners.push(fn);return {data:{subscription:{unsubscribe(){}}}}},
      signInWithPassword:async()=>{localStorage.setItem('fixture-signed-in','yes');return {data:{session:session()},error:null}},
      signOut:async()=>{localStorage.removeItem('fixture-signed-in');for(const fn of listeners)fn('SIGNED_OUT',null);return {error:null}}
    },
    from:query, rpc:async()=>({data:[],error:null}),
    storage:{from:()=>({createSignedUrl:async path=>({data:{signedUrl:'https://jgddvfkufkhcputdsbez.supabase.co/storage/v1/object/sign/member-avatars/'+path+'?token=fixture'},error:null})})}
  })};
})();
"""
try:
    # Ensure the actual legacy management UI exists, but don't execute it with
    # invented credentials or make real auth/storage calls.
    parked = (root / "legacy.html").read_text()
    assert 'id="management-open"' in parked and 'id="management-dialog"' in parked
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(service_workers="block")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        def intercept(route):
            req = route.request
            url = urlsplit(req.url)
            if req.url.startswith(origin + "/"):
                if url.path == "/legacy.html":
                    return route.fulfill(content_type="text/html", body="<h1>Parked legacy shell</h1>")
                if re.fullmatch(r"/(?:a2k-20/)?(?:venues|hosts)/[a-z0-9-]+/?", url.path):
                    return route.fulfill(status=404, content_type="text/html", body=(root/"404.html").read_text())
                return route.continue_()
            if "supabase-js@" in req.url:
                return route.fulfill(content_type="application/javascript", body=sdk)
            if req.url == avatar:
                return route.fulfill(content_type="image/png", body=pixel)
            if url.hostname == "jgddvfkufkhcputdsbez.supabase.co" and req.method == "GET":
                return route.fulfill(json=[])
            return route.abort()
        page.route("**/*", intercept)

        # Preserve the actual URL from legacy bookmarks and callback links.
        for old, new in (
            ("/#members", "/legacy.html#members"),
            ("/#member/fixture", "/legacy.html#member/fixture"),
            ("/#find/2026-12-18", "/legacy.html#find/2026-12-18"),
            ("/#find/today", "/find.html?night=tonight#find"),
            ("/#signin", "/signin.html"),
            ("/#venue/fixture-venue", "/venue.html?slug=fixture-venue"),
            ("/?code=fixture-code", "/legacy.html?code=fixture-code"),
            ("/#access_token=fixture-token&type=recovery", "/legacy.html#access_token=fixture-token&type=recovery"),
            ("/management.html", "/legacy.html#signin"),
            ("/venues/fixture-venue/", "/venue.html?slug=fixture-venue"),
        ):
            page.goto(origin + old)
            page.wait_for_url(origin + new)
        page.goto(origin + "/")
        expect(page.locator("#hero-title")).to_be_visible()
        expect(page.locator("#nav-account")).to_have_text("Sign In")
        page.locator("#nav-account").click()
        page.wait_for_url("**/signin.html")
        expect(page.locator("#auth-guest")).to_be_visible()
        page.locator("#auth-email").fill("fixture@example.test")
        page.locator("#auth-password").fill("fixture-only-password")
        page.locator("#auth-submit").click()
        page.wait_for_url(origin + "/")
        expect(page.locator("#nav-account")).to_have_text("Fixture Singer")
        page.locator("#nav-account").click()
        page.wait_for_url("**/member.html")
        expect(page.locator("#member-content")).to_be_visible()
        expect(page.locator("#member-number")).to_have_text("Member #000123")
        expect(page.locator("#member-name")).to_have_text("Fixture Singer")
        expect(page.get_by_role("link", name="Account tools & management")).to_have_attribute("href", "/legacy.html#signin")
        expect(page.locator("#member-avatar")).to_have_attribute("src", avatar)
        page.goto(origin + "/signin.html")
        page.wait_for_url("**/member.html")
        page.locator("#member-signout").click()
        expect(page.locator("#auth-guest")).to_be_visible()
        page.goto(origin + "/member.html")
        page.wait_for_url("**/signin.html")
        assert not errors, errors
        browser.close()
        print("PASS: root legacy links, callback forwarding, real root pages, isolated member sign-in/return/account/avatar/sign-out.")
finally:
    server.shutdown()
