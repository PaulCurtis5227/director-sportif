import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MarkBuffer} from '../pages/src/mark-dump.mjs';
import {MarkList, memoryMarkStore, summaryOf, withNote, markId, KEEP_DAYS, ASK_AGAIN_DAYS, NOTE_MAX} from '../pages/src/mark-store.mjs';
import {gunzipText} from '../pages/src/ride-sender.mjs';
import {readCapture} from '../pages/src/capture.mjs';

const T0 = Date.UTC(2026, 11, 7, 18, 0, 0);
const DAY = 86400e3;
const me = s => ({self: true, athleteId: 1, state: {speed: 38.6, distance: 12345 + s, eventSubgroupId: 99}});
const other = s => ({athleteId: 7, athlete: {}, gapDistance: 5, state: {worldTime: s, roadId: 1, roadCompletion: s, speed: 38}});
function dumpAt(pressS, {after = true, kind = 'wrong-call'} = {}) {
    const buf = new MarkBuffer();
    for (let s = 0; s <= pressS; s++) buf.tick(T0 + s * 1000, [me(s), other(s)], s === pressS - 2 ? {id: 'move-up', state: 'now'} : null);
    const d = buf.press(T0 + pressS * 1000, kind, {version: '0.84.0'});
    if (!after) return {...d, log: []};
    let done = [];
    for (let s = pressS + 1; !done.length; s++) done = buf.tick(T0 + s * 1000, [me(s), other(s)]);
    return done[0];
}
const blobText = async b => gunzipText(new Uint8Array(await b.arrayBuffer()));

test('a mark kept at the press, then again complete; your note survives the second save', async () => {
    let now = T0 + 100e3;
    const list = new MarkList({store: memoryMarkStore(), now: () => now});
    const part = dumpAt(30, {after: false});
    const id = await list.add(part);
    assert.equal(id, markId(part));
    let [x] = await list.list();
    assert.equal(x.complete, false);
    assert.equal(x.gz, undefined, 'the list carries no file bytes');
    await list.setNote(id, 'step left while the rail was on my left');
    await list.add(dumpAt(30));
    [x] = await list.list();
    assert.equal(x.complete, true);
    assert.equal(x.note, 'step left while the rail was on my left');
    assert.deepEqual(x.summary, {call: 'move-up', speedKmh: 39, km: 12.4, inEvent: true, ticks: 46});
    assert.equal(x.old, false);
    const f = await list.fileOf(id);
    assert.match(f.name, /^ds-mark-wrong-call-.*\.ndjson\.gz$/);
    const cap = readCapture(await blobText(f.blob));
    assert.equal(cap.meta.dump.note, 'step left while the rail was on my left');
    assert.equal(cap.meta.dump.kind, 'wrong-call');
    assert.equal(cap.marks.length, 1);
    await list.remove(id);
    assert.deepEqual(await list.list(), []);
    assert.equal(await list.fileOf(id), null);
    assert.equal(await list.setNote(id, 'x'), false);
});

test('newest first; old ones flagged; dropped after two weeks', async () => {
    let now = T0;
    const list = new MarkList({store: memoryMarkStore(), now: () => now});
    await list.add(dumpAt(5, {kind: 'bend'}));
    await list.add(dumpAt(9, {kind: 'surface'}));
    assert.deepEqual((await list.list()).map(x => x.kind), ['surface', 'bend']);
    now = T0 + ASK_AGAIN_DAYS * DAY + 10e3;
    assert.ok((await list.list()).every(x => x.old));
    assert.equal((await list.list())[0].deleteAt, T0 + 9000 + KEEP_DAYS * DAY);
    assert.equal(await list.expire(), 0);
    now = T0 + KEEP_DAYS * DAY + 6000;
    assert.equal(await list.expire(), 1, 'the one pressed at 5 s');
    assert.deepEqual((await list.list()).map(x => x.kind), ['surface']);
});

test('the note: trimmed, capped, empty = none; the call only if it was within 10 s', async () => {
    const list = new MarkList({store: memoryMarkStore()});
    const id = await list.add(dumpAt(20));
    await list.setNote(id, '   ');
    assert.equal(readCapture(await blobText((await list.fileOf(id)).blob)).meta.dump.note, null);
    await list.setNote(id, 'x'.repeat(NOTE_MAX + 50));
    assert.equal((await list.list())[0].note.length, NOTE_MAX);
    const d = dumpAt(40);
    d.ticks = d.ticks.map(s => ({...s, call: s.t === T0 + 38000 ? s.call : null}));
    assert.equal(summaryOf({...d, at: T0 + 49000}).call, null, '11 s after the call');
    assert.equal(summaryOf({at: T0, ticks: []}).km, null);
    const gz = await withNote(new Uint8Array(await (await list.fileOf(id)).blob.arrayBuffer()), 'two');
    assert.equal(readCapture(await gunzipText(gz)).meta.dump.note, 'two');
});

test('the settings page has the list and the save-now setting', () => {
    const html = fs.readFileSync(new URL('../pages/meters-settings.html', import.meta.url), 'utf8');
    const exp = html.slice(html.indexOf('data-id="experimental"'));
    assert.match(exp, /name="markSaveNow"/);
    assert.match(exp, /class="mark-list"/);
    const form = exp.slice(exp.indexOf('<form'), exp.indexOf('</form>'));
    assert.doesNotMatch(form, /mark-list/, 'the list sits outside the settings form (Sauce binds every input in it)');
});

