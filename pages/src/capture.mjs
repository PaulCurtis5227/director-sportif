/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The Director Sportif's recording, in the capture format (docs/RECORDING.md): for other riders where they were, the
 * draft they got, their power, and their weight and height once, under a random id that is new for every recording
 * (no names, Zwift ids, cadence, heart rate or FTP); for you, everything (your own data).
 * Measured: ~3.5–6 MB an hour gzipped before power (v0.56.0).
 *
 * File: NDJSON, gzipped. Line 1: {__capture: 1, format, createdAt, fields, meta}. Then one line per tick:
 *   {t (ms), me: your full nearby entry (or null while you watch someone else), r: [[id, ...values], ...], c?: call,
 *    b?: [[id, weightKg, heightCm, bot?], ...]}
 *   values in the order of the header's fields; a value that didn't change since that rider's last row is null, and
 *   trailing unchanged values are left off (readCapture puts them back). b: a rider's weight and height (null when
 *   Sauce has none, as for minors), on the tick they are first seen and again only if they change; bot (v0.101.0,
 *   capture-1.5): 1 when Sauce's athlete type says PACER_BOT, left off for everyone else, so a reader of 1.5+ knows
 *   every rider (no Zwift id needed: the index tells bots from people by it).
 *   'power' joined the fields in v0.56.0, 'x' and 'y' in v0.59.0: older files lack them, and their header's fields say so.
 * Marks (the Mark button): {t, mark: kind}.
 * Fast (v0.89.0, Experimental "Record your own state at every update"; research: what happens inside a second): each new
 * state of yours from Sauce's 'states' event (up to 5 a second), {t, f: [values in the header's fastFields order]}:
 * yours only, never another rider's, no heart rate or cadence. Readers that walk the ticks skip it (no r).
 * Video (OBS, video-clock.mjs): {t, video: {kind: 'record' | 'stream', event: 'start' | 'stop', startMs}}: when your
 * recording or stream started, so a moment becomes a link into the video (docs/RECORDING.md).
 * Pure (no DOM, no Sauce), with the same lines interface as the s4z recorder, so engine/checkpoint.mjs stores it
 * crash-safe.
 */

// 'capture-1.1' (v0.56.0): others' power and body added. 'capture-1.2' (v0.59.0): others' x / y (cm, Zwift's world
// position: the same place the road fields give, in map terms; gaps on roads Sauce has no map for come from it,
// road-gaps.mjs, and a replay needs it). x.y like the race cards: y = fields added (older readers still read it),
// x = an incompatible change (aim: never). Readers go by the header's fields, not this name.
export const CAPTURE_FORMAT = 'capture-1.5';   // 1.3 (v0.89.0): fast lines (fastFields) may follow the ticks; 1.4 (v0.95.0): w (watched) on ticks; 1.5 (v0.101.0): the bot flag in b
export const RIDER_FIELDS = ['worldTime', 'roadId', 'reverse', 'roadCompletion', 'gapCm', 'roadPosition', 'speed100',
                             'draft', 'powerUp', 'power', 'x', 'y'];

/* The DS's own data object on your entry (ds-data.mjs DS_ATHLETE_KEY, v0.103.0): left out of the recording. Here by
   name, not imported, so this file stays free of the display code. */
export const DS_DATA_KEY = 'dsData';

/* Your own state, every update (v0.89.0): speed km/h and altitude / distance m as Sauce gives them, power W, grade. */
export const FAST_FIELDS = ['worldTime', 'speed', 'power', 'altitude', 'distance', 'grade', 'roadId', 'roadTime', 'roadCompletion', 'draft', 'powerUp'];
export function fastValues(s) {
    return [s.worldTime, s.speed, s.power, s.altitude, s.distance, s.grade, s.roadId, s.roadTime, s.roadCompletion, s.draft, s.activePowerUp || 0];
}

/* One rider's values (docs/RECORDING.md): no cadence, heart rate, names or ids. */
export function riderValues(o) {
    const s = o.state;
    return [s.worldTime, s.roadId, s.reverse ? 1 : 0, s.roadCompletion, Math.round((o.gapDistance || 0) * 100),
            s.roadPosition, Math.round((s.speed || 0) * 100), Math.round(s.draft || 0), s.activePowerUp || 0,
            Math.round(s.power || 0), Number.isFinite(s.x) ? Math.round(s.x) : null, Number.isFinite(s.y) ? Math.round(s.y) : null];
}

