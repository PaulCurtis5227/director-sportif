/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis. All rights reserved.
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your garage sent to your caffecter.com account (EfficiencyMeter docs/PLAN.md §44; the user, 2026-12-24: "Every time
 * we do an update we need to tell the website. After an initial opt in (maybe in the DS) it should just happen every
 * update or self discovery"). The Garage Attendant keeps your garage as Sauce settings, shared by every mod; it never
 * talks to the site itself (a plain service). With "Send my garage to caffecter.com" on and this copy linked
 * (caffecter-link.mjs), the DS reads those settings, and after each change (Sauce's setting-change) waits SEND.quietS
 * for the burst a learn makes to end, then sends the whole garage once if it differs from what it last sent there.
 * Offline or refused: tried again after SEND.retryS, and at the next window start. Unticked: the site deletes it.
 *
 * What goes (garageOf, each field picked by name: names, places, stages, never a picture or the panel's words):
 *   {v, level, bikes: [{name, stage, paint, wheels (its wheel list), progress: {stage, stages, max, need, done, left,
 *    unit, kind, tier}}] (Zwift's order), hidden: [names], clothing: {AREA: {items: [names in Zwift's order], wearing}},
 *    wheels: {KIND: {wheels: [names], wearing}}, setups: {setups: [{name, members}], wheels: {Road, Gravel, MTB}}}
 *
 *   garageOf(settings, {level}) -> the garage | null (nothing learned yet)
 *   new GarageSender({fetch, storage, getSetting, setTimeout, clearTimeout, now, level}).changed() / .start() /
 *     .optOut() ; status in localStorage GARAGE_STATUS_KEY {text, at}
 */
import {readLink, siteUrl, MOD_HEADER} from './caffecter-link.mjs';

export const GARAGE_KEYS = ['gaBikes', 'gaHidden', 'gaClothes', 'gaWheels', 'gaSetups'];
export const GARAGE_V = 1;
export const SEND = {quietS: 60, retryS: 600};
export const GARAGE_STATUS_KEY = 'director-sportif-garage-status';
export const GARAGE_SENT_KEY = 'director-sportif-garage-sent';   // {site, sum}: what this copy last sent where
const MAX = {name: 80, bikes: 200, items: 400, members: 60, setups: 80};

const str = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX.name) : null);
const num = v => (Number.isFinite(v) ? v : null);
const names = (a, n) => (Array.isArray(a) ? a.map(str).filter(Boolean).slice(0, n) : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function bikeOf(b) {
    const name = str(b && b.name);
    if (!name) return null;
    const out = {name, stage: num(b.stage), paint: typeof b.paint === 'boolean' ? b.paint : null, wheels: str(b.wheels)};
    const p = obj(b.progress);
    if (p) {
        out.progress = {};
        for (const k of ['stage', 'stages', 'need', 'done', 'left']) if (num(p[k]) != null) out.progress[k] = p[k];
        if (typeof p.max === 'boolean') out.progress.max = p.max;
        for (const k of ['unit', 'kind', 'tier']) if (str(p[k])) out.progress[k] = str(p[k]);
    }
    return out;
}

function memberOf(m) {
    if (!obj(m)) return null;
    const keep = {};
    for (const k of ['agg', 'keep', 'bike', 'wheel', 'kind', 'area', 'name']) if (typeof m[k] === 'string') keep[k] = m[k].slice(0, MAX.name);
    if (m.wheel === null) keep.wheel = null;
    for (const k of ['paint', 'sockLength', 'index']) if (Number.isInteger(m[k])) keep[k] = m[k];
    return Object.keys(keep).length ? keep : null;
}

/* The garage from the Garage Attendant's settings (their values by key), null when there's no bike list yet. */
export function garageOf(settings, {level = null} = {}) {
    const s = settings || {};
    const bikes = (Array.isArray(obj(s.gaBikes)?.bikes) ? s.gaBikes.bikes : []).map(bikeOf).filter(Boolean).slice(0, MAX.bikes);
    if (!bikes.length) return null;
    const clothing = {};
    const areas = obj(obj(s.gaClothes)?.areas) || {};
    const wearing = obj(obj(s.gaClothes)?.wearing) || {};
    for (const [area, items] of Object.entries(areas)) {
        if (!/^[A-Z ]{2,20}$/.test(area) || !Array.isArray(items)) continue;
        clothing[area] = {items: names(items.map(i => (typeof i === 'string' ? i : i && i.name)), MAX.items), wearing: str(wearing[area])};
    }
    const wheels = {};
    for (const [kind, k] of Object.entries(obj(obj(s.gaWheels)?.kinds) || {})) {
        if (!/^[A-Za-z]{2,12}$/.test(kind) || !obj(k)) continue;
        wheels[kind] = {wheels: names(k.wheels, MAX.items), wearing: str(k.wearing)};
    }
    const st = obj(s.gaSetups) || {};
    const setups = (Array.isArray(st.aggs) ? st.aggs : []).slice(0, MAX.setups).map(a => (obj(a) && str(a.name) ?
        {name: str(a.name), members: (Array.isArray(a.members) ? a.members : []).map(memberOf).filter(Boolean).slice(0, MAX.members)} : null)).filter(Boolean);
    const defaults = {};
    for (const k of ['Road', 'Gravel', 'MTB']) defaults[k] = str(obj(st.wheels)?.[k]);
    return {v: GARAGE_V, level: Number.isInteger(level) && level > 0 ? level : null, bikes, hidden: names(obj(s.gaHidden)?.names, MAX.bikes),
            clothing, wheels, setups: {setups, wheels: defaults}};
}

/* a short sum of the garage, to send only what changed (FNV-1a over its JSON) */
export function sumOf(g) {
    let h = 0x811c9dc5;
    const t = JSON.stringify(g);
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
    return `${t.length}-${h.toString(16)}`;
}

export class GarageSender {
    constructor({fetch: fetchImpl = globalThis.fetch, storage = globalThis.localStorage, getSetting,
                 setTimeout: later = globalThis.setTimeout, clearTimeout: cancel = globalThis.clearTimeout,
                 now = Date.now, level = () => null, enabled = () => false} = {}) {
        // plain functions: Chromium's fetch / setTimeout throw "Illegal invocation" called on anything but the window
        this.fetchImpl = (...a) => fetchImpl(...a);
        this.later = (f, ms) => later(f, ms);
        this.cancel = t => cancel(t);
        Object.assign(this, {storage, getSetting, now, level, enabled});
        this.timer = null;
    }

    status(text) {
        try { this.storage.setItem(GARAGE_STATUS_KEY, JSON.stringify({text, at: this.now()})); } catch (e) { /* full */ }
    }

    sent() {
        try { return JSON.parse(this.storage.getItem(GARAGE_SENT_KEY) || 'null'); } catch (e) { return null; }
    }

    /* a garage setting changed (or the window opened): send once things go quiet */
    changed(quietS = SEND.quietS) {
        if (!this.enabled()) return;
        if (this.timer != null) this.cancel(this.timer);
        this.timer = this.later(() => { this.timer = null; this.send().catch(e => this.status(`Garage not sent: ${e.message}`)); }, quietS * 1000);
    }

    start() { this.changed(); }

    async read() {
        const vals = {};
        for (const k of GARAGE_KEYS) {
            try { vals[k] = await this.getSetting(k); } catch (e) { vals[k] = null; }
        }
        return garageOf(vals, {level: this.level()});
    }

    async send() {
        if (!this.enabled()) return {state: 'off'};
        const link = readLink(this.storage);
        if (!link) { this.status('Garage: link to caffecter.com first.'); return {state: 'unlinked'}; }
        const g = await this.read();
        if (!g) { this.status('Garage: nothing to send yet (Learn in the Garage Attendant).'); return {state: 'empty'}; }
        const sum = sumOf(g);
        const last = this.sent();
        if (last && last.site === link.site && last.sum === sum) return {state: 'same'};
        const r = await put(this.fetchImpl, 'PUT', link, {garage: g});
        if (r.status === 200) {
            this.storage.setItem(GARAGE_SENT_KEY, JSON.stringify({site: link.site, sum, at: this.now()}));
            this.status(`Garage sent: ${g.bikes.length} bike${g.bikes.length === 1 ? '' : 's'}, ${g.setups.setups.length} setup${g.setups.setups.length === 1 ? '' : 's'}.`);
            return {state: 'sent'};
        }
        this.status(r.status === 401 ? 'Garage not sent: this copy isn\'t linked any more.' : `Garage not sent: ${r.error}. Trying again later.`);
        if (r.status !== 401 && r.status !== 400) this.changed(SEND.retryS);
        return {state: 'failed', status: r.status};
    }

    /* unticked: the site deletes it */
    async optOut() {
        if (this.timer != null) { this.cancel(this.timer); this.timer = null; }
        const link = readLink(this.storage);
        this.storage.removeItem(GARAGE_SENT_KEY);
        if (!link) return {state: 'unlinked'};
        const r = await put(this.fetchImpl, 'DELETE', link, null);
        this.status(r.status === 200 ? 'Garage deleted from caffecter.com.' : `Garage not deleted yet: ${r.error}. Untick again later, or delete it on your account page.`);
        return {state: r.status === 200 ? 'deleted' : 'failed'};
    }
}

async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function put(fetchImpl, method, link, body) {
    const text = body == null ? '' : JSON.stringify(body);
    // the site's CloudFront signs requests: a body goes with its SHA-256 (caffecter-link.mjs)
    const headers = {'x-amz-content-sha256': await sha256Hex(text), [MOD_HEADER]: link.token};
    if (body != null) headers['content-type'] = 'application/json';
    try {
        const res = await fetchImpl(`${siteUrl(link.site)}/api/mod/garage`, {method, headers, body: body == null ? undefined : text});
        let json = {};
        try { json = await res.json(); } catch (e) { /* not JSON */ }
        return {status: res.status, error: (json && json.error) || `caffecter.com said ${res.status}`};
    } catch (e) {
        return {status: 0, error: 'caffecter.com could not be reached (offline?)'};
    }
}
