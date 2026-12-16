"""Deterministic discovery smoke test. Requires Python Playwright + Chromium."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from datetime import date, timedelta
from playwright.sync_api import sync_playwright, expect
import os
import re

root = Path(__file__).resolve().parents[2]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
production = os.environ.get("A2K_TEST_ROOT") == "1"
base = origin + ("/" if production else "/a2k-20/")
venues = [
    {"id": "1", "name": "Fixture Iowa", "slug": "fixture-iowa", "city": "Ames", "state": "IA",
     "postal_code": "50010", "karaoke_schedule": [{"day": date.today().strftime("%A"), "start": "20:00", "hostName": "Jamie"}],
     "schedule_verification": [{"verified": True, "scope": "occurrence", "date": date.today().isoformat(),
        "day": date.today().strftime("%A"), "start_time": "20:00", "end_time": None,
        "host_name": "Jamie", "source_type": "flyer", "checked_at": date.today().isoformat()}]},
    {"id": "2", "name": "Fixture Nebraska", "slug": "fixture-nebraska", "city": "Lincoln", "state": "NE",
     "postal_code": "68508", "karaoke_schedule": [{"day": (date.today() + timedelta(days=1)).strftime("%A"), "start": "21:00"}]},
]
# Explicit confirmations for the same show; preserve the legacy flyer.
for confirmer in ("host", "venue", "company"):
    venues[0]["schedule_verification"].append({
        **venues[0]["schedule_verification"][0], "confirmed_by_type": confirmer,
        "source_type": "profile_confirmation"
    })
venues += [
    {"id": str(i + 3), "name": f"Fixture Tonight {i:02d}", "slug": f"fixture-tonight-{i}",
     "city": "Omaha", "state": "NE", "postal_code": "68102",
     "karaoke_schedule": [{"day": date.today().strftime("%A"), "start": "19:00"}]}
    for i in range(29)
]
try:
    with sync_playwright() as p:
        options = {"headless": True}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        page = browser.new_page(service_workers="block")
        # Unmatched external requests must never reach production.
        # Explicit fixture routes below take precedence over this fallback.
        page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/") else route.abort())
        # Emulate the static host custom 404 for canonical profile URLs.
        page.route(re.compile(re.escape(origin) + r"/a2k-20/(?:venues|hosts)/[a-z0-9-]+/?(?:\?.*)?$"), lambda route: route.fulfill(status=404, content_type="text/html", body=(root / "404.html").read_text()) if route.request.is_navigation_request() else route.continue_())
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/rest/v1/venues?*", lambda route: route.fulfill(json=venues))
        page.route("**/rest/v1/karaoke_special_events?*", lambda route: route.fulfill(json=[]))
        page.route("**/rest/v1/rpc/atk_home_community_counts", lambda route: route.fulfill(json=[{"members": 10, "reviews": 1, "venues": 2}]))
        page.route("**/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js", lambda route: route.fulfill(content_type="application/javascript", body="window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({})}})};"))
        page.goto(base)
        assert page.locator("#nav-account").inner_text() == "Sign In"
        expect(page.locator("#nav-account")).to_have_attribute("href", "signin.html" if production else "/a2k-20/signin.html")
        assert page.locator('a[href$="/member.html"], a[href="member.html"]').count() == 0
        page.goto(base + "member.html")
        page.wait_for_url("**/signin.html")
        assert page.locator('a[href="/#signin"]').count() == 0
        page.goto(base)
        assert page.locator("#hero-title").is_visible()
        assert page.locator("#discovery-form").count() == 0
        assert page.locator("#activity-title").count() == 0
        assert page.locator(".preview-notice").count() == 0
        assert page.locator(".stats a").count() == 3
        assert page.locator(".stats a", has_text="Venues").get_attribute("href") == "find.html?night=all#find"
        assert page.locator(".stats a", has_text="States").get_attribute("href") == "#state-directory"
        assert page.locator(".stats a", has_text="Members").get_attribute("href") == ("/legacy.html#members" if production else "/#members")
        assert page.locator("#reviews-title").count() == 0
        assert page.locator("#home-review-link").is_visible()
        assert page.locator("#home-review-link").get_attribute("href") == ("/review/?site=main" if production else "/review/?site=preview")
        assert page.locator("a[href='/marketing/']").is_visible()
        page.wait_for_function("document.getElementById('live-member-count').textContent === '10'")
        assert page.locator("#live-venue-count").inner_text() == "31"
        assert page.locator("#live-review-count").inner_text() == "1"
        page.locator(".stats a", has_text="Venues").click()
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing").count() == 24
        assert page.get_by_role("button", name="Any night", exact=True).get_attribute("aria-pressed") == "true"
        page.goto(base + "index.html?state=IA#find")
        page.wait_for_url("**/find.html?state=IA#find")
        assert page.locator("#region-title").inner_text() == "Karaoke in Iowa"
        page.goto(base + "find.html")
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing").count() == 24
        assert page.locator(".listing-week:visible").count() == 24
        assert page.locator(".listing").first.locator(".listing-week .venue-week-day").all_text_contents() == ["S","M","T","W","TH","F","SA"]
        assert page.locator(".listing").first.locator(".listing-week .has-karaoke").count() == 1
        page.set_viewport_size({"width":1280,"height":900})
        page.get_by_role("button",name="Cards").click()
        page.locator(".listing h3 .listing-venue-link").nth(1).evaluate("(el) => el.textContent = 'A long venue name that wraps over several lines to exercise row alignment'")
        assert page.locator(".listing").nth(1).locator(".listing-time").evaluate("(el) => Math.abs(el.getBoundingClientRect().top - document.querySelector('.listing-time').getBoundingClientRect().top) < 1")
        assert page.locator(".listing .listing-details").count() == 0
        assert page.locator(".listing h3 .listing-venue-link").count() == 24
        page.get_by_role("button",name="List").click()
        assert page.locator(".listing-week:visible").count() == 0
        assert page.locator(".listing h3 .listing-venue-link").count() == 24
        page.get_by_role("button",name="Cards").click()

        assert page.locator(".verified-show").count() == 1
        assert page.locator(".listing-host > .verified-show").count() == 1
        assert page.locator(".listing-time .verified-show").count() == 0
        assert page.locator(".verified-show").inner_text() == "Confirmed by Addicted to Karaoke"
        page.locator(".verified-show").click()
        assert page.locator(".verification-dialog").is_visible()
        assert "official flyer" in page.locator(".verification-copy").inner_text()
        assert page.locator(".confirmation-record h3").all_text_contents() == [
            "Confirmed by Addicted to Karaoke", "Confirmed by host", "Confirmed by venue", "Confirmed by karaoke company"]
        page.get_by_role("button", name="Close", exact=True).click()
        assert page.get_by_role("button", name="Tonight", exact=True).get_attribute("aria-pressed") == "true"
        assert page.locator("#more-results").is_visible()
        page.get_by_role("button", name="Show more venues").click()
        assert page.locator(".listing").count() == 30
        assert not page.locator("#more-results").is_visible()
        page.get_by_role("button", name="Clear").click()
        assert page.locator(".listing").count() == 24
        page.locator("#search").fill("Lincoln")
        assert page.locator(".listing").count() == 1
        assert page.locator(".listing h3").inner_text() == "Fixture Nebraska"
        page.get_by_role("button", name="Clear").click()
        assert page.locator(".listing").count() == 24
        assert page.locator("#state-links a").all_text_contents() == ["Iowa", "Nebraska"]
        page.get_by_role("button", name="Tonight", exact=True).click()
        assert page.locator(".listing").count() == 24
        assert page.locator(".listing").first.get_attribute("data-state") == "IA"
        page.get_by_role("button", name="Tomorrow", exact=True).click()
        assert page.locator(".listing").first.get_attribute("data-state") == "NE"
        assert page.locator(".verified-show").count() == 0
        page.get_by_role("button", name="Any night", exact=True).click()
        assert page.locator(".listing").count() == 24
        page.get_by_role("button", name="Show more venues").click()
        assert page.locator(".listing").count() == 31
        page.get_by_role("button", name="List").click()
        assert page.locator("#listings").evaluate("(el) => el.classList.contains('list')")
        assert page.locator(".verified-show").count() == 1
        page.locator(".verified-show").click()
        assert page.locator(".confirmation-record").count() == 4
        page.get_by_role("button", name="Close", exact=True).click()
        page.locator("#state-links a", has_text="Iowa").click()
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing").count() == 1
        assert page.locator("#region-title").inner_text() == "Karaoke in Iowa"
        assert page.locator(".listing-venue-link").get_attribute("href") == ("venue.html?slug=fixture-iowa" if production else "/a2k-20/venues/fixture-iowa/")
        page.locator("#search").fill("no match")
        assert page.locator("#empty-state").is_visible()
        page.get_by_role("button", name="Clear").click()
        assert page.locator(".listing").count() == 1
        for filename in ["find.html", "venue.html", "host.html", "signin.html"] + ([] if production else ["management.html"]):
            page.goto(base + filename)
            page.locator("#state-links a").first.wait_for()
            assert page.locator("#state-links a").count() == 2
            assert page.locator("h1:visible").count() == 1
            assert ("Build 082" if production else "Build 076") in page.locator(".build-info").inner_text()
            assert page.locator(".preview-navigation").count() == 0
            assert page.locator(".state-directory").count() == 1
            if filename == "host.html":
                assert page.locator(".preview-notice").count() == 0
                assert page.locator("#host-reviews #host-rating-list").count() == 1
                assert page.locator("#host-schedule-list.host-appearances").count() == 1
                assert page.locator("#host-subtitle #host-account-verified").count() == 1
                assert page.locator("#host-favorite").count() == 1
                assert page.locator("#host-cover-caption").count() == 0
                assert page.locator("#host-content .back-link").count() == 0
        page.goto(base + "find.html")
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing").count() == 24
        page.locator("#search").fill("Nebraska")
        assert page.locator(".listing").count() == 24
        assert page.get_by_role("button", name="Any night", exact=True).get_attribute("aria-pressed") == "true"
        for width in [320, 390, 768, 1280]:
            page.set_viewport_size({"width": width, "height": 850})
            for view in ["Cards", "List"]:
                page.get_by_role("button", name=view).click()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                if view == "List":
                    page.locator(".listing-time").first.evaluate("""el => {
                        el.querySelector(".listing-clock-text").textContent = "Check schedule";
                        el.querySelector(".listing-date").textContent = "Thursday · Special event";
                    }""")
                    assert page.locator(".listing").first.evaluate("""row => {
                        const time = row.querySelector(".listing-time");
                        const name = row.querySelector(".listing-identity");
                        return time.scrollWidth <= time.clientWidth + 1 &&
                            time.getBoundingClientRect().right <= name.getBoundingClientRect().left;
                    }""")
        # Special events with an identical date/start take precedence over weekly sessions.
        # The event must carry its own proof, even if a weekly confirmation exists.
        event = {"id": "event-test", "venue_id": "1",
                 "start_at": date.today().isoformat() + "T20:00:00Z",
                 "end_at": None, "timezone": "UTC", "host_name": "Jamie",
                 "event_verification": [{"verified": True, "confirmed_by_type": "atk",
                    "source_type": "flyer", "scope": "occurrence",
                    "date": date.today().isoformat(), "checked_at": date.today().isoformat()}]}
        page.unroute("**/rest/v1/karaoke_special_events?*")
        page.route("**/rest/v1/karaoke_special_events?*", lambda route: route.fulfill(json=[event]))
        page.goto(base + "find.html")
        page.locator(".listing").first.wait_for()
        assert "Special event" in page.locator(".listing").first.locator(".listing-date").inner_text()
        assert page.locator(".listing").first.locator(".verified-show").count() == 1
        page.locator(".listing").first.locator(".verified-show").click()
        assert page.locator(".confirmation-record").count() == 1
        page.get_by_role("button", name="Close", exact=True).click()
        event["event_verification"] = []
        page.reload()
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing").first.locator(".verified-show").count() == 0
        # Simulated position only: exact distances, sort, radius, reset and denied permission.
        venues[0].update(latitude=42.0, longitude=-93.0)
        venues[1].update(latitude=42.10, longitude=-93.0)
        venues[2].update(latitude=42.02, longitude=-93.0)
        venues[3].update(latitude=43.0, longitude=-93.0)
        page.context.grant_permissions(["geolocation"], origin=origin)
        page.context.set_geolocation({"latitude": 42.0, "longitude": -93.0, "accuracy": 20})
        page.goto(base + "find.html")
        page.locator(".listing").first.wait_for()
        assert page.locator(".listing-distance").count() == 0
        assert page.locator("#nearby-radius").is_disabled()
        assert not page.locator("#nearby-distance").is_visible()
        page.get_by_role("button", name="Near Me").click()
        page.get_by_role("button", name="Turn off Near Me").wait_for()
        assert page.locator("#nearby-radius").input_value() == "25"
        assert page.locator(".listing").count() == 3
        assert page.locator(".listing h3").all_text_contents() == ["Fixture Iowa", "Fixture Tonight 00", "Fixture Nebraska"]
        assert page.locator(".listing-distance").count() == 3
        page.locator("#nearby-radius").select_option("5")
        assert page.locator(".listing").count() == 2
        page.get_by_role("button", name="List").click()
        assert page.locator(".listing-distance").count() == 2
        page.get_by_role("button", name="Clear").click()
        assert page.locator(".listing-distance").count() == 0
        assert page.locator("#nearby-radius").input_value() == "25"
        page.context.clear_permissions()
        page.add_init_script("""Object.defineProperty(navigator, 'geolocation', {
            configurable: true, value: {getCurrentPosition: (success, failure) => failure({code: 1})}
        })""")
        page.reload()
        page.locator(".listing").first.wait_for()
        page.get_by_role("button", name="Near Me").click()
        assert "declined" in page.locator("#nearby-status").inner_text()
        assert page.locator(".listing-distance").count() == 0
        assert page.locator(".listing").count() == 24
        # Live detail fixture and missing-slug handling, with no real API calls.
        venues[0].update(address_line1="100 Test St", phone="515-555-0100",
                         website="https://example.com", description="Fixture description", amenities=["Patio"])
        page.route("**/rest/v1/rpc/atk_public_venue_review_rows?*", lambda route: route.fulfill(json=[]))
        page.route("**/rest/v1/venue_photos?*", lambda route: route.fulfill(json=[]))
        page.route("**/rest/v1/rpc/atk_public_venue_favorite_count?*", lambda route: route.fulfill(json=3))
        page.route("**/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js", lambda route: route.fulfill(content_type="application/javascript", body="window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({})}})};"))
        page.goto(base + "venue.html?slug=fixture-iowa")
        assert page.locator("#venue-cover-caption").count() == 0
        assert page.locator("#venue-cover").get_attribute("alt")
        page.locator("#venue-content").wait_for()
        assert page.locator("#venue-name").inner_text() == "Fixture Iowa"
        page.wait_for_function("document.querySelector('#venue-favorite-count').textContent === 'Favorited by 3 members'")
        page.wait_for_function("!document.querySelector('#venue-favorite').disabled")
        assert page.locator("#venue-favorite").get_attribute("aria-pressed") == "false"
        assert "100 Test St" in page.locator("#venue-contact").inner_text()
        assert page.locator('a[href="tel:+15155550100"]').count() == 1
        assert page.locator("#venue-directions").is_visible()
        assert page.locator("#venue-about").is_visible()
        assert not page.locator("#venue-schedule").is_visible()
        assert page.locator("aside #venue-amenities").is_visible()
        page.locator("#venue-karaoke-nights[aria-busy=false]").wait_for()
        assert page.locator("#venue-next-show").inner_text() == "Tonight · 8 PM"
        assert page.locator("#venue-tagline").count() == 0
        assert page.locator(".venue-week-day").all_text_contents() == ["S","M","T","W","TH","F","SA"]
        assert page.locator(".venue-week-day.has-karaoke").count() == 1
        page.locator(".venue-week-day.has-karaoke").click()
        assert page.locator("#venue-schedule").is_visible()
        page.get_by_role("tab", name="About", exact=True).click()
        assert page.locator(".profile-hero #venue-karaoke-nights").count() == 1
        assert page.locator("aside #venue-karaoke-nights").count() == 0
        page.get_by_role("tab", name="Schedule", exact=True).click()
        assert page.locator("#venue-schedule").is_visible()
        for label, panel in [("Schedule", "venue-schedule"), ("Photos", "venue-photos"), ("Reviews", "venue-reviews"), ("About", "venue-about")]:
            page.get_by_role("tab", name=label, exact=True).click()
            assert page.locator("#" + panel).is_visible()
            assert page.locator(".venue-tab-panel:visible").count() == 1
            assert page.locator("aside #venue-amenities").is_visible()
        assert page.locator(".profile-hero .profile-actions").count() == 0
        page.get_by_role("tab", name="Reviews", exact=True).click()
        assert page.locator("#venue-reviews").is_visible()
        page.get_by_role("tab", name="Reviews", exact=True).press("ArrowRight")
        assert page.locator("#venue-photos").is_visible()
        page.reload()
        page.locator("#venue-content").wait_for()
        assert page.locator("#venue-photos").is_visible()
        assert page.locator("#venue-photo-note").inner_text() == "No approved venue photos yet."
        assert page.locator("#venue-review-list").inner_text() == "No approved reviews yet."
        page.get_by_text("No ratings yet", exact=True).wait_for()
        assert page.locator("#hero-leave-review").is_visible()
        assert page.locator("#hero-leave-review").get_attribute("href") == ("/review/?venue=1&site=main" if production else "/review/?venue=1&site=preview")
        page.get_by_role("tab", name="Reviews", exact=True).click()
        assert page.locator("#tab-leave-review").is_visible()
        assert page.locator("#tab-leave-review").get_attribute("href") == ("/review/?venue=1&site=main" if production else "/review/?venue=1&site=preview")
        assert not page.locator("#venue-review-summary").is_visible()
        assert page.locator("aside #venue-ratings").count() == 0
        assert page.get_by_role("heading", name="Details", exact=True).is_visible()
        page.unroute("**/rest/v1/rpc/atk_public_venue_review_rows?*")
        page.route("**/rest/v1/rpc/atk_public_venue_review_rows?*", lambda route: route.fulfill(json=[
            {"id":"r1","venue_id":"1","display_name":"Fixture reviewer","review_origin":"experience_guest","review_ratings":[{"category":"atmosphere","score":5},{"category":"cleanliness","score":4}]}
        ]))
        page.reload()
        page.get_by_text("4.5 / 5", exact=True).wait_for()
        assert page.locator("#hero-rating-mics svg").count() == 5
        assert not page.locator("#hero-leave-review").is_visible()
        assert page.locator("#tab-leave-review").is_visible()
        assert page.locator("#venue-review-summary").is_visible()
        page.goto(base + "venue.html?slug=not-a-venue")
        page.get_by_text("This venue is not available.").wait_for()
        assert not errors, errors
        browser.close()
        print("PASS: fixture-based public discovery, filtering, links, layouts, state footer and responsive widths.")
finally:
    server.shutdown()