/* v0.85.0 Send: a fake caffecter.com with a key pair, opening what arrives the way the site does (CFS1). */
const {subtle} = globalThis.crypto;
async function fakeMarkSite({status = 200} = {}) {
    const kp = await subtle.generateKey({name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'},
                                        true, ['encrypt', 'decrypt']);
    const spki = Buffer.from(await subtle.exportKey('spki', kp.publicKey)).toString('base64');
    const got = [], calls = [];
    const open = async b64 => {
        const b = Buffer.from(b64, 'base64');
        assert.equal(b.subarray(0, 4).toString('latin1'), 'CFS1');
        const idLen = b[4], header = b.subarray(0, 5 + idLen);
        let p = 5 + idLen;
        const wl = (b[p] << 8) | b[p + 1];
        p += 2;
        const raw = await subtle.decrypt({name: 'RSA-OAEP'}, kp.privateKey, b.subarray(p, p + wl));
        p += wl;
        const aes = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
        return gunzipText(new Uint8Array(await subtle.decrypt({name: 'AES-GCM', iv: b.subarray(p, p + 12), additionalData: header}, aes, b.subarray(p + 12))));
    };
    async function fetch(url, opts = {}) {
        if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');   // as Chromium
        const u = new URL(url);
        calls.push(`${opts.method || 'GET'} ${u.origin}${u.pathname}`);
        if (u.pathname === '/api/mark/key') return new Response(JSON.stringify({keyId: 'k', spki}), {status: 200});
        if (u.pathname === '/api/mark') {
            const want = Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(opts.body))).toString('hex');
            assert.equal(opts.headers['x-amz-content-sha256'], want, 'signed body hash, as CloudFront needs');
            const o = JSON.parse(opts.body);
            got.push({install: o.install, text: await open(o.data)});
            return new Response(JSON.stringify(status === 200 ? {kept: true} : {error: 'Too many marks today: please send it tomorrow.'}), {status});
        }
        return new Response('{}', {status: 404});
    }
    return {fetch, got, calls};
}

test('Send: the mark and your note, minimized and sealed, to the site you chose; off the list once kept', async () => {
    const list = new MarkList({store: memoryMarkStore(), now: () => T0 + 200e3});
    const buf = new MarkBuffer();
    const meNamed = s => ({...me(s), athlete: {sanitizedFullname: 'Real Name', weight: 75, height: 180, ftp: 240},
                           state: {...me(s).state, heartrate: 151, athleteId: 1}});
    for (let s = 0; s <= 30; s++) buf.tick(T0 + s * 1000, [meNamed(s), other(s)]);
    buf.press(T0 + 30e3, 'missed-call', {version: '0.85.0'});
    let done = [];
    for (let s = 31; !done.length; s++) done = buf.tick(T0 + s * 1000, [meNamed(s), other(s)]);
    const id = await list.add(done[0]);
    await list.setNote(id, 'no move-up call before the climb');
    const site = await fakeMarkSite();
    const out = await list.send(id, {site: 'staging', install: 'e'.repeat(32), fetch: site.fetch});
    assert.deepEqual(out, {ok: true});
    assert.deepEqual(site.calls, ['GET https://staging.caffecter.com/api/mark/key', 'POST https://staging.caffecter.com/api/mark']);
    assert.equal(site.got[0].install, 'e'.repeat(32));
    const text = site.got[0].text;
    assert.doesNotMatch(text, /Real Name|heartrate/);
    const head = JSON.parse(text.split('\n')[0]);
    assert.equal(head.meta.dump.kind, 'missed-call');
    assert.equal(head.meta.dump.note, 'no move-up call before the climb');
    assert.deepEqual(await list.list(), [], 'sent: off the list');
});

test('Send refused or offline: the mark stays on the list, with the reason and whether to try later', async () => {
    const list = new MarkList({store: memoryMarkStore(), now: () => T0 + 200e3});
    const id = await list.add(dumpAt(30));
    const busy = await fakeMarkSite({status: 429});
    const r1 = await list.send(id, {site: 'www', install: 'f'.repeat(32), fetch: busy.fetch});
    assert.equal(r1.ok, false);
    assert.equal(r1.later, true);
    assert.match(r1.error, /tomorrow/);
    const r2 = await list.send(id, {site: 'www', install: 'f'.repeat(32), fetch: async () => { throw new TypeError('Failed to fetch'); }});
    assert.deepEqual(r2, {ok: false, error: 'not sent (offline?)', later: true});
    assert.equal((await list.list()).length, 1);
});

test('installId: made once, then the same', async () => {
    const {installId, INSTALL_KEY} = await import('../pages/src/mark-store.mjs');
    const m = new Map();
    const storage = {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v))};
    const a = installId(storage);
    assert.match(a, /^[0-9a-f]{32}$/);
    assert.equal(installId(storage), a);
    assert.equal(m.get(INSTALL_KEY), a);
});

test('a mark pressed with no ride data (Zwift not riding): kept, its summary says 0 ticks', async () => {
    const buf = new MarkBuffer();
    const d = buf.press(T0, 'missed-call', {version: '0.85.0'});
    assert.deepEqual(summaryOf(d), {call: null, speedKmh: null, km: null, inEvent: false, ticks: 0});
    const list = new MarkList({store: memoryMarkStore(), now: () => T0});
    await list.add(d);
    assert.equal((await list.list())[0].summary.ticks, 0);
});
