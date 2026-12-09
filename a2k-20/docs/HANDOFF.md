# Milestone 1 handoff

## Implemented
- Standalone vintage theme with three responsibility-based stylesheets.
- National homepage and dedicated regional discovery views sharing one HTML document.
- One alphabetical registry of all 50 US states feeds the state selector and regional URLs. The compact footer links only states represented in the complete sample listing collection, independent of search filters. When live data is integrated, derive coverage from all published public karaoke venue records, not just a paginated or currently filtered result set.
- Regional URL contract: `/?state=IA#find` (uppercase USPS abbreviation). Lowercase values are accepted. Invalid state values fall back to the national view.
- Regional views hide national promotional sections; sample listings are filtered by the selected state. No-data states explicitly describe the absence of sample records, not actual coverage.
- Local sample search by venue, city, ZIP or host and example night filters.

## Design rules
- Change the owning source module, not a new versioned override file.
- Prefer native HTML controls, accessible names and a single responsive layout.
- Keep user-supplied text out of unsafe HTML injection.
- Use Git for version history. Preserve the old production frontend until replacement has been tested and approved.
- Do not activate destructive or privileged actions without verified server-side authorization.

## Regional domains
Regional marketing domains can redirect to `https://addictedtokaraoke.com/?state=IA#find` or equivalent state code. Domain ownership, redirects and real state coverage are not verified. The current preview builds the footer with JavaScript; production should generate crawlable state links and state-specific metadata if regional SEO is a goal. Do not create a separate database or site per state.

## Verification and gaps
JavaScript syntax and static markup checks passed. Browser smoke tests are supplied, but execution was blocked by the environment's browser navigation restrictions; responsive behavior and runtime navigation still require testing on a normal browser. No production repository or database was changed. The approved photographs and logo are not included; local illustrative SVGs stand in for them. Only homepage and sample discovery are implemented, not the other four page concepts or any authentication, location, live scheduling, reviews or management workflows.

## Next milestone
Review the layout in a normal browser, establish an isolated Git development branch, inventory the existing database contract and access policies read-only, then implement real state-filtered venue discovery with only approved public records. Preserve current shareable venue and date URLs. Do not copy old patch scripts wholesale.

## Footer refinement
Reduced the footer to one compact group of covered-state links. No hard-coded active-state list or new stylesheet. The all-state selector and direct URL contract remain unchanged.

## Footer order
Brand and tagline now precede the compact covered-state links. The development notice remains below the links. No routing, data or JavaScript changes. Static markup order verified; browser rendering not re-tested.

## Compact state navigation
Removed the visible state-directory heading and its divider. The navigation retains an accessible name; state links sit directly beneath the tagline. Routing and JavaScript are unchanged. Static checks passed; browser rendering remains unverified.

## Approved discovery layouts

The approved 7px card grid and compact list are integrated into the existing component stylesheet and discovery module. Cards default; the browser remembers the choice. One set of listings, one filter pipeline, no additional runtime scripts. Original sample venues and regional routing retained. Existing logo placeholders are unchanged. Browser tests expanded for both layouts and preference persistence; execution is not verified for this commit. The preview is not connected to production data. Deployment of this isolated directory does not replace the root website.

## Quick night filters

Replaced the night dropdown with four accessible, wrapping filter buttons. Any night remains the default. One filter pipeline controls both layouts; Clear restores Any night. The Nebraska sample was relabeled Tomorrow to exercise all three specific filters. No live schedule/date calculation is connected; production must derive matching dates in venue-local time, including overlapping weekend and tomorrow matches. Smoke tests expanded; execution not verified for this commit.

## Official branding

Replaced both microphone placeholders with the uploaded `assets/logo.jpg`. Both placements share the same file. Header mark is 64px; hero is capped at 340px (240px on small screens). The stage caption, footer, search and JavaScript are unchanged. Browser image-loading checks added; not executed for this commit.

## Page design review milestone

