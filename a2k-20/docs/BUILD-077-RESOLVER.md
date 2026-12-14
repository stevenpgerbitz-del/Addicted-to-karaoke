# Build 077 — avatar resolver checkpoint

- Added an isolated, four-space-indented resolver and seven Node unit tests.
- Local Node 22 syntax check and all seven mocked tests passed before upload.
- Test command from repository root: `node --test a2k-20/tests/avatar-resolver.test.cjs`.
- No page imports the module yet. No production deployment or database change.
- Signed URLs are only as secure as server-side storage permissions; the current public bucket remains public. The 60-second expiration is requested, not independently verified against CDN or live storage.
- Next: use a private fixture bucket with tested RLS, then wire the preview consumers with identity invalidation and per-render stale-result guards. Retain legacy compatibility and do not change live bucket access prematurely.
