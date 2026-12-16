# A2K 2.0 — release validation handoff

Date: 2026-12-16 (Central time)

## Verified baseline

- Production/main: `a9d2260152ea74bb01a9fe684e988846be7ca5f5` (unchanged).
- Development: `a2k-build-077-avatar-resolver` at `c5bdd8d83832da31935b77115b05931f415c4f3c` (unchanged).
- Isolated validation code: `a2k-release-validation-082` at `772392ec81da2e2bfaeb5e233fbbb013d782f565`.

[Passing GitHub Actions run](https://github.com/stevenpgerbitz-del/Addicted-to-karaoke/actions/runs/49808331346): all three jobs succeeded. The earlier failed browser installation used an unsupported default runner; validation is pinned to Ubuntu 24.04 and Playwright 1.55.0. The branch workflow is test-only, with repository read permission and no deployment or production write operation.

- JS syntax, 13 avatar/resolver tests and 35 review-helper assertions passed.
- Chromium browser fixture suite passed: discovery, pagination, search, filtering, Near Me, venue details, links, responsive widths and layout switching.
- Chromium native review fixture suite passed: nearby venue, ratings, cancellation, failed-submission retry, receipt and close.
- Browser tests block unmatched external requests; the test results do not prove real OAuth, production storage access, moderation or live review receipt.
- Prior Build 076 owner acceptance (21/21) and Build 077 local storage checks (23) are historical evidence, not current-build live acceptance.

## Corrections on validation branch only

Two previously missed avatar readers in the schedule and sign-in account card now use the shared signed URL resolver. Schedule image loading uses the existing visibility-filtered RPC, canonical avatar paths, a bounded queue, detached/stale result guards and the fallback image. The account card invalidates its photo resolver on identity transitions. Six additional unit/static checks cover these corrections. No main/development merge or production database mutation occurred.

Read-only hosted DB inspection found the member-avatars bucket still public, with a broad public SELECT policy. Hosted private bucket validation remains necessary; never treat a fixture signature as actual hosted authorization. The visibility-filtered host RPCs were inspected, not exercised as each production user type.

## Go-live gates (open)

1. Reconcile the page generator with the checked-in HTML and update release/build labeling. Do not overwrite working pages indiscriminately. Rerun all browser and unit tests after reconciliation.
2. Current-build account acceptance: real email and Google sign-in/sign-out, callback/return path, member profile and portrait, privacy/preferences, saved venues/hosts, host directory/profile audiences, existing management and access controls. Use authorized test accounts. Keep 2.0 management mock out of the replacement scope; preserve the functional existing management area.
3. Hosted storage acceptance: rehearse public/member-only/hidden/owner/anonymous cases, unauthorized access and cache/stale URL behavior in an isolated environment. Use supported Storage API for bucket configuration. Back up and plan policy changes and rollback before switching hosted storage; do not enable privacy changes simply because fixture tests passed.
4. Review moderation and publication gate: authorized test review and approval/rejection in an isolated environment or a specifically approved controlled live test; no bogus community content left behind.
5. Cutover rehearsal: candidate root and legacy rollback directories; map existing hash links (including /#members and /#find routes), old venue/host deep links, preview canonical routes, root 404 redirects, service worker/assets, auth callback and safe return URLs, analytics and search indexing. Preserve the current root deployment and database. Keep /a2k-20 as a working dev preview. Test desktop and mobile landing, direct navigation, refresh, signed-in and signed-out states, rollback restoration.
6. Obtain owner acceptance of the root candidate; only then promote release and run post-deploy smoke checks. Roll back on failure. No new features until release.

**Current decision:** Not yet approved for root production cutover. Automated regressions are green; actual hosted account/storage/moderation acceptance and deployment rehearsal are outstanding.