Added dedicated discovery, venue, host, member dashboard and management views to one shared shell. Preview navigation is temporary and appears under the approved state footer. Venue tabs and management tabs work locally; all records, ratings, schedules and permissions are sample data. The first sample venue links to the venue preview; other sample listing details remain inline rather than opening an unrelated profile. No Supabase calls, real account access or destructive controls. The venue image is a copy of the existing generic placeholder asset; host portrait is intentionally a placeholder. Header logo increased to 80px and hero background unified as previously discussed. Browser smoke tests extended; not executed for this commit. Future migration should replace sample markup with actual data-driven views and remove the preview navigation.

## Corrected page designs and navigation

Replaced the JS-only profile switch with directly served HTML files: find.html, venue.html, host.html, member.html, management.html. Canonical homepage shell plus separate page fragments generate these pages using scripts/build-previews.py; shared styles, state registry and discovery logic retained. Older query-based profile links redirect to the corresponding file. Venue and KJ restore large photo-led hero, stacked cream information panels and separate rating sidebar; member restores overview, recent activity and navigation. Reference image URLs are retained with local generic fallbacks, not verified as available. No real records, authentication or mutations connected. Smoke tests adjusted for physical URLs and visible sections; not run in this environment. Home search and live site root unchanged.

## Read-only public data milestone

Existing project has 176 published venues across seven states (as of Dec 8, 2026); anonymous role test saw 176 published and zero unpublished. RLS and anon SELECT grants verified on venue and special event tables; no database changes. Added `js/public-data.js` for paginated public reads and dynamic state footer across all preview pages, and replaced fictional discovery results with real published venue cards. Reused existing public key only. Special event failures are labeled and do not block the venue directory. Recurring filters are visitor-date based until venue timezones are mapped; published schedule JSON and special events are included, supplemental KJ hosting RPC is pending. Existing live profile links retained. No live writes, accounts, management, Near Me, verification indicators or real 2.0 detail data yet. Browser/HTTP end-to-end validation outstanding. Existing mock-data smoke suite needs the new fixture-based test revision.

## 2.0.0-alpha — Build 001 (2026-12-08)

First numbered preview release. User screenshot confirmed 176 public venues and seven live state counters. Fixed compact list schedule overflow: responsive grid columns and wrapping schedule/host text. Added regression assertions for long schedule labels and shared footer build marker. The canonical index footer is propagated by `python a2k-20/scripts/build-previews.py`; increment its build number, date and changed asset cache-busting query strings for each deployment. Browser regression test not run at commit time. No production root files or database records changed.

## 2.0.0-alpha — Build 002 (2026-12-08)

Restored live Members and Reviews counters on the homepage with the existing `atk_home_community_counts` public aggregate RPC. Anonymous SQL test returned 10 members, 1 review, 176 venues. No private member records fetched and no database changes. Existing directory counters remain authoritative for venues and state coverage; errors leave unavailable aggregate counters as dashes, not zeros. Actual review content, member profiles and account features remain separate future work. Updated fixture test and shared footer build marker. Browser test not run.

## 2.0.0-alpha — Build 003 (2026-12-08)

Home and Find Karaoke initially display at most six Tonight venues. Search, state selection (including state URLs), or explicit night filter expands the display limit to 24; Show More adds up to 24. Implicit Tonight changes to Any night when a visitor searches or selects a state, but an explicit night choice remains active. Clear returns to six Tonight results nationally, or 24 Any night results within the selected state. No automatic fallback to unrelated venues on an empty Tonight result. Shared render logic covers cards and list views. Full public dataset is still fetched client-side; this change limits displayed results, not network volume. Fixed preview generator to remove cache-busted discovery scripts from non-discovery pages. Added 31-record regression fixture and pagination assertions; browser test not run at commit time. No database or production root changes.

## 2.0.0-alpha — Build 004 (2026-12-08)

