'use strict';

// Native A2K dialog. Only the validation and submission service are shared with QR reviews.
(() => {
    const selector = '#hero-leave-review, #tab-leave-review, #home-review-link';
    if (typeof HTMLDialogElement === 'undefined' ||
        typeof HTMLDialogElement.prototype.showModal !== 'function') return;

    let dialog, opener, core, transport, modules, venues, venue, events = [];
    let step = 0, draft, locked = false, opening = false, revision = 0;
    let cancelVerification = null;
    const drafts = new Map();
    const $ = id => dialog.querySelector('#' + id);

    function node(tag, label, className) {
        const item = document.createElement(tag);
        if (label !== undefined) item.textContent = label;
        if (className) item.className = className;
        return item;
    }

    function button(label, callback, secondary = false) {
        const item = node('button', label, 'button' + (secondary ? ' button-secondary' : ''));
        item.type = 'button';
        item.addEventListener('click', callback);
        return item;
    }

    function loadModules() {
        if (!modules) modules = Promise.all([
            import('/review/review-core.js?v=080'),
            import('/review/review-turnstile.js?v=080')
        ]).then(() => {
            core = globalThis.atkReviewCore;
            transport = globalThis.atkReviewTransport;
        }).catch(error => {
            modules = null;
            throw error;
        });
        return modules;
    }

    function createDialog() {
        dialog = node('dialog', undefined, 'paper atk-review-modal');
        dialog.setAttribute('aria-labelledby', 'native-review-title');
        dialog.innerHTML = `
            <div class="native-review-header">
                <div>
                    <h2 id="native-review-title" tabindex="-1">Review your karaoke experience</h2>
                    <p id="native-review-venue" class="native-review-venue"></p>
                </div>
                <button type="button" id="native-review-close" class="button button-secondary" aria-label="Close review">Close</button>
            </div>
            <div id="native-review-progress" class="native-review-progress" aria-label="Review progress"></div>
            <div id="native-review-body" class="native-review-body"></div>
            <p id="native-review-error" role="status" aria-live="polite" class="native-review-error"></p>
            <div id="native-review-actions" class="native-review-actions"></div>
            <p class="native-review-note">No account required. Reviews are moderated before publication.</p>
        `;
        document.body.append(dialog);
        $('native-review-close').onclick = close;
        dialog.addEventListener('cancel', event => {
            if (transport?.busy()) event.preventDefault();
        });
        dialog.addEventListener('close', () => {
            revision++;
            document.documentElement.classList.remove('atk-review-modal-open');
            if (opener?.isConnected) opener.focus({preventScroll: true});
        });
    }

    function close() {
        if (!transport?.busy()) dialog.close();
    }

    function label(v) {
        return v.name + ' · ' + [v.city, v.state].filter(Boolean).join(', ');
    }

    function error(message = '') {
        $('native-review-error').textContent = message;
    }

    function setStep(next) {
        step = next;
        error();
        const progress = $('native-review-progress');
        progress.replaceChildren();
        progress.hidden = next === 5;
        const labels = locked ? ['Your visit', 'The venue', 'Karaoke', 'Finish'] :
            ['Choose venue', 'Your visit', 'The venue', 'Karaoke', 'Finish'];
        for (const [i, title] of labels.entries()) {
            const item = node('div', title, 'native-review-stage');
            const current = locked ? next - 1 : next;
            if (i <= current) item.classList.add('reached');
            if (i === current) item.setAttribute('aria-current', 'step');
            progress.append(item);
        }
        $('native-review-body').replaceChildren();
        $('native-review-actions').replaceChildren();
        $('native-review-venue').textContent = venue ? label(venue) : '';
        if (next === 0) renderPicker();
        else if (next === 1) renderVisit();
        else if (next === 2) renderRatings('venue');
        else if (next === 3) renderRatings('host');
        else if (next === 4) renderConfirmation();
        $('native-review-body').scrollTop = 0;
        $('native-review-title').focus({preventScroll: true});
    }

    function selectVenue(v) {
        venue = v;
        if (!drafts.has(v.id)) drafts.set(v.id, {
            date: core.localDate(), host: '', hostUnknown: false, role: '', ratings: {}, comment: ''
        });
        draft = drafts.get(v.id);
        events = [];
        const ticket = revision;
        readPublicRows('karaoke_special_events', {
            select: 'id,venue_id,host_name,start_at,timezone',
            venue_id: 'eq.' + v.id, status: 'eq.published'
        }).then(rows => {
            if (ticket !== revision || venue?.id !== v.id || !dialog.open) return;
            events = rows;
            if (step === 1) paintHosts();
        }).catch(() => {});
        setStep(1);
    }

    function renderPicker() {
        const body = $('native-review-body');
        body.innerHTML = `
            <h3>Where did you enjoy karaoke?</h3>
            <div class="field"><label for="native-review-search">Venue, city, state or ZIP</label>
                <input id="native-review-search" type="search" placeholder="Search karaoke venues"></div>
            <div class="field"><label for="native-review-picker">Select a venue</label>
                <select id="native-review-picker"></select></div>
        `;
        const search = $('native-review-search'), picker = $('native-review-picker');
        const status = node('p', '', 'secondary-text');
        status.setAttribute('role', 'status');
        let request = 0;
        function paint(list, nearby = false) {
            picker.replaceChildren(new Option('Choose a venue', ''));
            for (const item of list) {
                const distance = nearby && Number.isFinite(item.distance)
                    ? ' · ' + (item.distance < 0.1 ? '< 0.1' : item.distance.toFixed(1)) + ' mi away'
                    : '';
                picker.add(new Option(label(item) + distance, item.id));
            }
        }
        paint(core.searchVenues(venues, ''));
        search.oninput = () => {
            request++;
            near.disabled = false;
            near.textContent = 'Near me';
            status.textContent = '';
            error();
            paint(core.searchVenues(venues, search.value));
        };
        picker.onchange = () => error();
        const near = button('Near me', () => {
            if (!navigator.geolocation) return error('Location unavailable. Search by name or city.');
            const ticket = revision, attempt = ++request;
            const active = () => ticket === revision && attempt === request && step === 0 && dialog.open && picker.isConnected;
            near.disabled = true;
            near.textContent = 'Finding nearby venues…';
            status.textContent = 'Looking for karaoke near you…';
            error();
            const finish = () => {
                near.disabled = false;
                near.textContent = 'Near me';
            };
            const failed = () => {
                if (!active()) return;
                finish();
                status.textContent = '';
                error('Location unavailable or not allowed. Search by name or city.');
            };
            try {
                navigator.geolocation.getCurrentPosition(position => {
                    if (!active()) return;
                    const rows = core.nearest(venues, position.coords.latitude, position.coords.longitude);
                    search.value = '';
                    paint(rows, true);
                    finish();
                    if (rows.length) {
                        picker.value = rows[0].id;
                        status.textContent = rows.length + ' nearest venues found. The closest is selected. Confirm or choose another venue above.';
                    } else {
                        status.textContent = 'No nearby venues found. Search by name or city.';
                    }
                }, failed, {enableHighAccuracy: false, timeout: 10000, maximumAge: 60000});
            } catch {
                failed();
            }
        }, true);
        body.append(near, status);
        $('native-review-actions').append(button('Continue', () => {
            const selected = venues.find(v => v.id === picker.value);
            if (!selected) return error('Choose a venue.');
            request++;
            selectVenue(selected);
        }));
    }

    function paintHosts() {
        const list = $('native-review-host-suggestions');
        if (!list) return;
        list.replaceChildren();
        for (const name of core.hostSuggestions(venue, draft.date, events)) {
            list.append(button(name, () => {
                draft.host = name;
                draft.hostUnknown = false;
                $('native-review-host').value = name;
                $('native-review-host').disabled = false;
                $('native-review-unknown').checked = false;
            }, true));
        }
    }

    function renderVisit() {
        $('native-review-body').innerHTML = `
            <h3>Tell us about your night</h3>
            <div class="field">
                <label for="native-review-date">When did you visit?</label>
                <input type="date" id="native-review-date" required min="1900-01-01">
            </div>
            <div class="field">
                <label for="native-review-host">Who was hosting?</label>
                <div id="native-review-host-suggestions" class="native-review-choices"></div>
                <input id="native-review-host" maxlength="150" placeholder="Enter or select a host">
            </div>
            <label class="native-review-check">
                <input type="checkbox" id="native-review-unknown"> I'm not sure who hosted
            </label>
            <fieldset class="native-review-roles">
                <legend>What was your experience? <span>(optional)</span></legend>
                <div class="native-review-choices" id="native-review-roles"></div>
            </fieldset>
        `;
        const date = $('native-review-date'), host = $('native-review-host'), unknown = $('native-review-unknown');
        date.max = core.localDate();
        date.value = draft.date;
        host.value = draft.host;
        unknown.checked = draft.hostUnknown;
        host.disabled = unknown.checked;
        date.oninput = () => { draft.date = date.value; paintHosts(); };
        host.oninput = () => { draft.host = host.value; };
        unknown.onchange = () => {
            draft.hostUnknown = unknown.checked;
            host.disabled = unknown.checked;
            if (unknown.checked) { draft.host = ''; host.value = ''; }
        };
        const roles = $('native-review-roles');
        for (const [value, title] of [['singer', 'I sang'], ['spectator', 'I watched'], ['both', 'Both']]) {
            const choice = button(title, () => {
                draft.role = draft.role === value ? '' : value;
                for (const b of roles.children) b.setAttribute('aria-pressed', String(b.dataset.role === draft.role));
            }, true);
            choice.dataset.role = value;
            choice.setAttribute('aria-pressed', String(draft.role === value));
            roles.append(choice);
        }
        paintHosts();
        if (!locked) $('native-review-actions').append(button('Back', () => setStep(0), true));
        $('native-review-actions').append(button('Continue', () => {
            if (!date.value || !date.checkValidity()) return error('Choose a valid visit date.');
            if (!draft.hostUnknown && !draft.host.trim()) return error('Enter a host or choose “I’m not sure.”');
            setStep(2);
        }));
    }

    const microphone = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M6 10a6 6 0 0 0 12 0M12 16v6m-4 0h8"/></svg>';

    function renderRatings(category) {
        const body = $('native-review-body');
        const isVenue = category === 'venue';
        body.append(node('h3', isVenue ? 'Rate the venue' : 'Rate the karaoke experience'),
            node('p', '1 = Poor · 5 = Excellent · N/A or skip if not applicable.', 'secondary-text'));
        const order = isVenue
            ? ['atmosphere', 'staff_friendliness', 'cleanliness', 'menu_selection', 'food_taste', 'food_price']
            : ['sound_quality', 'song_selection', 'rotation_fairness', 'host_engagement'];
        const questions = order.map(key => core.questions.find(item => item[0] === key && item[2] === category));
        for (const [key, question] of questions) {
            const field = node('fieldset', undefined, 'native-review-rating');
            field.append(node('legend', question));
            const choices = node('div', undefined, 'native-review-rating-options');
            for (const value of [1, 2, 3, 4, 5, null]) {
                const choice = button('', () => {
                    if (Object.hasOwn(draft.ratings, key) && draft.ratings[key] === value) delete draft.ratings[key];
                    else draft.ratings[key] = value;
                    for (const b of choices.children) b.setAttribute('aria-pressed',
                        String(Object.hasOwn(draft.ratings, key) && String(draft.ratings[key]) === b.dataset.rating));
                }, true);
                choice.dataset.rating = String(value);
                choice.setAttribute('aria-label', value === null ? 'Not applicable' : value + ' out of 5');
                choice.setAttribute('aria-pressed', String(Object.hasOwn(draft.ratings, key) && draft.ratings[key] === value));
                if (value === null) choice.textContent = 'N/A';
                else { choice.innerHTML = microphone; choice.append(node('span', value)); }
                choices.append(choice);
            }
            field.append(choices);
            body.append(field);
        }
        $('native-review-actions').append(
            button('Back', () => setStep(isVenue ? 1 : 2), true),
            button('Continue', () => {
                // Neither category is mandatory on its own; at least one numeric rating overall.
                if (!isVenue && !Object.keys(core.validScores(draft.ratings)).length) {
                    return error('Choose at least one rating across the venue or karaoke questions.');
                }
                setStep(isVenue ? 3 : 4);
            })
        );
    }

    function renderConfirmation() {
        const body = $('native-review-body');
        body.append(node('h3', 'Ready to submit?'));
        const summary = node('dl', undefined, 'native-review-summary');
        for (const [key, value] of [
            ['Visit date', new Date(draft.date + 'T12:00:00Z').toLocaleDateString('en-US', {timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric'})],
            ['Host', draft.hostUnknown ? 'Not sure' : draft.host],
            ['Experience', ({singer: 'I sang', spectator: 'I watched', both: 'Both'})[draft.role] || 'Not specified'],
            ['Ratings', core.completionSummary(draft.ratings)]
        ]) summary.append(node('dt', key), node('dd', value));
        body.append(summary);
        const field = node('div', undefined, 'field');
        const caption = node('label', 'Anything else? (optional)');
        caption.htmlFor = 'native-review-comment';
        const comment = node('textarea');
        comment.id = 'native-review-comment';
        comment.rows = 3;
        comment.maxLength = 1500;
        comment.value = draft.comment;
        comment.oninput = () => { draft.comment = comment.value; };
        field.append(caption, comment);
        body.append(field);
        const identity = node('p', '', 'secondary-text');
        const box = node('div');
        const cancel = button('Cancel verification', () => cancelVerification?.(), true);
        cancel.hidden = true;
        body.append(identity, box, cancel);
        const back = button('Back', () => setStep(3), true);
        const submit = button('Submit review', () => {
            let request;
            try { request = core.experienceRequest(draft, venue.id); }
            catch (err) { return error(err.message); }
            transport.submit(request, {
                status: $('native-review-error'),
                box,
                controls: [back, submit, comment, $('native-review-close')],
                isActive: () => dialog.open && step === 4,
                onIdentity: refreshIdentity,
                setCancel(fn) { cancelVerification = fn; cancel.hidden = !fn; },
                onReceipt(id) {
                    drafts.delete(venue.id);
                    setStep(5);
                    $('native-review-body').append(node('h3', 'Thank you for your review!'),
                        node('p', 'Your review has been received and is awaiting moderation.'),
                        node('p', 'Review reference: ' + id, 'secondary-text'));
                    $('native-review-actions').append(button('Done', close));
                }
            });
        });
        function refreshIdentity() {
            const member = transport.member();
            identity.textContent = member ?
                'Signed in. Your review will be linked to your member account.' :
                'You are reviewing anonymously. No account is required. Anonymous reviews cannot be edited or claimed later.';
            submit.textContent = member ? 'Submit my review' : 'Submit anonymously';
        }
        $('native-review-actions').append(back, submit);
        refreshIdentity();
    }

    document.querySelectorAll(selector).forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
    document.addEventListener('click', async event => {
        const link = event.target instanceof Element ? event.target.closest(selector) : null;
        if (!link || !link.hasAttribute('href') || event.defaultPrevented ||
            event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const url = new URL(link.href, location.href);
        if (url.origin !== location.origin || url.pathname !== '/review/') return;
        event.preventDefault();
        if (opening || dialog?.open) return;
        opening = true;
        opener = link;
        try {
            if (!dialog) createDialog();
            $('native-review-body').textContent = 'Loading review…';
            $('native-review-progress').replaceChildren();
            $('native-review-actions').replaceChildren();
            $('native-review-venue').textContent = '';
            error();
            dialog.showModal();
            document.documentElement.classList.add('atk-review-modal-open');
            const ticket = ++revision;
            // Start loading the full venue directory only once the dialog is opened.
            // Fetch it alongside the review modules rather than waiting for them.
            const [, directory] = await Promise.all([
                loadModules(),
                publicVenues ?? getPublicVenues()
            ]);
            venues = directory;
            if (!dialog.open || ticket !== revision) return;
            const id = url.searchParams.get('venue');
            locked = Boolean(id);
            venue = null;
            if (id) {
                const selected = venues.find(v => v.id === id);
                if (!selected) throw new Error('This venue is no longer available for review.');
                selectVenue(selected);
            } else setStep(0);
        } catch (err) {
            if (dialog?.open) {
                $('native-review-body').textContent = 'Could not open the review form. Please close it and try again.';
                error(err.message);
            }
        } finally { opening = false; }
    });
})();
