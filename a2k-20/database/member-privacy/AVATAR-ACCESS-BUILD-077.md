# Build 077 — Avatar access migration design

Status: read-only audit and proposed implementation; not deployed.
Date: 2026-12-14.

## Verified baseline

- The production member-avatars bucket is public, limited to 2 MiB per file.
- All six stored objects have canonical member-ID/avatar.jpg paths and match their owning profile's avatar_path.
- Storage SELECT currently permits anon and authenticated roles without profile-audience checks. Insert, update and delete are scoped to the caller's folder.
- Profile and preference SELECT policies already distinguish registered members from anonymous-authenticated review sessions.
- Confirmed direct URL consumers: preview js/member.js and js/host-profile.js; legacy index.html, kj-host-profile.js, desktop-members.js, user-management-v2.js and review-experience.js. Legacy a2k-member-setup-live.js uploads and resets the profile reference. See the legacy source inventory below for the completed targeted repository scan; cached clients and deployed versions remain unverified.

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

## Legacy source inventory — 2026-12-14

Scanned all 82 root JavaScript files (61 loaded by root index.html and 21 not directly loaded), root HTML and standalone preview pages, review application JavaScript and SQL, committed Supabase functions and migrations, and Facebook/music bingo tool sources for avatar storage, avatar path, visibility, and service-worker references. Checked exact bucket references in context. This is a targeted static audit, not a general security review or a deployed-browser/cache audit.

### Active direct URL readers

| File | Relevant lines | Consumer |
| --- | --- | --- |
| index.html | 2513–2514 | Own member portrait; also uploads |
| kj-host-profile.js | 291–295, 350 | Karaoke host portrait |
| desktop-members.js | 151–158, 279–282, 464 | Member directory/profile portrait |
| desktop-vintage.js | 256–290 | Host portrait in desktop view |
| user-management-v2.js | 40–41 | Management member photo |
| venue-management-v2.js | 314–316 | Venue management contact photo |
| review-experience.js | 184–185, 235–242 | Review-related member portraits |

Seven legacy files contain direct public avatar readers (root HTML plus six scripts). Replace each with a permission-aware resolver or deliberate default-image fallback before private-bucket activation. Check both guest and signed-in paths. No direct avatar bucket reference found in the 21 inactive root scripts.

### Writers, preferences and deletion

- index.html line 2514: existing owner upload to canonical path.
- a2k-member-setup-live.js lines 145–154, 186: setup reset, upload and photo preference write.
- a2k-avatar-choices.js lines 44–45: reset profile reference; does not itself remove the object.
- a2k-member-v86.js line 259: photo visibility preference.
- supabase/functions/a2k-member-deletion/index.ts line 23: server deletion allowlist includes member-avatars.
- supabase/migrations/20261117_a2k_member_deletion.sql line 91: existing storage-file inventory includes member-avatars.
- member-setup-preview.html line 1127: photo preference reference in standalone preview; no direct bucket URL found.
- No conventional service-worker source or registration was found in the repository tree/root script scan; site.webmanifest does not implement one. Previously deployed caches, external scripts, and runtime behavior remain unverified.

### Exit criteria

Keep the current storage bucket and all objects unchanged during resolver development. Verify the owner upload/reset and deletion contracts, review author and venue contact behavior, and management permissions; use default illustrations where access is denied rather than introducing a broad privileged photo bypass. The legacy site is still production and requires compatibility before a shared storage change. No application code or database changes made by this audit.
