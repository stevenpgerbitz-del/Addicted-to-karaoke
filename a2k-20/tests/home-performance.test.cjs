'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const production = process.env.A2K_TEST_ROOT === '1';
const base = production ? '/' : '/a2k-20/';
const scripts = path.resolve(__dirname, production ? '../../a2k-live/js' : '../js');
const publicSource = fs.readFileSync(path.join(scripts, 'public-data.js'), 'utf8');
const homeSource = fs.readFileSync(path.join(scripts, 'home.js'), 'utf8');
const reviewSource = fs.readFileSync(path.join(scripts, 'review-modal.js'), 'utf8');

const settle = () => new Promise(resolve => setImmediate(resolve));

function node(textContent = '') {
    return {
        textContent, children: [], hidden: false,
        append(...items) { this.children.push(...items); },
        replaceChildren(...items) { this.children = items; },
        setAttribute(key, value) { this[key] = value; },
    };
}

function page({ cache = new Map(), rows = [{ state: 'IA' }, { state: 'NE' }], community = { members: 10, reviews: 1 },
    failCoverage = false, failCommunity = false, failFull = false, home = true, url, blockedStorage = false } = {}) {
    const nav = node();
    const links = node();
    links.closest = () => nav;
    const nodes = {
        'state-links': links, 'state-directory': nav,
        'home-review-link': node(),
        'live-venue-count': node('—'), 'live-state-count': node('—'),
        'live-member-count': node('—'), 'live-review-count': node('—'),
    };
    if (!home) delete nodes['live-venue-count'];
    const requests = [];
    const full = [{ id: '1', name: 'Fixture Pub', state: 'IA', karaoke_schedule: [] }];
    let fullFailure = failFull;
    const context = vm.createContext({
        URL, URLSearchParams, AbortSignal,
        location: Object.assign(new URL(url || 'https://example.test' + base), {
            replace(target) { requests.push(['redirect', target]); }
        }),
        atkPreviewRoot: production ? '' : base,
        document: { getElementById: key => nodes[key] || null, createElement: () => node() },
        localStorage: {
            getItem(key) { if (blockedStorage) throw Error('blocked'); return cache.get(key) || null; },
            setItem(key, value) { if (blockedStorage) throw Error('blocked'); cache.set(key, value); },
        },
        fetch: async (url, options) => {
            const u = new URL(url);
            const fields = u.searchParams.get('select');
            const offset = Number(u.searchParams.get('offset') || 0);
            assert.equal(options.credentials, 'omit');
            if (u.pathname.endsWith('/venues')) {
                assert.equal(u.searchParams.get('published'), 'eq.true');
                assert.equal(u.searchParams.get('publication_status'), 'eq.published');
                assert.equal(u.searchParams.get('order'), 'id.asc');
                requests.push([fields, offset]);
                const result = fields === 'state' ? rows : full;
                const ok = fields === 'state' ? !failCoverage : !fullFailure;
                return { ok, status: ok ? 200 : 503, json: async () => result.slice(offset, offset + 200) };
            }
            assert.ok(u.pathname.endsWith('/rpc/atk_home_community_counts'));
            requests.push(['community', 0]);
            return { ok: !failCommunity, json: async () => [community] };
        },
    });
    vm.runInContext(publicSource, context);
    if (home) vm.runInContext(homeSource, context);
    return {
        context, cache, nodes, requests, nav,
        stateLinks: () => links.children.map(li => li.children[0].textContent),
        count: key => nodes['live-' + key + '-count'].textContent,
        getVenues: () => vm.runInContext('getPublicVenues()', context),
        recoverFull: () => { fullFailure = false; },
    };
}

test('Home requests state-only rows (including subsequent pages), and separate aggregate counts', async () => {
    const rows = Array.from({length: 200}, () => ({state: 'IA'})).concat([{ state: 'ne' }, { state: null }, { state: 'XX' }]);
    const a = page({ rows });
    await settle();
    assert.deepEqual(a.requests.sort(), [['community',0], ['state',0], ['state',200]]);
    assert.equal(a.count('venue'), '203');
    assert.equal(a.count('state'), '2');
    assert.equal(a.count('member'), '10');
    assert.equal(a.count('review'), '1');
    assert.deepEqual(a.stateLinks(), ['Iowa','Nebraska']);
    assert.deepEqual(JSON.parse(a.cache.get('a2k.home.summary.v1.coverage')).value, {venues:203,codes:['IA','NE']});
});

