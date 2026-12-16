(function (root) {
    'use strict';

    const DEFAULT_AVATAR = '/assets/a2k-avatar-microphone-theatrical.png';
    const SIGNED_URL_SECONDS = 60;
    const MEMBER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const BUCKET_NAME = /^[a-z0-9][a-z0-9-]*$/;

    function createAvatarResolver({
        client,
        storageOrigin,
        bucket = 'member-avatars',
    }) {
        const origin = new URL(storageOrigin);

        if (origin.protocol !== 'https:' || !BUCKET_NAME.test(bucket)) {
            throw new TypeError('Invalid avatar storage configuration');
        }

        let revision = 0;

        // Call on every identity change before clearing and rebuilding the UI.
        function invalidate() {
            revision += 1;
        }

        function isSignedAvatarUrl(value, path) {
            try {
                const url = new URL(value);
                return url.origin === origin.origin &&
                    !url.username && !url.password &&
                    url.pathname === `/storage/v1/object/sign/${bucket}/${path}` &&
                    Boolean(url.searchParams.get('token')) && !url.hash;
            } catch {
                return false;
            }
        }

        // The server must enforce storage access; this module is not authorization.
        // null means the identity changed: callers must discard the result.
        async function resolve({ memberId, avatarPath } = {}) {
            const requestedRevision = revision;

            if (typeof memberId !== 'string' || !MEMBER_ID.test(memberId) ||
                avatarPath !== `${memberId}/avatar.jpg`) {
                return DEFAULT_AVATAR;
            }

            try {
                const { data, error } = await client.storage
                    .from(bucket)
                    .createSignedUrl(avatarPath, SIGNED_URL_SECONDS);

                if (requestedRevision !== revision) {
                    return null;
                }

                if (!error && isSignedAvatarUrl(data?.signedUrl, avatarPath)) {
                    return data.signedUrl;
                }
            } catch {
                // Do not expose errors or signed tokens to the browser log.
            }

            return requestedRevision === revision ? DEFAULT_AVATAR : null;
        }

        return Object.freeze({ resolve, invalidate });
    }

    const api = Object.freeze({ createAvatarResolver, DEFAULT_AVATAR });

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.A2KAvatar = api;
    }
})(globalThis);
