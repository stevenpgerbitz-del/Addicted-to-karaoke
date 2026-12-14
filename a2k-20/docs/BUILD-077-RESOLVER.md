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
