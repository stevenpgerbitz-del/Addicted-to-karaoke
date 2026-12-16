# Root cutover candidate — 2.0 Build 082

The root release is packaged independently of the /a2k-20/ preview.
Regenerate the checked-in root pages and /a2k-live/ snapshot with
`python3 a2k-20/scripts/build-release.py` from a clean checkout, then rerun
the root and preview browser suites. The builder intentionally consumes the
tested checked-in preview pages instead of the older fragment generator.

- Root pages: Home, Find Karaoke, venue and host profiles, sign-in, member dashboard.
- The original legacy app remains at /legacy.html (same relative asset layout).
  Existing member directory, exact dated links, account setup, reviews and
  management functions remain accessible there. /management.html forwards to
  the existing role-checked profile; the management design mock remains preview-only.
- Old root fragments are handled by /a2k-live/js/root-entry.js. Auth callbacks
  remain on the existing auth-capable legacy shell; root query profile URLs
  resolve directly with HTTP 200 on static hosting.
- Original main head: a9d2260152ea74bb01a9fe684e988846be7ca5f5.
  Saved independently as branch a2k-legacy-production-2026-12-16.
- No backend migration or bucket policy change. The existing avatar bucket is
  still public; the member settings correctly disclose this limitation.
  Storage hardening and its real audience acceptance remain a separate gated change.
- No management redesign or synthetic public review submission.
- Analytic counts use existing aggregate-only GoatCounter setup and a separate
  production route namespace. No account or query/identity data is transmitted.

## Deployment and rollback

Only promote the exact passing candidate against the preserved main SHA.
Preserve CNAME, legacy files, database, marketing/QR route, review route and preview.
After GitHub Pages deploys, verify the real domain and legacy/preview links.
Real account-provider and moderation checks still require an authorized user
session; fixtures must not be described as live account acceptance.

If root fails, create a rollback commit whose tree matches the preserved main
tree, parented on the then-current main head (no force-push and no data changes).
Verify the Pages deployment and live domain. Do not revert unrelated user changes.
