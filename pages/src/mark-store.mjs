/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your marks, waiting for a note (v0.84.0, PLAN §41 step 2; the user, 2026-12-07: "we should be able to add test
 * description, maybe with a send later option so that they can fill it in if they have no keyboard"). A mark press
 * (mark-dump.mjs) no longer goes straight to Downloads: the dump is kept on this PC (IndexedDB, shared by the Director
 * Sportif window and its settings window) as soon as it's pressed, and again once its 15 s after are in, so a window
 * closed in between keeps the minute before. After the ride, the settings window's Experimental tab lists them: add a
 * note, then Save file (the note goes into the file's meta.dump.note) or Discard. "Save marks right away" skips the
 * list (v0.83.0's behavior). Sending to caffecter replaces Save file once the site takes them (PLAN §41).
 * A mark not dealt with is kept KEEP_DAYS; from ASK_AGAIN_DAYS the list says when it goes.
 * v0.85.0: Send (setting markSend, off until you tick it): the mark, your note in it, minimized as Keep my races does
 * (ride-sender.mjs minimizeText: your name, Zwift id, profile and heart rate out), sealed with the site's public key and
 * posted to caffecter's /api/mark with a random install id (no account, no link: the site keeps it 90 days, for us only).
 *
 *   new MarkList({store, now}).add(dump) / list() / setNote(id, text) / fileOf(id) -> {name, blob} / remove(id) / expire()
 *   memoryMarkStore() (tests) / idbMarkStore() (the windows)
 *   list.send(id, {site, install, fetch}) -> {ok} | {ok: false, error, later}   sendMark(gz, opts)   installId(storage)
 * The other window hears of a change through localStorage MARKS_CHANGED_KEY (a storage event).
 */
import {dumpText, dumpName} from './mark-dump.mjs';
import {gzipBytes, gunzipText, minimizeText, sealBytes, bytesToB64} from './ride-sender.mjs';
import {siteUrl} from './caffecter-link.mjs';

export const MARKS_CHANGED_KEY = 'director-sportif-marks-changed';
export const KEEP_DAYS = 14;
export const ASK_AGAIN_DAYS = 7;
export const NOTE_MAX = 2000;
export const INSTALL_KEY = 'director-sportif-install-id';
const DAY_MS = 86400e3;

export function memoryMarkStore() {
    const m = new Map();
    return {
        all: async () => [...m.values()].map(x => ({...x})),
        get: async id => (m.has(id) ? {...m.get(id)} : null),
        put: async x => { m.set(x.id, {...x}); },
        remove: async id => { m.delete(id); },
    };
}

const req = r => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
});
export function idbMarkStore(name = 'ds-marks') {
    let dbp = null;
    const db = () => dbp || (dbp = new Promise((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => open.result.createObjectStore('marks', {keyPath: 'id'});
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    }));
    const tx = async (mode, fn) => {
        const t = (await db()).transaction(['marks'], mode);
        const out = await fn(t.objectStore('marks'));
        await new Promise((resolve, reject) => {
            t.oncomplete = resolve;
            t.onerror = () => reject(t.error);
            t.onabort = () => reject(t.error);
        });
        return out;
    };
    return {
        all: () => tx('readonly', s => req(s.getAll())),
        get: id => tx('readonly', s => req(s.get(id))).then(x => x || null),
        put: x => tx('readwrite', s => req(s.put(x))),
        remove: id => tx('readwrite', s => req(s.delete(id))),
    };
}

/* What the list shows of a mark: the call at the press, your speed and distance, the event. */
export function summaryOf(d) {
    let at = null;
    for (const s of d.ticks || []) if (s.t <= d.at) at = s;
    const st = at && at.me && at.me.state || {};
    const callAt = [...(d.ticks || [])].reverse().find(s => s.t <= d.at && s.call);
    return {
        call: callAt && d.at - callAt.t <= 10e3 ? callAt.call.id : null,
        speedKmh: Number.isFinite(st.speed) ? Math.round(st.speed) : null,
        km: Number.isFinite(st.distance) ? Math.round(st.distance / 100) / 10 : null,
        inEvent: !!st.eventSubgroupId,
        ticks: (d.ticks || []).length,   // 0: no ride data at all (Zwift not riding)
    };
}

/* The file's bytes with your note in its header (meta.dump.note). */
export async function withNote(gz, note) {
    const text = await gunzipText(gz);
    const i = text.indexOf('\n');
    const head = JSON.parse(i < 0 ? text : text.slice(0, i));
    head.meta = head.meta || {};
    head.meta.dump = {...(head.meta.dump || {}), note: note ? String(note).trim().slice(0, NOTE_MAX) || null : null};
    return gzipBytes(JSON.stringify(head) + (i < 0 ? '\n' : text.slice(i)));
}

/* This Director Sportif's random id (made once, kept in localStorage): the site's limits only, never who you are. */
export function installId(storage = globalThis.localStorage) {
    let id = null;
    try {
        id = storage.getItem(INSTALL_KEY);
    } catch (e) { /* no storage: a new id each time */ }
    if (/^[0-9a-f]{32}$/.test(id || '')) return id;
    id = [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    try {
        storage.setItem(INSTALL_KEY, id);
    } catch (e) { /* ok */ }
    return id;
}

const keys = new Map();   // site -> its public key, once looked up
async function post(fetchImpl, url, text) {
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    const hex = [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
    return fetchImpl(url, {method: 'POST', headers: {'content-type': 'application/json', 'x-amz-content-sha256': hex}, body: text});
}

/*
 * A mark's file (gzip) sent to caffecter: minimized, sealed, posted. -> {ok: true} or {ok: false, error, later}: later =
 * worth trying again (offline, the site busy); else the site refused it (the message says why).
 */
export async function sendMark(gz, {site = 'www', install, fetch: fetchImpl = globalThis.fetch.bind(globalThis)} = {}) {
    const base = siteUrl(site);
    try {
        let key = keys.get(base);
        if (!key) {
            const r = await fetchImpl(`${base}/api/mark/key`);
            const j = r.ok ? await r.json() : null;
            if (!j || typeof j.spki !== 'string') return {ok: false, error: `the site said ${r.status}`, later: r.status >= 500 || r.status === 429};
            keys.set(base, key = j);
        }
        const sealed = await sealBytes(await gzipBytes(minimizeText(await gunzipText(gz))), key);
        const r = await post(fetchImpl, `${base}/api/mark`, JSON.stringify({install, data: bytesToB64(sealed)}));
        if (r.ok) return {ok: true};
        if (r.status === 400) keys.delete(base);   // perhaps a new key on the site: looked up again next time
        let error = `the site said ${r.status}`;
        try {
            const j = await r.json();
            if (j && typeof j.error === 'string') error = j.error;
        } catch (e) { /* not JSON */ }
        return {ok: false, error, later: r.status >= 500 || r.status === 429};
    } catch (e) {
        return {ok: false, error: 'not sent (offline?)', later: true};
    }
}

export const markId = d => `${d.at}-${d.kind}`;

export class MarkList {
    constructor({store, now = () => Date.now()} = {}) {
        this.store = store;
        this.now = now;
    }

    /* A dump pressed or finished: kept (again, once complete), its note kept if you already wrote one. */
    async add(d) {
        const id = markId(d);
        const old = await this.store.get(id);
        const gz = await gzipBytes(dumpText(d));
        await this.store.put({id, name: dumpName(d), at: d.at, kind: d.kind, complete: !!d.done, note: old ? old.note : '',
                              summary: summaryOf(d), bytes: gz.byteLength, gz});
        return id;
    }

    /* Newest first, each with when it goes (deleteAt) and whether that's soon (old). */
    async list() {
        const now = this.now();
        return (await this.store.all()).sort((a, b) => b.at - a.at).map(({gz, ...x}) => ({
            ...x, deleteAt: x.at + KEEP_DAYS * DAY_MS, old: now - x.at >= ASK_AGAIN_DAYS * DAY_MS,
        }));
    }

    async setNote(id, text) {
        const x = await this.store.get(id);
        if (!x) return false;
        x.note = String(text ?? '').slice(0, NOTE_MAX);
        await this.store.put(x);
        return true;
    }

    /* The file to save: {name (.ndjson.gz), blob}, your note in it. */
    async fileOf(id) {
        const x = await this.store.get(id);
        if (!x) return null;
        const gz = await withNote(x.gz, x.note);
        return {name: `${x.name}.ndjson.gz`, blob: new Blob([gz], {type: 'application/gzip'})};
    }

    /* Sent to caffecter, your note in it; off the list once the site has it. -> sendMark's answer */
    async send(id, opts) {
        const x = await this.store.get(id);
        if (!x) return {ok: false, error: 'gone'};
        const out = await sendMark(await withNote(x.gz, x.note), opts);
        if (out.ok) await this.store.remove(id);
        return out;
    }

    remove(id) {
        return this.store.remove(id);
    }

    /* Marks past KEEP_DAYS dropped. -> how many */
    async expire() {
        const cut = this.now() - KEEP_DAYS * DAY_MS;
        let n = 0;
        for (const x of await this.store.all()) {
            if (x.at < cut) {
                await this.store.remove(x.id);
                n++;
            }
        }
        return n;
    }
}