/*
 * Watching someone else with no rider of your own (a spectator, a broadcaster: v0.95.0): the watched rider's event
 * progress, so the site can tell the recording covers a race and match riders' FIT files to it (caffecter
 * api/given.mjs racesOf, api/fit-match.mjs). Only these numbers: the rider is a stand-in id like everyone else.
 */
export const WATCHED_FIELDS = ['eventSubgroupId', 'eventDistance', 'progress', 'laps', 'routeId', 'courseId', 'distance'];
const watchedValues = s => WATCHED_FIELDS.map(k => (s[k] === undefined ? null : s[k]));

/* A rider's body as Sauce gives it: [weightKg, heightCm, bot], weight and height null when hidden (minors have none),
   bot 1 for a pacer bot (athlete.type PACER_BOT), else 0 (written only as 1). */
const num = x => (Number.isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : null);
export const bodyOf = o => [num(o.athlete?.weight), num(o.athlete?.height), o.athlete?.type === 'PACER_BOT' ? 1 : 0];

/*
 * One tick's values, taken now: {me: your entry, riders: [{athleteId, values, body}], call: {id, state, in} | null,
 * watched: {athleteId, values} (WATCHED_FIELDS) when you have no entry and watch someone}.
 * The values are plain numbers, so a snapshot kept for a while (the mark buffer) doesn't change when Sauce's objects do.
 */
export function snapshotOf(entries, call = null) {
    let me = null, watched = null;
    const riders = [];
    for (const o of entries || []) {
        if (!o || !o.state) continue;
        if (o.self) {
            me = o;
            continue;
        }
        if (o.watching) watched = {athleteId: o.athleteId, values: watchedValues(o.state)};
        riders.push({athleteId: o.athleteId, values: riderValues(o), body: bodyOf(o)});
    }
    return {me, riders, call: call ? {id: call.id, state: call.state, in: call.in ?? null} : null, watched: me ? null : watched};
}