test('Warm Home paints cache immediately and replaces it after fresh results', async () => {
    const first = page();
    await settle();
    const second = page({ cache: first.cache, rows:[{state:'WI'}], community:{members:11,reviews:2} });
    assert.equal(second.count('venue'), '2');
    assert.equal(second.count('member'), '10');
    assert.deepEqual(second.stateLinks(), ['Iowa','Nebraska']);
    await settle();
    assert.equal(second.count('venue'), '1');
    assert.equal(second.count('member'), '11');
    assert.deepEqual(second.stateLinks(), ['Wisconsin']);
});

test('Failure keeps a recent cache, expired/corrupt entries do not create false counts', async () => {
    const first = page();
    await settle();
    const warm = page({cache:first.cache, failCoverage:true, failCommunity:true});
    await settle();
    assert.equal(warm.count('venue'), '2');
    assert.equal(warm.count('member'), '10');
    for (const [key, raw] of first.cache) {
        const entry = JSON.parse(raw);
        entry.savedAt -= 6 * 60 * 1000;
        first.cache.set(key, JSON.stringify(entry));
    }
    first.cache.set('a2k.home.summary.v1.community', 'broken');
    const stale = page({cache:first.cache, failCoverage:true, failCommunity:true});
    await settle();
    assert.equal(stale.count('venue'), '—');
    assert.equal(stale.count('member'), '—');
    assert.equal(stale.nav.hidden, true);
});

test('Independent groups, blocked storage, and real zero values are handled', async () => {
    const a = page({ failCoverage:true, community:{members:0,reviews:0}, blockedStorage:true });
    await settle();
    assert.equal(a.count('venue'), '—');
    assert.equal(a.count('member'), '0');
    assert.equal(a.count('review'), '0');
    const b = page({ rows:[], failCommunity:true });
    await settle();
    assert.equal(b.count('venue'), '0');
    assert.equal(b.count('state'), '0');
    assert.equal(b.count('member'), '—');
    assert.equal(b.nav.hidden, true);
});

test('Full records lazy-load on Home; shared request is retriable and successful result memoized', async () => {
    const a = page({ failFull:true });
    await settle();
    assert.ok(a.requests.every(([fields])=>fields==='state'||fields==='community'));
    // Native review's call site uses the same lazy loader, preserving its full record fields.
    assert.match(reviewSource, /Promise\.all\(\[\s*loadModules\(\),\s*publicVenues \?\? getPublicVenues\(\)/);
    await assert.rejects(a.getVenues(), /503/);
    a.recoverFull();
    const pending = a.getVenues();
    assert.equal(a.getVenues(), pending);
    assert.equal((await pending)[0].name, 'Fixture Pub');
    assert.equal(a.getVenues(), pending);
    assert.equal(a.requests.filter(([fields])=>fields.includes('karaoke_schedule')).length, 2);
});

test('Other pages retain the full-directory query and state links', async () => {
    const a = page({ home:false });
    await settle();
    assert.equal(a.requests.length, 1);
    assert.match(a.requests[0][0], /karaoke_schedule/);
    assert.deepEqual(a.stateLinks(), ['Iowa']);
});

test('Legacy regional Home URL redirects without firing summary or full-directory reads', async () => {
    const a = page({url:'https://example.test' + base + '?state=IA#find'});
    await settle();
    assert.deepEqual(a.requests, [['redirect','https://example.test' + base + 'find.html?state=IA#find']]);
});

test('Home leaves the review link pointing to the correct site context', async () => {
    const a = page();
    await settle();
    assert.equal(a.nodes['home-review-link'].href, '/review/?site=' + (production ? 'main' : 'preview'));
});