Restored blue clickable show verification checks in both discovery layouts. Uses public `venues.schedule_verification` and matches displayed session date or recurring weekday, start, normalized end, and host when both sides provide one. Allows the three established evidence types plus existing explicitly verified email records. Special events use their own timezone and exact occurrence only; a weekly series confirmation cannot verify a special event. Any night now displays earliest upcoming session rather than arbitrary array order. Confirmation dialog shows evidence source, displayed date, scope and checked date. Verified records read from existing production database; no database changes. Recurring date uses visitor calendar as in Build 003; exact venue timezone mapping remains pending. No new account or KJ verification indicators. Regression assertions added; browser test not yet run.

## 2.0.0-alpha — Build 005 (2026-12-08)

Replaced circular show verification badge with a small standalone blue check immediately before the time. Click/tap still opens the existing evidence dialog. Same DOM and styling in Cards and List; unverified sessions have no marker. Verification matching unchanged. Updated regression fixture for the inline placement and long schedule labels; browser testing pending. No database or production-root changes.

### Approved future company directory requirements

Free company listings, separate company and individual KJ identities, hosting teams, venues and shared schedules. Verified companies authorized at a venue can publish confirmed schedules from their profile into public discovery with the same small blue confirmation link preceding the time. Existing venues linked rather than duplicated; new venues and unverified company submissions go through approval. Changes and cancellations propagate from the shared schedule, and checks refer to actual show occurrences. Clicking a company-confirmed check identifies the verification source. Not yet implemented; requires company/venue authorization model and moderation workflow before writes are enabled. No fake company required for independent KJs.

## 2.0.0-alpha — Build 006 (2026-12-08)

User clarified the verification design: remove separate time check, use one blue shield/text confirmation link below host information in cards and list. The link opens the existing evidence dialog. Labels reflect existing evidence sources (flyer, direct reply, official schedule, email); legacy direct_reply cannot distinguish host from venue, so label remains 'Confirmed by host or venue' rather than claiming a specific source. Future authenticated company/host/venue publishing must record explicit source identity to support 'Confirmed by host', 'Confirmed by karaoke company', and 'Confirmed by venue'. Updated all user-facing KJ labels to Host/hosts in current 2.0 pages, canonical fragments and generator; database identifiers and production site unchanged. Updated regression test; browser testing pending. Supersedes Build 005 placement and terminology.

## 2.0.0-alpha — Build 007 (2026-12-08)

Approved four official confirmation labels: Confirmed by host, Confirmed by venue, Confirmed by karaoke company, Confirmed by Addicted to Karaoke. The read-only resolver accepts explicit `confirmed_by_type` (`host`, `venue`, `company`, `atk`) independently of `source_type` (existing evidence methods plus `profile_confirmation` for future authorized submissions). The 24 existing public evidence records (18 flyer, 4 direct reply, 2 email) have no explicit confirmer type; legacy evidence is treated as Addicted to Karaoke-reviewed, without guessing who provided a reply. Evidence method remains visible in details. Unknown explicit categories and untyped profile confirmations do not display. All matching nonduplicate confirmations are shown in one dialog; newest checked date selects the visible label, stable input order breaks same-day ties. Identical public evidence entries are deduplicated. Exact session match rules unchanged. No separate check beside the time. Regression tests updated for all four categories, multiple sources and both views. No database modifications, new permissions, account publishing, or production-root changes. Future authenticated write path must enforce role/venue authorization server-side and record confirmer category, actor audit identity, timestamp and occurrence invalidation; public payload must omit private identity/contact data. Special-event ID verification remains a separate backend task. Browser regression run pending.

### Build 008 prerequisite: GPS backfill (2026-12-08)

