const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createContext, runInContext } = require('node:vm');
const { setTimeout: delay } = require('node:timers/promises');

const id = '01234567-89ab-cdef-0123-456789abcdef';
const path = id + '/avatar.jpg';
const origin = 'https://example.supabase.co';
const signed = origin + '/storage/v1/object/sign/member-avatars/' + path + '?token=fixture';
const fallback = '/assets/a2k-avatar-microphone-theatrical.png';
const row = { host_user_id: id, avatar_path: path };
const script = name => readFileSync(require.resolve('../js/' + name), 'utf8');

function fixture(sign) {
    const images = [];
    const calls = [];
    const client = { storage: { from: bucket => ({
        createSignedUrl: (key, expiry) => {
            calls.push({ bucket, key, expiry });
            return sign();
        },
    }) } };
    const ctx = createContext({
        URL, setTimeout, client, publicApi: origin + '/rest/v1/',
        document: { querySelectorAll: () => images },
    });
    runInContext(script('avatar-resolver.js'), ctx);
    runInContext(script('show-data.js'), ctx);
    runInContext('configureScheduleAvatars(client)', ctx);
    function load(r, connected = true) {
        const image = { src: '', isConnected: connected };
        images.push(image);
        ctx.image = image;
        ctx.row = r;
        runInContext('loadScheduleAvatar(image, row)', ctx);
        return image;
    }
    return {
        images, calls, load,
        invalidate: () => runInContext('invalidateScheduleAvatars()', ctx),
    };
}

test('canonical visible schedule photo uses the signed resolver', async () => {
    const f = fixture(async () => ({ data: { signedUrl: signed } }));
    const image = f.load(row);
    assert.equal(image.src, fallback);
    await delay(20);
    assert.equal(image.src, signed);
    assert.deepEqual(f.calls, [{ bucket: 'member-avatars', key: path, expiry: 60 }]);
});

test('missing, foreign and detached rows retain fallback without signing', async () => {
    const f = fixture(async () => ({ data: { signedUrl: signed } }));
    const photos = [f.load({ ...row, avatar_path: null }),
        f.load({ ...row, avatar_path: 'foreign/avatar.jpg' }), f.load(row, false)];
    await delay(20);
    assert.equal(f.calls.length, 0);
    photos.forEach(image => assert.equal(image.src, fallback));
});

test('signing denial retains the default illustration', async () => {
    const f = fixture(async () => ({ error: new Error('denied') }));
    const image = f.load(row);
    await delay(20);
    assert.equal(image.src, fallback);
});

test('identity change clears displayed photos and rejects pending photos', async () => {
    let finish;
    let count = 0;
    const f = fixture(() => ++count === 1
        ? Promise.resolve({ data: { signedUrl: signed } })
        : new Promise(resolve => { finish = resolve; }));
    const displayed = f.load(row);
    const pending = f.load(row);
    await delay(20);
    assert.equal(displayed.src, signed);
    assert.equal(typeof finish, 'function');
    f.invalidate();
    finish({ data: { signedUrl: signed } });
    await delay(20);
    assert.equal(displayed.src, fallback);
    assert.equal(pending.src, fallback);
});

test('schedule signing is bounded to eight concurrent requests', async () => {
    const pending = [];
    const f = fixture(() => new Promise(resolve => pending.push(resolve)));
    for (let index = 0; index < 10; index++) f.load(row);
    await delay(20);
    assert.equal(f.calls.length, 8);
    for (const finish of pending.splice(0)) finish({ data: { signedUrl: signed } });
    await delay(20);
    assert.equal(f.calls.length, 10);
    for (const finish of pending) finish({ data: { signedUrl: signed } });
    await delay(20);
    assert.ok(f.images.every(image => image.src === signed));
});

test('all preview photo readers avoid public avatar URLs and load the resolver first', () => {
    const fs = require('node:fs');
    const base = require('node:path').join(__dirname, '..');
    for (const file of fs.readdirSync(base + '/js').filter(name => name.endsWith('.js'))) {
        const source = fs.readFileSync(base + '/js/' + file, 'utf8');
        assert.doesNotMatch(source, /object\/public\/member-avatars|member-avatars[^\n]*getPublicUrl/, file);
    }
    for (const [page, consumer] of [
        ['find', 'show-data'], ['venue', 'show-data'], ['signin', 'signin'],
        ['host', 'host-profile'], ['member', 'member'],
    ]) {
        const html = fs.readFileSync(base + '/' + page + '.html', 'utf8');
        const resolver = html.indexOf('src="js/avatar-resolver.js');
        const reader = html.indexOf('src="js/' + consumer + '.js');
        assert.ok(resolver >= 0 && reader > resolver, page);
    }
});
