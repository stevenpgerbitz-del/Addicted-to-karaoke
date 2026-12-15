'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const bucket = `a2k077-${suffix}`;
const schema = `a2k077_${suffix}`;
const table = `${schema}.profiles`;
const policy = `${schema}_avatar`;
const users = [];
const files = [];
let checks = 0;
let bucketCreated = false;
let schemaCreated = false;
let api;
let db;
let anonKey;
let serviceKey;

function localUrl(value, protocols) {
    const url = new URL(value);
    if (!protocols.includes(url.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        !url.port) {
        throw new Error('Refusing a non-local or unqualified endpoint');
    }
    return url;
}

function initialize() {
    const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }));
    api = localUrl(status.API_URL, ['http:', 'https:']).origin;
    db = localUrl(status.DB_URL, ['postgres:', 'postgresql:']).href;
    anonKey = status.ANON_KEY;
    serviceKey = status.SERVICE_ROLE_KEY;
    if (!anonKey || !serviceKey) {
        throw new Error('Local CLI status must include legacy local anon and service-role JWTs');
    }
}

function sql(statement) {
    execFileSync('psql', ['-X', '-v', 'ON_ERROR_STOP=1', db], {
        input: statement, stdio: ['pipe', 'pipe', 'pipe'],
    });
}

async function request(path, { token = anonKey, method = 'GET', body, headers = {} } = {}) {
    const url = new URL(path, api);
    if (url.origin !== api) throw new Error('Refusing external request');
    const response = await fetch(url, {
        method, redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: {
            apikey: token === serviceKey ? serviceKey : anonKey,
            Authorization: `Bearer ${token}`,
            ...headers,
            ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body,
    });
    return response;
}

async function json(path, options) {
    const response = await request(path, options);
    if (!response.ok) throw new Error(`Local API request failed: HTTP ${response.status}`);
    return response.json();
}

function denied(response) {
    return [400, 401, 403, 404].includes(response.status);
}

function check(label, condition) {
    assert.ok(condition, label);
    checks += 1;
    console.log(`PASS ${label}`);
}

async function registeredUser(label) {
    const email = `${label}-${suffix}@example.invalid`;
    const password = randomUUID() + 'Aa1!';
    const created = await json('/auth/v1/admin/users', {
        token: serviceKey, method: 'POST', body: { email, password, email_confirm: true },
    });
    const id = created.id ?? created.user?.id;
    assert.match(id, /^[0-9a-f-]{36}$/);
    users.push(id);
    const session = await json('/auth/v1/token?grant_type=password', {
        method: 'POST', body: { email, password },
    });
    assert.equal(session.user.id, id);
    return { id, token: session.access_token };
}

async function sign(path, token, expiresIn = 60) {
    return request(`/storage/v1/object/sign/${bucket}/${path}`, {
        token, method: 'POST', body: { expiresIn },
    });
}

function profile(id, audience, showPhoto, referenced = true) {
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.ok(['public', 'members', 'private'].includes(audience));
    const path = referenced ? `'${id}/avatar.jpg'` : 'null';
    const preference = showPhoto === null ? 'null' : String(Boolean(showPhoto));
    sql(`insert into ${table} values ('${id}', ${path}, '${audience}', ${preference})
        on conflict (user_id) do update set avatar_path = excluded.avatar_path,
        audience = excluded.audience, show_photo = excluded.show_photo;`);
}

async function main() {
    initialize();
    const owner = await registeredUser('owner');
    const member = await registeredUser('member');
    const anonymous = await json('/auth/v1/signup', { method: 'POST', body: { data: {} } });
    assert.match(anonymous.user.id, /^[0-9a-f-]{36}$/);
    users.push(anonymous.user.id);
    assert.equal(anonymous.user.is_anonymous, true);

    await json('/storage/v1/bucket', {
        token: serviceKey, method: 'POST', body: { id: bucket, name: bucket, public: false },
    });
    bucketCreated = true;
    sql(`begin;
        create schema ${schema};
        create table ${table} (
            user_id uuid primary key, avatar_path text, audience text, show_photo boolean
        );
        alter table ${table} enable row level security;
        grant usage on schema ${schema} to anon, authenticated;
        grant select on ${table} to anon, authenticated;
        create policy fixture_read on ${table} for select to anon, authenticated
            using (user_id = (select auth.uid()) or audience = 'public' or
                (audience = 'members' and (select auth.uid()) is not null and
                coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true'));
        create policy ${policy}_select on storage.objects for select to anon, authenticated
            using (bucket_id = '${bucket}' and name ~ '^[0-9a-f-]{36}/avatar\\.jpg$' and (
                (name = (select auth.uid())::text || '/avatar.jpg' and
                    coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true') or
                exists (select 1 from ${table} p where p.avatar_path = storage.objects.name
                    and p.avatar_path = p.user_id::text || '/avatar.jpg' and p.show_photo is true
                    and (p.audience = 'public' or (p.audience = 'members' and
                        (select auth.uid()) is not null and
                        coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true')))
            ));
        create policy ${policy}_insert on storage.objects for insert to authenticated
            with check (bucket_id = '${bucket}' and name = (select auth.uid())::text || '/avatar.jpg'
                and coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true');
        create policy ${policy}_update on storage.objects for update to authenticated
            using (bucket_id = '${bucket}' and name = (select auth.uid())::text || '/avatar.jpg'
                and coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true')
            with check (bucket_id = '${bucket}' and name = (select auth.uid())::text || '/avatar.jpg'
                and coalesce((select auth.jwt())->>'is_anonymous', 'false') <> 'true');
        commit;`);
    schemaCreated = true;
    const path = `${owner.id}/avatar.jpg`;
    files.push(path);
    // A generated one-pixel JPEG contains no real member photo.
    const upload = token => request(`/storage/v1/object/${bucket}/${path}`, {
        token, method: 'POST', body: Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC3RRRXlnqH/9k=', 'base64'),
        headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': 'max-age=0' },
    });
    check('owner can upload before profile exists', (await upload(owner.token)).ok);
    check('other member cannot overwrite owner object', denied(await upload(member.token)));
    check('owner can replace object', (await upload(owner.token)).ok);
    for (const audience of ['public', 'members', 'private']) {
        profile(owner.id, audience, true);
        for (const [label, token, allowed] of [
            ['guest', anonKey, audience === 'public'],
            ['anonymous reviewer', anonymous.access_token, audience === 'public'],
            ['registered member', member.token, audience !== 'private'],
            ['owner', owner.token, true],
        ]) {
            check(`${audience}: ${label}`, allowed ? (await sign(path, token)).ok : denied(await sign(path, token)));
        }
    }
    profile(owner.id, 'public', false);
    check('hidden photo denies guest', denied(await sign(path, anonKey)));
    profile(owner.id, 'public', null);
    check('missing preference denies guest', denied(await sign(path, anonKey)));
    profile(owner.id, 'public', true, false);
    check('reset denies guest', denied(await sign(path, anonKey)));
    check('reset preserves owner access', (await sign(path, owner.token)).ok);
    check('direct public URL denied', denied(await request(`/storage/v1/object/public/${bucket}/${path}`)));
    const signed = await sign(path, owner.token, 5);
    check('owner can sign private object', signed.ok);
    const payload = await signed.json();
    const relative = payload.signedURL ?? payload.signedUrl;
    assert.equal(typeof relative, 'string');
    const signedPath = relative.startsWith('/object/') ? `/storage/v1${relative}` : relative;
    const downloadUrl = new URL(signedPath, api);
    assert.equal(downloadUrl.origin, api);
    assert.equal(downloadUrl.pathname, `/storage/v1/object/sign/${bucket}/${path}`);
    const download = () => fetch(downloadUrl, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
    check('signed object can be downloaded without authentication', (await download()).ok);
    await new Promise(resolve => setTimeout(resolve, 6500));
    check('expired signed URL denied locally', denied(await download()));
}

async function cleanup() {
    const failures = [];
    async function attempt(label, action) {
        try { await action(); } catch { failures.push(label); }
    }
    if (bucketCreated) {
        if (files.length) {
            await attempt('objects', async () => {
                const response = await request(`/storage/v1/object/${bucket}`, {
                    token: serviceKey, method: 'DELETE', body: { prefixes: files },
                });
                if (!response.ok) throw new Error('Object cleanup failed');
            });
        }
        await attempt('bucket', async () => {
            const response = await request(`/storage/v1/bucket/${bucket}`, {
                token: serviceKey, method: 'DELETE',
            });
            if (!response.ok) throw new Error('Bucket cleanup failed');
        });
    }
    if (schemaCreated) {
        await attempt('fixture policies and schema', () => sql(`begin;
            drop policy ${policy}_select on storage.objects;
            drop policy ${policy}_insert on storage.objects;
            drop policy ${policy}_update on storage.objects;
            drop schema ${schema} cascade;
            commit;`));
    }
    for (const id of users) {
        await attempt('synthetic user', async () => {
            const response = await request(`/auth/v1/admin/users/${id}`, {
                token: serviceKey, method: 'DELETE',
            });
            if (!response.ok) throw new Error('User cleanup failed');
        });
    }
    if (failures.length) throw new Error(`Local fixture cleanup failed: ${failures.join(', ')}`);
}

(async () => {
    try {
        await main();
        console.log(`${checks} local Storage checks passed.`);
    } catch (error) {
        // Never print child-process output, credentials or signed URLs.
        console.error(`Fixture failed after ${checks} checks: ${error.code ?? error.name}. Verify local prerequisites and configuration.`);
        process.exitCode = 1;
    } finally {
        try { await cleanup(); } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
})();