Live anonymous audit: 176 published venues, 4 with coordinates, 172 missing (IA 89, NE 42, IL 22, MI 7, MN 5, IN 3, WI 4). All have street/city/state, some lack ZIP. Existing valid coordinates must be preserved. Government geocoding endpoints were inaccessible in this chat; no coordinate writes performed. Added read-only `scripts/geocode-venues.py` to pull fresh public addresses directly from existing REST API, submit a batch to US Census and export review CSV. Census provides interpolated street-range estimates, not verified building pins; do not auto-import or claim rooftop accuracy. Network execution is untested; no admin credentials, no changes to website or database, no new build number. Run from network-enabled Codespaces/local terminal: `python a2k-20/scripts/geocode-venues.py --state IA --output iowa-geocode-review.csv`. Omit --state for all. Output requires review and an address-point/venue-pin source before storing precise coordinates. Keep this prerequisite open; do not mark GPS complete. Future source/precision/date metadata and safe conditional updates must be designed before writing.

### GPS backfill progress — December 8, 2026 (evening)

- Owner supplied `venue-coordinates-for-sophie.csv` from Milo (176 original published venues). CSV rows matched the original DB IDs, names, slugs, addresses, cities, states and ZIP values. Owner manually supplied 13 coordinate corrections, preserving four existing pairs. Deleted owner-confirmed test record The Bus Depot after checking dependencies; now 175 published venues.
- Address validation of 134 preliminary candidates: normalized street abbreviations/directions, checked house number/street/city, available ZIP, approximate state bounding ranges and duplicate coordinates; retained two shared shopping-center pins for manual review (Bradley's on 50th and Bevy's Tavern). External address corroboration: https://www.uptownvfw.org/contact/ ; https://tailgatorslive.com/tailgatorsII/ ; https://www.1011now.com/2024/05/20/bennet-bar-owner-lives-out-his-dream-with-family-big-ten-tavern/ . These sources corroborate addresses, not exact coordinates.
- Imported 132 address-level candidates in a single guarded SQL update, using UUID and exact current identity/address fields, only published rows with both coordinates NULL, with expected count 132. Read back all 132 under anon role and confirmed each coordinate pair; confirmed the prior 17 pairs were unchanged. No schema, RLS, publication status, schedule, or frontend changes. Do not call these independent rooftop/entrance verifications; some are building/house-address matches, suites may share building locations, and source display strings can be truncated. Do not set karaoke confirmation badges based on GPS.
- Live coverage: 149/175 (85.1%). IA 75/90; NE 38/43; IL 20/22; MI 6/7; MN 3/5; IN 4/4; WI 3/4. 26 unresolved. Keep the GPS prerequisite open. Original file and DB audit are the import evidence; no automatic rollback or reimport, and never overwrite manual coordinates.
- Remaining review: Bradley's on 50th; The Chatterbox Pub; Alderman's Bar; Beach House Bar & Grill; Blue Sky Bar & Patio; Doug's Pub & Grub; La Bonita Mexican Grill & Cantina; Centerfield Sports Bar; Doc's Lounge; Sandy's; Studio 6 Karaoke Bar; Elray's Live & Dive; Studio 13 (Iowa City); Ruby's Pub & Grill; The Dock Bar and Grill; Bevy's Tavern; Starlite Lounge; The Thirsty Goat; Brando's Lincoln Park; Otter's Saloon; Corktown Taphouse; Bar Tini Lounge; Cocktails & Company; 1st Ave Tap; R Place Pub and Pizza; Maloney's Irish Pub.
- Build 007 is still the latest frontend build; Build 008 remains in preparation. Verification recovery and browser regression testing are still pending.

### GPS backfill completed — December 8, 2026 (evening)

