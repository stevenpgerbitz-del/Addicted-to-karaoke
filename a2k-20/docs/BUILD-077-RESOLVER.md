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
