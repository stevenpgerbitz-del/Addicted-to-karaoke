(function (root) {
    'use strict';

    const fallback = root.A2KAvatar.DEFAULT_AVATAR;
    const memberIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const maxConcurrent = 8;
    const requests = new WeakMap();
    const queue = [];
    let active = 0;
    let revision = 0;
    let identity;
    let resolver;
    let resolverClient;

    function viewer() {
        const user = typeof authUser === 'undefined' ? null : authUser;
        return user?.id && !user.is_anonymous ? user.id : null;
    }

    function syncIdentity() {
        const current = viewer();

        if (identity === current) {
            return;
        }

        identity = current;
        revision += 1;
        resolver?.invalidate();

        for (const image of document.querySelectorAll('img[data-a2k-legacy-avatar]')) {
            image.src = fallback;
        }
    }

    function drain() {
        while (active < maxConcurrent && queue.length) {
            const job = queue.shift();
            active += 1;
            // Defer authenticated requests outside the auth-state callback.
            Promise.resolve().then(job).catch(() => {}).finally(() => {
                active -= 1;
                drain();
            });
        }
    }

    function load(image, memberId, avatarPath) {
        syncIdentity();
        const ticket = revision;
        const owner = viewer();
        const request = {};
        requests.set(image, request);
        image.dataset.a2kLegacyAvatar = '';
        image.loading = 'eager';
        image.src = fallback;
        image.addEventListener('error', () => {
            if (image.getAttribute('src') !== fallback) {
                image.src = fallback;
            }
        });

        if (typeof memberId !== 'string' || !memberIdPattern.test(memberId) ||
            avatarPath !== memberId + '/avatar.jpg') {
            return;
        }

        const stillCurrent = () =>
            ticket === revision && owner === viewer() &&
            requests.get(image) === request && image.isConnected;

        queue.push(async () => {
            if (!stillCurrent() || typeof authClient === 'undefined' || !authClient) {
                return;
            }

            const client = authClient;

            if (resolverClient !== client) {
                resolver?.invalidate();
                resolverClient = client;
                resolver = root.A2KAvatar.createAvatarResolver({
                    client,
                    storageOrigin: new URL(SUPABASE_URL).origin,
                });
            }

            // Check existing profile RLS and explicit preferences even while
            // the old bucket remains public. Management gets no bypass.
            const { data: profile, error: profileError } = await client
                .from('member_profiles')
                .select('user_id,avatar_path,profile_visibility')
                .eq('user_id', memberId)
                .maybeSingle();

            if (!stillCurrent() || profileError || profile?.user_id !== memberId ||
                profile.avatar_path !== avatarPath) {
                return;
            }

            if (owner !== memberId) {
                if (profile.profile_visibility !== 'public' &&
                    !(owner && profile.profile_visibility === 'members')) {
                    return;
                }

                const { data: preference, error } = await client
                    .from('member_public_preferences')
                    .select('user_id,show_photo')
                    .eq('user_id', memberId)
                    .maybeSingle();

                if (!stillCurrent() || error || preference?.user_id !== memberId ||
                    preference.show_photo !== true) {
                    return;
                }
            }

            const url = await resolver.resolve({ memberId, avatarPath });

            if (url && stillCurrent()) {
                image.src = url;
            }
        });

        // Rendering code often creates the image before attaching its parent.
        setTimeout(drain, 0);
    }

    root.A2KLegacyAvatar = Object.freeze({ load, syncIdentity });
})(window);
