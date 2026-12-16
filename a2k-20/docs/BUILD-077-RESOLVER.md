# Build 077 — avatar resolver checkpoint

- Added an isolated, four-space-indented resolver and seven Node unit tests.
- Local Node 22 syntax check and all seven mocked tests passed before upload.
- Test command from repository root: `node --test a2k-20/tests/avatar-resolver.test.cjs`.
- No page imports the module yet. No production deployment or database change.
- Signed URLs are only as secure as server-side storage permissions; the current public bucket remains public. The 60-second expiration is requested, not independently verified against CDN or live storage.
- Next: use a private fixture bucket with tested RLS, then wire the preview consumers with identity invalidation and per-render stale-result guards. Retain legacy compatibility and do not change live bucket access prematurely.

## Test checkpoint — 2026-12-14

- Re-ran local Node.js 22 unit tests: 7/7 passed.
- Executed a read-only PostgreSQL CTE with 24 synthetic permission cases: 24/24 matched expected outcomes (guest, registered member, anonymous review session, owner, hidden/missing preferences, reset/new upload, canonical path and unknown audience).
- This validates the proposed boolean policy logic only; it is not an installed RLS policy or a live Storage API fixture. No private bucket or synthetic auth accounts were created. The available connector has no Storage object/bucket operations; do not manipulate storage metadata directly.
- Verified production member-avatars remains public, six objects, 2 MiB limit, original public read policy still present. No database writes or website changes.
- Supabase Smart CDN documentation warns that token expiry and cache TTL are independent: cached signed URLs can remain accessible beyond expiry. Test actual cache behavior; do not promise immediate revocation or a hard 60-second access limit. Reference: https://supabase.com/docs/guides/storage/cdn/smart-cdn
- Next: isolated private-bucket fixture via supported Storage API or local Supabase stack, with real role-based signing/download, upload/reset and expiry/cache tests, then preview integration. Build 077 remains open.

## Local integration fixture checkpoint — 2026-12-14

- Prepared a standalone Node 22 local Storage API test harness (avatar-storage.local.cjs, supplied as a conversation download; not committed to this branch). It creates uniquely named synthetic accounts, a private test bucket, fixture-only RLS policies and a dummy JPEG using a running local Supabase stack, tests signing, read access, upload/upsert, reset, and local token expiry, and attempts cleanup in a finally block.
- Syntax check passed; resolver unit tests rerun 7/7. The harness correctly stopped before any network access when supplied a simulated hosted API URL. Actual integration run stopped at missing CLI (ENOENT); no integration cases executed. This environment also lacks Docker and psql.
- Run only on a disposable local Supabase stack with CLI, psql, Node 22 and anonymous sign-ins enabled. The script obtains local status JSON and rejects non-loopback endpoints; no hosted credentials are required. Local cache behavior does not establish CDN revocation guarantees. No real member pictures or production permissions have changed.
- Build 077 is still open: execute actual local Storage tests, then integrate the resolver and validate the complete site before any coordinated production change.

## Founder local Storage API acceptance — 2026-12-14

- Steve installed PostgreSQL client 16.16 in Codespaces; Docker 29.9.2, Node 24.22.2 and Supabase CLI 3.6.0 via npx were verified. Initialized a separate ~/a2k-storage-test project, enabled anonymous authentication in local config only, and started the standard local stack.
- Updated the downloaded harness invocation to use npx --yes supabase@3.6.0. Founder terminal output confirms all 23 local Storage API checks passed: owner upload before profile creation, other-member overwrite denial, owner replacement, public/members/private access for guest/anonymous reviewer/registered member/owner, hidden and missing preference denial, reset behavior, direct public URL denial, owner signing, unauthenticated signed download, and locally expired URL denial.
- Combined recorded checks: 7 mocked resolver unit tests + 24 synthetic SQL predicate cases + 23 actual local Storage API checks = 54/54. Local Storage tests were run by founder, not independently reproduced by assistant. This tests fixture policies, not deployed production policy or full frontend integration. Hosted CDN behavior remains unverified. Harness is local-only and not yet committed; cleanup not independently checked.
- No production storage or application changes. Keep isolated branch; next implement preview consumer integration and legacy compatibility, with regression checks before any production policy change. Build 077 remains open.

## Member portrait integration — 2026-12-14

- Isolated branch only: owner portrait initial load and confirmed upload/reset now request a signed URL via the shared resolver. Existing image preloading and fallback remain. Reserve render sequence before signing; invalidate resolver on account clear, discard stale signing and image results. Load the resolver before member.js in both generated member.html and the source generator; cache-bust both scripts.
- Favorite-host photos and public host pages deliberately remain separate follow-up changes. The production bucket is still public; this change does not itself enforce privacy. No production deployment, database change, or founder browser acceptance.
- Existing compressed member.js code retained outside the focused change; formatting-only cleanup remains separate.

## Host and favorite-host integration — 2026-12-14

- On isolated branch, host directory and host profile now use shared signed avatar resolver; favorite-host cards use the same resolver. Retain explicit show_photo, visible audience, directory and canonical path checks. Limit concurrent signing to eight; invalidate on identity change, clear host cover and discard stale results. Host thumbnails request eager loading to reduce expired URLs before first fetch; venue photos remain unchanged. Large-directory signing latency, delayed loading in hidden favorite tabs, and URL refresh need browser validation. No automatic retry or guarantee of immediate revocation.
- Both preview JS files have no direct public member-avatar URL construction. Generated host page and generator load resolver before host script. Existing member script already uses build 077 cache stamp on isolated branch; no deployment yet.
- JavaScript syntax and isolated mocked source/guard checks passed; no real browser or hosted Storage testing. The shared bucket is still public and server-side production privacy is not yet enforced. Legacy seven reader files still need compatibility handling before any policy change. Existing compact source is not globally reformatted; new code follows surrounding indentation. No production or database changes.

## Legacy compatibility — 2026-12-14

- Replaced the seven audited legacy public avatar readers with one shared adapter over the existing signed resolver. All third-party images require a currently visible profile, matching canonical path, and explicit show_photo. Management uses the same visibility checks (no privileged bypass); a generic microphone picture replaces inaccessible images, including some previously visible management portraits. Existing upload/reset/delete and other content unchanged. Bound signing/lookup concurrency to eight, discard stale requests and clear displayed signed images on identity change. Script cache stamps updated. No production merge or deployment.
- Syntax and targeted source checks only at this checkpoint. Browser testing, large directory latency, and actual production policy remain outstanding; no claim of immediate signed URL revocation. Current main has a later upload commit; reconcile branch with main without overwriting unrelated changes before any release.

### Legacy adapter validation and browser checkpoint

- 13/13 mocked adapter checks passed (guest public/members, registered members, anonymous reviewer, private owner/other, hidden/missing preference, reset path, malformed path, stale account pending/displayed images, detached image). All eight inline root scripts and seven changed standalone JS files compiled; seven audited reader files passed direct-public-URL removal checks. The initial mock environment lacked a URL implementation; rerun with URL stub passed. These are not end-to-end browser tests.
- Confirmed main's later commit a9d2260 adds only avatar-storage.local.cjs at root; preserve/reconcile this change before merge.
- Browser preview: use a separate detached Git worktree from origin/a2k-build-077-avatar-resolver, serve privately on Codespaces port 8080, verify both root and /a2k-20/ pages. These frontends still target the production backend, so start with read-only navigation, never change member data solely for a preview test, and use synthetic fixtures for writes. Confirm account login flow and allowed origin before signed-in tests. Production private bucket policy and hosted cache validation remain pending.
