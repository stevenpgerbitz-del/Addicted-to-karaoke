# Build 077 — Avatar access migration design

Status: read-only audit and proposed implementation; not deployed.
Date: 2026-12-14.

## Verified baseline

- The production member-avatars bucket is public, limited to 2 MiB per file.
- All six stored objects have canonical member-ID/avatar.jpg paths and match their owning profile's avatar_path.
- Storage SELECT currently permits anon and authenticated roles without profile-audience checks. Insert, update and delete are scoped to the caller's folder.
- Profile and preference SELECT policies already distinguish registered members from anonymous-authenticated review sessions.
- Confirmed direct URL consumers: preview js/member.js and js/host-profile.js; legacy index.html, kj-host-profile.js, desktop-members.js, user-management-v2.js and review-experience.js. Legacy a2k-member-setup-live.js uploads and resets the profile reference. Additional loaded scripts, cached clients and deployed versions require verification; this is not an exhaustive audit.

## Proposed contract

Use one reusable avatar resolver for each frontend, with existing default illustrations as fallback. Resolve only the exact canonical avatar path. For private storage, use short-lived signed URLs issued under storage SELECT policies; never expose a service-role key. Use the signed URL directly rather than transforming it or logging its token. Clear prior account images and discard stale asynchronous responses on identity changes.

Proposed policy, subject to fixture tests and review:

| Viewer | Own image | Other public profile | Other members-only profile | Other private profile |
| --- | --- | --- | --- | --- |
| Guest | N/A | Allowed with explicit show_photo | Denied | Denied |
| Anonymous review session | Denied | Allowed with explicit show_photo | Denied | Denied |
| Registered member | Allowed | Allowed with explicit show_photo | Allowed with explicit show_photo | Denied |

Non-owner access additionally requires the profile to reference the exact object; missing preferences fail closed. Directory opt-out governs listing, not direct profile visibility. Owner upload/read/update must also work before the profile reference exists; test the canonical path and registered identity. Management access is not an automatic bypass: inventory verified authorization requirements before adding any privileged exception. Do not alter existing public review text. Existing signed links may remain valid until expiry, and previously downloaded/cached public images cannot be recalled. Proposed initial expiry is 60 seconds; test actual CDN/cache behavior.

## Staged execution

1. Finish consumer inventory, including active legacy scripts, management, reviews and service-worker behavior.
2. Implement and test a shared asynchronous resolver on the isolated preview; maintain existing photo save/reset behavior. Test with an isolated private-bucket fixture without touching the live bucket.
3. Prepare compatibility changes for the current production frontend and a rollback-ready release. Test owner upload, replacement, reset, and all viewer combinations, including anonymous review auth, missing preferences, cross-user access and stale sessions.
4. Obtain founder acceptance before coordinated production changes. Retain existing six objects; use supported Storage APIs to configure bucket privacy, not direct object-table manipulation. Replace the broad SELECT policy with tested audience/owner conditions and verify real API access as each role.
5. Validate that direct public URLs fail, authorized pictures load, and default images remain usable across both versions. Do not restore broad public access as a routine rollback; use a compatible prior frontend or default-image fallback while retaining privacy. Explicitly disclose any unavoidable privacy regression before considering it.
6. Record actual results, security limitations and rollback steps in the handoff. No new individual privacy switches before enforcement passes.

## References

- https://supabase.com/docs/guides/storage/buckets/fundamentals
- https://supabase.com/docs/reference/javascript/storage-from-createsignedurl
- https://supabase.com/docs/guides/storage/security/access-control

No app code, storage objects, policies or production routing changed during this checkpoint.