- Owner supplied Milo's `Venue coordinates Round 2 CSV.csv` for the remaining 26. Matched every row uniquely to current published venue name/city/state/ZIP and UUID, checked street/suite formatting, state coordinate bounds and duplicates against existing coordinates. One guarded SQL update filled all 26 previously NULL pairs; anonymous read-back verified every new pair and preserved all 149 previous pairs and their addresses.
- Corrected Studio 13 in Iowa City from 13 N Linn St to 13 S Linn St, corroborated by https://downtowniowacity.com/listings/studio-13/ . Kept Otter's Saloon's 617 Central Ave SE address per https://otterssaloon.com/ despite CSV proposing NE; coordinate corroboration https://karaokelocations.com/state/minnesota/city/minneapolis/venue/otter-s-saloon . Kept Studio 6's SE street designation per https://www.hellocedarrapids.com/directory/studio-6-karaoke-bar/ . La Bonita address corroborated by https://labonitaiowa.com/ .
- Accepted documented shared building pin for Bradley's on 50th (Suite 203) and Bevy's Tavern (Suite 206), preserving distinct venue IDs and suite addresses. Blue Sky Bar & Patio has complex-level coordinates rather than a business/entrance pin; its address is corroborated by https://www.blueskyomaha.com/ . Do not fabricate offsets or claim independent entrance-level verification. Round 2 coordinates rely on supplied geocoder output and selected external address checks, not exhaustive independent pin inspection.
- Live anonymous coverage is now 175/175 published venues (100% populated): IA 90, NE 43, IL 22, MI 7, MN 5, IN 4, WI 4. GPS backfill prerequisite complete at address/building-level precision; future venue submissions should capture and validate coordinates. Distance calculations and location UI are not implemented/tested yet. No schema, RLS, schedule, publication status or frontend changes in this batch. GPS is not karaoke-event verification.
- Build 007 remains latest frontend build. Build 008 still requires historical event-confirmation recovery and regression tests before release.

### Build 008 — staged event confirmation recovery (2026-12-08 evening)

Read-only audit of 27 upcoming published special events, their existing source notes and venue-local dates/times. Prepared 18 candidate event UUIDs with evidence method, original check date and digest of the reviewed event details/evidence; nine occurrences at four venues held for further review. Original flyers/messages were not independently reopened; do not treat manifest as live verification. Candidate types default to Addicted to Karaoke-reviewed, not direct profile confirmation. Staged additive SQL at `database/verification-recovery/event-verification.sql`, candidate manifest `recovery-candidates.json`, and rollback-only fixture test `event-verification-test.sql`. No production schema or data changes; test not executed yet. The proposed column `event_verification` is an array on the event itself, protected by an invoker trigger against client writes; changed title/date/time/host/venue/timezone/status/evidence/description clears proof. Current venue guards/RLS and publication flows untouched. Before deployment: test on dev/rollback transaction, verify public read and authorized/unauthorized write behavior, validate digest and original sources, add guarded recovery SQL, connect event-only metadata in 2.0 renderer (never inherit weekly badge), preserve legacy recurring records, and run browser tests. Build 007 remains live. GPS already complete; no new preview deployment.

### Build 008 — isolated verification guard testing (2026-12-08 evening)

Ran the staged guard function body in PostgreSQL 17.11 against a temporary copy of the event table (including defaults and constraints), with the candidate event_verification column and a temporary trigger function. Granted temporary fixture access to anon/authenticated solely for role tests. All assertions passed: valid trusted proof, nine edits (title, start, end, host, venue, timezone, source note, source URL, description) invalidate proof; unpublish clears proof and republish does not restore it; invalid occurrence date and unknown source rejected; authenticated role cannot set/clear proof directly or insert a forged confirmation; ordinary authenticated edit clears proof; anon cannot forge proof. Transaction rolled back. No live schema installed, no event rows updated. This tests the guard logic, not actual production RLS/API integration or browser rendering. Development branch list was empty; no new paid branch provisioned. Before permanent migration, confirm backup/rollback readiness, verify real RLS and column visibility and trigger execution privileges, then apply guarded recovery and test preview.

Founder supplied new Elray's official Dec 2 Facebook screenshot supporting a 9 PM start, combined with saved calendar dates Dec 9/16; two additional recovery candidates pending manifest update and digest recheck, not live proof. Hawk Heaven screenshot confirms contest but lacks hours. Keep seven remaining uncertain occurrences published without new confirmation. Recheck dates at execution because Vickie's Dec 8 show has now started and is no longer in the future-only set. Do not invent dates, hours or source identities. No frontend build increment.
