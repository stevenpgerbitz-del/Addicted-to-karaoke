const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAvatarResolver, DEFAULT_AVATAR } = require('../js/avatar-resolver.js');

const storageOrigin = 'https://example.supabase.co';
const memberId = '01234567-89ab-cdef-0123-456789abcdef';
const avatarPath = `${memberId}/avatar.jpg`;
const signedUrl = `${storageOrigin}/storage/v1/object/sign/member-avatars/${avatarPath}?token=test`;
const request = { memberId, avatarPath };

function fixture(response) {
    const calls = [];
    const client = {
        storage: {
            from(bucket) {
                return {
                    createSignedUrl(path, seconds) {
                        calls.push({ bucket, path, seconds });
                        return response();
                    },
                };
            },
        },
    };

    return { resolver: createAvatarResolver({ client, storageOrigin }), calls };
}

test('requests canonical path and 60-second signed URL', async () => {
    const { resolver, calls } = fixture(() => ({ data: { signedUrl } }));
    assert.equal(await resolver.resolve(request), signedUrl);
    assert.deepEqual(calls, [{ bucket: 'member-avatars', path: avatarPath, seconds: 60 }]);
});

test('rejects missing, foreign or noncanonical paths without storage access', async () => {
    const { resolver, calls } = fixture(() => { throw new Error('Unexpected call'); });
    for (const path of [null, '', 'other/avatar.jpg', `${memberId}/../avatar.jpg`, `${avatarPath}?x=1`]) {
        assert.equal(await resolver.resolve({ memberId, avatarPath: path }), DEFAULT_AVATAR);
    }
    assert.equal(await resolver.resolve({ memberId: 'invalid', avatarPath }), DEFAULT_AVATAR);
    assert.equal(await resolver.resolve(), DEFAULT_AVATAR);
    assert.equal(calls.length, 0);
});

test('denied or failed storage requests use the default image', async () => {
    for (const response of [() => ({ error: { message: 'Denied' } }), () => ({}), () => { throw new Error('Offline'); }]) {
        assert.equal(await fixture(response).resolver.resolve(request), DEFAULT_AVATAR);
    }
});

test('rejects unexpected URL origin, path, scheme and missing token', async () => {
    const invalidUrls = [
        signedUrl.replace(storageOrigin, 'https://other.example'),
        signedUrl.replace('https:', 'http:'),
        signedUrl.replace('/sign/', '/public/'),
        signedUrl.replace(avatarPath, 'another/avatar.jpg'),
        signedUrl.split('?')[0],
        `${signedUrl}#fragment`,
        'javascript:alert(1)',
        null,
    ];
    for (const value of invalidUrls) {
        const { resolver } = fixture(() => ({ data: { signedUrl: value } }));
        assert.equal(await resolver.resolve(request), DEFAULT_AVATAR);
    }
});

test('identity change discards pending success and permits a fresh request', async () => {
    let finish;
    const { resolver } = fixture(() => new Promise(resolve => { finish = resolve; }));
    const pending = resolver.resolve(request);
    resolver.invalidate();
    finish({ data: { signedUrl } });
    assert.equal(await pending, null);
    const fresh = resolver.resolve(request);
    finish({ data: { signedUrl } });
    assert.equal(await fresh, signedUrl);
});

test('identity change discards pending errors', async () => {
    let fail;
    const { resolver } = fixture(() => new Promise((resolve, reject) => { fail = reject; }));
    const pending = resolver.resolve(request);
    resolver.invalidate();
    fail(new Error('Offline'));
    assert.equal(await pending, null);
});

test('rejects insecure origin and malformed bucket configuration', () => {
    assert.throws(() => createAvatarResolver({ storageOrigin: 'http://example.com' }), TypeError);
    assert.throws(() => createAvatarResolver({ storageOrigin, bucket: '../unsafe' }), TypeError);
});
