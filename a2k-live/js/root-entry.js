'use strict';

// Root-only compatibility. New discovery links remain on the 2.0 site;
// unported account/member/date routes and provider callbacks stay on the
// existing authenticated shell. Never follow an arbitrary supplied URL.
(() => {
    function route() {
        const { pathname, search, hash } = location;
        if (pathname !== '/' && pathname !== '/index.html') return;
        const params = new URLSearchParams(search);
        const fragmentParams = new URLSearchParams(hash.slice(1));
        const authFields = ['code', 'access_token', 'refresh_token', 'error', 'error_code',
            'error_description', 'token_hash', 'type'];
        if (authFields.some(key => params.has(key) || fragmentParams.has(key))) {
            location.replace('/legacy.html' + search + hash);
            return;
        }
        const slug = hash.match(/^#venue\/([a-z0-9][a-z0-9-]{0,249})$/);
        if (slug) {
            location.replace('/venue.html?slug=' + encodeURIComponent(slug[1]));
            return;
        }
        if (hash === '#find/today') {
            location.replace('/find.html?night=tonight#find');
            return;
        }
        if (hash === '#signin') {
            location.replace('/signin.html');
            return;
        }
        // Preserve every other legacy fragment rather than guessing its semantics.
        if (hash && !['#home', '#main', '#top', '#community', '#state-directory', '#find'].includes(hash)) {
            location.replace('/legacy.html' + search + hash);
        }
    }
    route();
    window.addEventListener('hashchange', route);
})();