const randomId = () => {
    const b = new Uint8Array(4);
    (globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto.getRandomValues(b) :
        b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
    return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
};

export class CaptureRecorder {
    /* meta: anything about the ride worth keeping in the header (version, route, event…). */
    constructor({meta = {}, now = Date.now()} = {}) {
        this.startedAt = now;
        this.meta = meta;
        this._lines = [];        // lines not yet released (engine/checkpoint.mjs stores and releases them)
        this._released = 0;
        this.ids = new Map();    // athleteId -> random id (this recording only)
        this.prev = new Map();   // random id -> its last values
        this.bodies = new Map(); // random id -> its last [weightKg, heightCm, bot] written
        this.ticks = 0;
        this._fastWt = null;     // the last fast line's worldTime (v0.89.0)
    }

    _metaLine() {
        return JSON.stringify({__capture: 1, format: CAPTURE_FORMAT, createdAt: this.startedAt, fields: RIDER_FIELDS,
                               fastFields: FAST_FIELDS, watchedFields: WATCHED_FIELDS, meta: this.meta});
    }

    _id(athleteId) {
        if (!this.ids.has(athleteId)) this.ids.set(athleteId, randomId());
        return this.ids.get(athleteId);
    }

    /* One nearby tick: entries = Sauce's list; call = the Director Sportif's call now (data object), if any. */
    tick(t, entries, call = null) {
        const s = snapshotOf(entries, call);
        this.tickValues(t, s.me, s.riders, s.call, s.watched);
    }

    /*
     * One tick from values already taken (snapshotOf): me = your entry, riders = [{athleteId, values, body}], call =
     * {id, state, in} or null. The mark buffer (mark-dump.mjs) keeps these and writes a dump through here.
     */
    tickValues(t, me, riders, call = null, watched = null) {
        if (me && me[DS_DATA_KEY] !== undefined) {   // our own data object through Sauce (v0.103.0): not recorded
            me = {...me};
            delete me[DS_DATA_KEY];
        }
        const rows = [], bodies = [];
        for (const {athleteId, values: v, body: b} of riders) {
            const id = this._id(athleteId);
            const p = this.prev.get(id);
            const out = p ? v.map((x, i) => (x === p[i] ? null : x)) : v;
            while (out.length && out.at(-1) === null) out.pop();
            this.prev.set(id, v);
            rows.push([id, ...out]);
            const pb = this.bodies.get(id);
            if (!pb || pb[0] !== b[0] || pb[1] !== b[1] || (pb[2] || 0) !== (b[2] || 0)) {
                this.bodies.set(id, b);
                bodies.push(b[2] ? [id, b[0], b[1], 1] : [id, b[0], b[1]]);   // the bot flag only for bots
            }
        }
        const line = {t, me, r: rows};
        if (call) line.c = [call.id, call.state, call.in ?? null];
        if (bodies.length) line.b = bodies;
        if (!me && watched) line.w = [this._id(watched.athleteId), ...watched.values];
        this._lines.push(JSON.stringify(line));
        this.ticks++;
    }

    /* Your own state, once per new worldTime (v0.89.0). s: a Sauce state; returns whether it was new. */
    fast(t, s) {
        if (!s || !Number.isFinite(s.worldTime) || s.worldTime === this._fastWt) return false;
        this._fastWt = s.worldTime;
        this._lines.push(JSON.stringify({t, f: fastValues(s)}));
        return true;
    }

    mark(t, kind) {
        this._lines.push(JSON.stringify({t, mark: kind}));
    }

    video(t, change) {
        this._lines.push(JSON.stringify({t, video: change}));
    }

    /* Your event (docs/CAPTURE.md): {sg, name, subgroup, type (Zwift's eventType: RACE, GROUP_RIDE…), keep? (promised to caffecter.com), sauceOff? (the organizer turned Sauce off: no other riders), durationS? / distanceM? / laps? (how the event ends: a timed one has no line)} when it's known, {sg, place, finishers, started, timeMs} at the end. */
    event(t, info) {
        this._lines.push(JSON.stringify({t, event: info}));
    }

    /* engine/checkpoint.mjs: the first n lines are stored; drop them from memory. */
    releaseLines(n) {
        this._lines.splice(0, n);
        this._released += n;
    }
}

/*
 * A capture file's text back into ticks: {meta, ticks: [{t, me, riders: [{id, worldTime, roadId, …, weight, height}],
 * call}], marks: [{t, mark}], videos: [{t, video}], events: [{t, event}]}. For the analysis and the tests. A rider's
 * weight and height are null until known (and always in files before v0.56.0); bot is true / false from capture-1.5
 * on, null (unknown) in older files.
 */
export function readCapture(text) {
    const lines = String(text).split('\n').filter(Boolean);
    const head = JSON.parse(lines[0]);
    if (!head.__capture) throw new Error('not a capture file');
    const fields = head.fields || RIDER_FIELDS;
    const last = new Map();
    const body = new Map();   // id -> [weightKg, heightCm, bot]
    const botsKnown = !/^capture-1\.[0-4]$/.test(String(head.format || 'capture-1.0'));   // 1.5+: the flag is there for bots
    const ticks = [], marks = [], videos = [], events = [], fast = [];
    const fastFields = head.fastFields || FAST_FIELDS;
    for (const l of lines.slice(1)) {
        const x = JSON.parse(l);
        if (x.mark) {
            marks.push(x);
            continue;
        }
        if (x.video) {
            videos.push(x);
            continue;
        }
        if (x.event) {
            events.push(x);
            continue;
        }
        if (x.f) {
            fast.push({t: x.t, ...Object.fromEntries(fastFields.map((k, i) => [k, x.f[i]]))});
            continue;
        }
        for (const [id, kg, cm, bot] of x.b || []) body.set(id, [kg ?? null, cm ?? null, bot === 1]);
        const riders = (x.r || []).map(([id, ...vals]) => {
            const p = last.get(id) || [];
            const full = fields.map((_, i) => (vals[i] === undefined || vals[i] === null ? p[i] : vals[i]));
            last.set(id, full);
            const [weight, height, bot] = body.get(id) || [null, null, false];
            return {id, ...Object.fromEntries(fields.map((f, i) => [f, full[i]])), weight, height, bot: botsKnown ? bot : null};
        });
        const watched = Array.isArray(x.w) ? {id: x.w[0], ...Object.fromEntries(WATCHED_FIELDS.map((k, i) => [k, x.w[i + 1] ?? null]))} : null;
        ticks.push({t: x.t, me: x.me, riders, call: x.c || null, ...(watched ? {watched} : {})});
    }
    return {meta: head.meta, fields, ticks, marks, videos, events, fast};
}
