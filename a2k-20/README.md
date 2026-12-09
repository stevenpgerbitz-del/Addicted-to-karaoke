# Addicted to Karaoke — clean foundation

Milestone 1: standalone homepage and state discovery preview. This is a new frontend, not a patch on the existing production site. Nothing here connects to Supabase or changes production data.

## Preview

Extract the entire ZIP, then open `index.html` in a browser. Alternatively, run `python -m http.server 8000` from this directory and open `http://localhost:8000/`.

Directly below the brand and tagline, without a visible section heading, the footer automatically shows only states represented in the sample listings (Indiana, Iowa, Nebraska), independently of current search filters. The search selector and direct regional URLs still support all 50 states. Try the footer's Iowa link, or open `index.html?state=IA#find`. State selection changes the URL; Clear resets search and night filters without leaving the chosen state. All listings, reviews and counters are explicitly sample content. The official logo is served locally from `assets/logo.jpg` and reused in the header and homepage hero.

## Source structure

- `index.html`: semantic homepage and discovery markup.
- `css/theme.css`: design tokens and document defaults.
- `css/layout.css`: responsive layout.
- `css/components.css`: shared components.
- `js/discovery.js`: state registry, regional routing and local example filtering.
- `assets/`: local brand artwork, including the official logo.
- `tests/smoke.py`: browser smoke test (optional Python Playwright dependency).
- `docs/HANDOFF.md`: decisions, gaps and next steps.

## Checks

`node --check js/discovery.js`

Browser smoke test: install Python Playwright and its Chromium browser (`python -m pip install playwright`, then `python -m playwright install chromium`), then run `python tests/smoke.py`. Set `CHROMIUM_PATH` if using an existing Chromium executable.

No build step or third-party runtime library is required for this milestone.

## Discovery layout

Cards are the default (7px grid gap, three/two/one columns by viewport). List is a compact alternative; the browser remembers the selection when storage is available. Both layouts share the existing listing markup and filters. Venue details expand sample information only.

Quick night filters: Tonight, Tomorrow, This weekend and Any night. The buttons combine with the state and text filters and work in both layouts. The preview uses fictional relative-night labels, not a real calendar or venue timezone calculation. Clear resets to Any night without leaving the chosen state.

## Page design previews

Use the temporary Design preview pages navigation under the footer to open Homepage, Find Karaoke, Venue, KJ profile, Member dashboard and Management portal. Each is a shareable query route in the single HTML shell. All records and permissions are illustrative; no live actions are enabled. Shared section tabs are in `js/pages.js`. The logo is 80px in the header; the homepage hero uses a continuous background.

## Static page preview workflow

The homepage is the canonical shared shell; profile content lives in `pages/`. Run `python scripts/build-previews.py` after editing the shell or fragments to regenerate the five linked HTML previews. They work directly without homepage routing. The dedicated Find page uses the same discovery markup and module. Profile image URLs are from the supplied concept and fall back to local illustrative artwork if unavailable. The venue and KJ reviews are visible alongside the other information, as in the reference; navigation links jump to the relevant sections.

## Live directory milestone

Homepage and Find Karaoke read published venues and public special events via the existing Supabase publishable key. No writes or privileged tokens. Both layouts and the state footer use the same records. Venue details currently link to the established public production profile by slug; standalone 2.0 profile pages remain illustrative. Date filtering uses visitor-local recurring calendar dates and recorded special-event timezones; weekend means Friday–Sunday, excluding elapsed dates. KJ-hosted supplemental RPC schedules, verification indicators, distance and real 2.0 profiles are not integrated. Use the existing production schedule for confirmation. Listings fail closed on API errors rather than displaying fictional venues. Show more loads 24 additional results from the already-fetched collection.

Build 003: the initial view is six Tonight venues; search/state/explicit night filters show up to 24, with Show More adding 24. An implicit Tonight filter is lifted on search/state selection, while an explicit choice is retained. This is display pagination, not server-side search pagination.

## Build 018 — Homepage reset
The national homepage is a welcome page with one primary Find Karaoke action, compact live community totals, and simple links to reviews and marketing. Full discovery remains on find.html; previous state and #find bookmarks redirect there. Removed illustrative activity/reviews and feature tiles from Home. Profile and management preview pages stay separate. This remains a preview, not a production cutover.
