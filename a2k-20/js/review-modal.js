'use strict';

// Reuse the same-origin review wizard without navigating away from the directory.
(() => {
    const selector = '#hero-leave-review, #tab-leave-review, #home-review-link';
    if (typeof HTMLDialogElement === 'undefined' ||
        typeof HTMLDialogElement.prototype.showModal !== 'function') {
        return; // Keep ordinary links as a browser-compatible fallback.
    }

    let dialog, frame, opener, closeButton, loadedUrl;
    document.querySelectorAll(selector).forEach(link => {
        link.setAttribute('aria-haspopup', 'dialog');
    });

    function createDialog() {
        dialog = document.createElement('dialog');
        dialog.className = 'atk-review-modal';
        dialog.setAttribute('aria-labelledby', 'atk-review-modal-title');
        const header = document.createElement('div');
        header.className = 'atk-review-modal-header';
        const heading = document.createElement('h2');
        heading.id = 'atk-review-modal-title';
        heading.textContent = 'Review your karaoke experience';
        closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'atk-review-modal-close';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', () => dialog.close());
        header.append(heading, closeButton);

        frame = document.createElement('iframe');
        frame.className = 'atk-review-modal-frame';
        frame.title = 'Karaoke review form';
        dialog.append(header, frame);
        document.body.append(dialog);

        dialog.addEventListener('close', () => {
            document.documentElement.classList.remove('atk-review-modal-open');
            if (opener?.isConnected) opener.focus({preventScroll: true});
        });

        window.addEventListener('message', event => {
            if (event.origin !== location.origin || event.source !== frame.contentWindow ||
                !dialog.open) return;
            if (event.data?.type === 'atk-review-close') {
                dialog.close();
                if (event.data.completed === true) {
                    frame.src = 'about:blank';
                    loadedUrl = null;
                }
            }
        });
    }

    document.addEventListener('click', event => {
        const link = event.target instanceof Element ? event.target.closest(selector) : null;
        if (!link || !link.hasAttribute('href') || event.defaultPrevented ||
            event.button !== 0 || event.ctrlKey || event.metaKey ||
            event.shiftKey || event.altKey) return;

        const url = new URL(link.href, location.href);
        if (url.origin !== location.origin || url.pathname !== '/review/') return;
        const preview = location.pathname.startsWith('/a2k-20/') ||
            new URL(document.baseURI).pathname.startsWith('/a2k-20/');
        url.searchParams.set('site', preview ? 'preview' : 'main');
        url.searchParams.set('embed', '1');

        if (!dialog) createDialog();
        opener = link;
        try {
            if (!dialog.open) dialog.showModal();
        } catch {
            return; // If the dialog cannot open, follow the original link.
        }
        event.preventDefault();
        document.documentElement.classList.add('atk-review-modal-open');
        if (loadedUrl !== url.href) {
            loadedUrl = url.href;
            frame.src = loadedUrl;
        }
        closeButton.focus();
    });
})();
