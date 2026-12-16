"""Isolated native review browser regression. Never contacts production.

Run from repo root: python3 a2k-20/tests/native_review.py
Requires Python Playwright and Chromium. All non-loopback traffic is intercepted.
"""
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os
import uuid

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
server = ThreadingHTTPServer(("127.0.0.1", 0),
                             partial(SimpleHTTPRequestHandler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
base = origin + ("/" if os.environ.get("A2K_TEST_ROOT") == "1" else "/a2k-20/")
venue_id = "11111111-1111-4111-8111-111111111111"
receipt_id = "22222222-2222-4222-8222-222222222222"
venues = [
    {"id": venue_id, "name": "Fixture Karaoke", "slug": "fixture-karaoke",
     "city": "Ames", "state": "IA", "postal_code": "50010",
     "latitude": 42.0, "longitude": -93.0,
     "address_line1": "100 Test Street", "amenities": [],
     "karaoke_schedule": [{"day": date.today().strftime("%A"),
                          "start": "20:00", "hostName": "Fixture Host"}]},
    {"id": "33333333-3333-4333-8333-333333333333",
     "name": "Fixture Other", "slug": "fixture-other", "city": "Ames",
     "state": "IA", "latitude": 42.1, "longitude": -93.0,
     "karaoke_schedule": []}
]
requests = []
errors = []
cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}
auth_stub = """
window.supabase = {createClient: () => ({
    auth: {getSession: async () => ({data: {session: null}}),
           onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}})}
})};
"""
turnstile_stub = """
window.turnstile = {
    render(box, opts) {
        const b = document.createElement('button');
        b.textContent = 'Fixture verification';
        b.type = 'button';
        b.onclick = () => opts.callback('fixture-token');
        box.append(b);
        window.fixtureVerification = b;
        return 'fixture-widget';
    },
    remove() { window.fixtureVerification?.remove(); }
};
"""

def intercept(route):
    req = route.request
    url = urlsplit(req.url)
    if url.scheme == "http" and url.netloc == urlsplit(origin).netloc:
        return route.continue_()
    if req.method == "OPTIONS":
        return route.fulfill(status=204, headers=cors)
    path = url.path
    if url.hostname == "jgddvfkufkhcputdsbez.supabase.co":
        if path == "/functions/v1/atk-review-guest" and req.method == "POST":
            requests.append(req.post_data_json)
            # First request fails; retry must preserve the request ID.
            return route.fulfill(status=503 if len(requests) == 1 else 200,
                                 headers=cors,
                                 json={"status": "unavailable"} if len(requests) == 1
                                 else {"status": "received", "review_id": receipt_id})
        if req.method == "GET" and path.startswith("/rest/v1/"):
            result = venues if path == "/rest/v1/venues" else []
            if path.endswith("/atk_home_community_counts"):
                result = [{"members": 0, "reviews": 0, "venues": 2}]
            if path.endswith("/atk_public_venue_favorite_count"):
                result = 0
            return route.fulfill(headers=cors, json=result)
    if url.hostname == "cdn.jsdelivr.net" and path.endswith("/supabase.js"):
        return route.fulfill(content_type="application/javascript", body=auth_stub)
    if url.hostname == "challenges.cloudflare.com" and path.endswith("/api.js"):
        return route.fulfill(content_type="application/javascript", body=turnstile_stub)
    # Fail closed: no real external requests, analytics, auth or storage.
    return route.abort()

try:
    with sync_playwright() as p:
        options = {"headless": True}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            geolocation={"latitude": 42.0, "longitude": -93.0, "accuracy": 20},
            permissions=["geolocation"], service_workers="block")
        ctx.route("**/*", intercept)
        page = ctx.new_page()
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto(base)
        page.locator("#home-review-link").click()
        dialog = page.locator("dialog.atk-review-modal")
        expect(dialog).to_be_visible()
        expect(dialog.locator("iframe")).to_have_count(0)
        dialog.get_by_role("button", name="Near me", exact=True).click()
        expect(dialog.locator("#native-review-picker")).to_have_value(venue_id)
        expect(dialog.get_by_text("2 nearest venues found", exact=False)).to_be_visible()
        dialog.get_by_role("button", name="Continue", exact=True).click()
        expect(dialog.locator("#native-review-venue")).to_contain_text("Fixture Karaoke")
        expect(dialog.locator("#native-review-progress .native-review-stage")).to_have_count(5)
        dialog.get_by_role("button", name="Fixture Host", exact=True).click()
        dialog.get_by_role("button", name="I sang", exact=True).click()
        dialog.get_by_role("button", name="Continue", exact=True).click()
        expect(dialog.locator("fieldset.native-review-rating")).to_have_count(6)
        dialog.locator("fieldset.native-review-rating").first.get_by_role("button", name="5 out of 5").click()
        dialog.locator("fieldset.native-review-rating").nth(1).get_by_role("button", name="Not applicable").click()
        dialog.get_by_role("button", name="Continue", exact=True).click()
        expect(dialog.locator("fieldset.native-review-rating")).to_have_count(4)
        dialog.get_by_role("button", name="Back", exact=True).click()
        expect(dialog.locator("fieldset.native-review-rating").first.get_by_role("button", name="5 out of 5")).to_have_attribute("aria-pressed", "true")
        dialog.get_by_role("button", name="Continue", exact=True).click()
        dialog.get_by_role("button", name="Continue", exact=True).click()
        expect(dialog.get_by_text("2 of 10 questions completed")).to_be_visible()
        dialog.locator("#native-review-comment").fill("Synthetic test comment.")
        assert not requests
        dialog.get_by_role("button", name="Submit anonymously").click()
        expect(dialog.get_by_role("button", name="Fixture verification")).to_be_visible()
        dialog.get_by_role("button", name="Cancel verification").click()
        assert not requests
        expect(dialog.locator("#native-review-error")).to_contain_text("Nothing was submitted")
        for attempt in range(2):
            dialog.get_by_role("button", name="Submit anonymously").click()
            dialog.get_by_role("button", name="Fixture verification").click()
            if attempt == 0:
                # Wait for completion, not merely network dispatch.
                expect(dialog.locator("#native-review-error")).to_contain_text("Could not confirm the save")
        expect(dialog.get_by_text("Thank you for your review!")).to_be_visible()
        assert len(requests) == 2, requests
        first, second = requests
        assert first == second, "Retry changed the payload"
        assert set(first) == {"token", "browser_id", "request_id", "review"}
        uuid.UUID(first["browser_id"])
        uuid.UUID(first["request_id"])
        assert first["review"]["venue_id"] == venue_id
        assert first["review"]["ratings"] == {"atmosphere": 5, "staff_friendliness": None}
        assert first["review"]["comment"] == "Synthetic test comment."
        dialog.get_by_role("button", name="Done", exact=True).click()
        expect(dialog).not_to_be_visible()
        assert page.url == base
        page.goto(base + "venue.html?slug=fixture-karaoke")
        page.locator("#venue-content").wait_for()
        page.get_by_role("tab", name="Reviews", exact=True).click()
        before = page.url
        page.locator("#tab-leave-review").click()
        expect(dialog).to_be_visible()
        expect(dialog.locator("#native-review-progress .native-review-stage")).to_have_count(4)
        expect(dialog.locator("#native-review-venue")).to_contain_text("Fixture Karaoke")
        expect(dialog.locator("#native-review-date")).to_be_visible()
        dialog.get_by_role("button", name="Close review").click()
        expect(dialog).not_to_be_visible()
        assert page.url == before
        assert len(requests) == 2
        assert not errors, errors
        browser.close()
        print("PASS: isolated native review, nearest venue, ratings, cancel, retry, receipt and close.")
finally:
    server.shutdown()
