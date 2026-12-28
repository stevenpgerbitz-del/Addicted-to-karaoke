"""Homepage-specific Chromium regression with isolated API fixtures.

Run: python a2k-20/tests/home_performance.py
Requires Playwright and Chromium. No requests to real accounts or databases.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlparse
import os

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
home = origin + "/a2k-20/"
venue = {"id": "1", "name": "Fixture Pub", "city": "Ames", "state": "IA", "karaoke_schedule": []}
states = [{"state": "IA"}] * 200 + [{"state": "NE"}, {"state": "ne"}, {"state": None}]

try:
    with sync_playwright() as p:
        options = {"headless": True}
        if os.environ.get("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        page = browser.new_page(service_workers="block")
        calls = []
        errors = []
        state = {"fail": False, "rows": states, "members": 10, "reviews": 1, "full_fail": False}

        def route_request(route):
            url = urlparse(route.request.url)
            if url.path == "/rest/v1/venues":
                params = parse_qs(url.query)
                fields = params.get("select", [""])[0]
                offset = int(params.get("offset", ["0"])[0])
                calls.append((fields, offset))
                assert params["published"] == ["eq.true"]
                assert params["publication_status"] == ["eq.published"]
                assert params["order"] == ["id.asc"]
                if state["fail"] or (fields != "state" and state["full_fail"]):
                    return route.fulfill(status=503, json={"message": "fixture unavailable"})
                rows = state["rows"] if fields == "state" else [venue]
                return route.fulfill(json=rows[offset: offset + 200])
            if url.path.endswith("/rpc/atk_home_community_counts"):
                calls.append(("community", 0))
                return route.fulfill(status=503, json={}) if state["fail"] else route.fulfill(
                    json=[{"members": state["members"], "reviews": state["reviews"]}]
                )
            if url.path.endswith("/dist/umd/supabase.js"):
                return route.fulfill(content_type="application/javascript", body="""
                    window.supabase={createClient:()=>({auth:{
                        getSession:async()=>({data:{session:null}}),
                        onAuthStateChange:()=>({})
                    }})};
                """)
            if url.path == "/review/review-core.js":
                return route.fulfill(content_type="application/javascript", body="""
                    globalThis.atkReviewCore={searchVenues:(rows)=>rows,
                        localDate:()=>'2026-12-28', hostSuggestions:()=>[]};
                """)
            if url.path == "/review/review-turnstile.js":
                return route.fulfill(content_type="application/javascript", body="""
                    globalThis.atkReviewTransport={busy:()=>false};
                """)
            if route.request.url.startswith(origin + "/"):
                return route.continue_()
            return route.abort()

        page.route("**/*", route_request)
        page.on("pageerror", lambda error: errors.append(str(error)))

        # Cold visit: homepage is interactive, both pages of state-only results
        # appear, counts and links are correct, no full-directory data fetched.
        page.goto(home)
        expect(page.get_by_role("heading", name="Good nights start with a microphone.")).to_be_visible()
        expect(page.locator("#live-venue-count")).to_have_text("203")
        expect(page.locator("#live-state-count")).to_have_text("2")
        expect(page.locator("#live-member-count")).to_have_text("10")
        expect(page.locator("#live-review-count")).to_have_text("1")
        assert page.locator("#state-links a").all_text_contents() == ["Iowa", "Nebraska"]
        assert sorted(calls) == [("community", 0), ("state", 0), ("state", 200)]
        assert page.evaluate("JSON.parse(localStorage.getItem('a2k.home.summary.v1.coverage')).value") == {
            "venues": 203, "codes": ["IA", "NE"]
        }
        print("PASS: cold load, pagination, published-only filters, counts, alphabetical state links")

        # Warm visit with unavailable API: recent summaries remain available.
        state["fail"] = True
        calls.clear()
        page.reload()
        expect(page.locator("#live-venue-count")).to_have_text("203")
        expect(page.locator("#live-member-count")).to_have_text("10")
        expect(page.locator("#state-links a")).to_have_count(2)
        assert all(field in ("state", "community") for field, _ in calls)
        print("PASS: warm visit reuses only recent public summaries during API failure")

        # Successful revalidation must replace stale public values.
        state.update(fail=False, rows=[{"state": "WI"}], members=11, reviews=2)
        page.reload()
        expect(page.locator("#live-venue-count")).to_have_text("1")
        expect(page.locator("#live-state-count")).to_have_text("1")
        expect(page.locator("#live-member-count")).to_have_text("11")
        expect(page.locator("#live-review-count")).to_have_text("2")
        assert page.locator("#state-links a").all_text_contents() == ["Wisconsin"]
        print("PASS: background refresh replaces counts and state links")

        # Opening the native review picker triggers full records lazily, can
        # recover after a failed read, and shares the successful request.
        calls.clear()
        state["full_fail"] = True
        page.locator("#home-review-link").click()
        expect(page.locator("#native-review-body")).to_have_text(
            "Could not open the review form. Please close it and try again."
        )
        page.locator("#native-review-close").click()
        state["full_fail"] = False
        page.locator("#home-review-link").click()
        expect(page.locator("#native-review-picker option")).to_have_count(2)
        assert page.locator("#native-review-picker option").nth(1).inner_text() == "Fixture Pub · Ames, IA"
        page.locator("#native-review-close").click()
        page.locator("#home-review-link").click()
        expect(page.locator("#native-review-picker option")).to_have_count(2)
        full_calls = [field for field, _ in calls if field not in ("state", "community")]
        assert len(full_calls) == 2 and "karaoke_schedule" in full_calls[0]
        page.locator("#native-review-close").click()
        print("PASS: lazy review directory, failure/retry, successful request reuse")

        # Stale cache must not make up values if both APIs fail.
        page.evaluate("""() => {
            for (const key of ['coverage', 'community']) {
                const name = 'a2k.home.summary.v1.' + key;
                const entry = JSON.parse(localStorage.getItem(name));
                entry.savedAt -= 6 * 60 * 1000;
                localStorage.setItem(name, JSON.stringify(entry));
            }
        }""")
        state["fail"] = True
        page.reload()
        expect(page.locator("#live-venue-count")).to_have_text("—")
        expect(page.locator("#live-member-count")).to_have_text("—")
        expect(page.locator("#state-directory")).to_be_hidden()
        print("PASS: expired cached data is not shown as live")

        # No state coverage is a successful zero, not an error.
        state.update(fail=False, rows=[], members=0, reviews=0)
        page.reload()
        for id in ("venue", "state", "member", "review"):
            expect(page.locator(f"#live-{id}-count")).to_have_text("0")
        expect(page.locator("#state-directory")).to_be_hidden()
        assert not errors, errors
        print("PASS: legitimate zero counts; no uncaught script errors")
        browser.close()
finally:
    server.shutdown()
