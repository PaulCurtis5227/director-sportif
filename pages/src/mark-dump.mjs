/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * What happened around a mark (v0.83.0, PLAN §41 step 2; the user, 2026-12-07: "if you kept 30 seconds of data around
 * just in case someone pressed the button we would get what we need ... the equivalent of a system/log dump"). The mark
 * buffer keeps the last BEFORE_S of ticks, recording or not; a mark press takes them, adds AFTER_S more (what followed a
 * wrong call matters too) and the director's state (version, the settings that shape calls, the intent, recent
 * warnings and errors from the window), then gives back a dump: a capture file of its own (capture.mjs format, a
 * header whose meta.dump says what it is), so every reader and replay that opens a recording opens it.
 *
 * Kept as values, not lines: a recording writes only what changed since a rider's last row, so a stretch cut from the
 * middle can't be read alone; the dump is written fresh, from its first tick, with its own random ids.
 * Step 1 saves the dump as a file; sending it to caffecter (scrubbed, sealed) and a note added later come next.
 * Pure: ticks and presses in, dumps out.
 *
 *   const buf = new MarkBuffer();
 *   buf.tick(t, entries, call) -> [finished dumps]   buf.press(t, kind, context) -> dump | null
 *   buf.note(t, level, text)   buf.flush() -> [dumps]
 *   dumpText(dump) -> NDJSON text   dumpName(dump) -> file name without .ndjson.gz
 */
import {CaptureRecorder, snapshotOf} from './capture.mjs';

export const BEFORE_S = 60;
export const AFTER_S = 15;
export const LOG_KEEP = 100;      // warnings and errors kept (the newest)
export const PENDING_MAX = 5;     // dumps still collecting their after part at once; a press past that is dropped
export const DUMP_VERSION = 1;

/* The settings a dump may carry: everything that shapes calls, never a password, address or account. */
export const DROP_SETTINGS = ['obsUrl', 'obsPassword', 'caffecterSite', 'linkName'];
export function safeSettings(all) {
    const out = {};
    for (const [k, v] of Object.entries(all && typeof all === 'object' ? all : {})) {
        if (DROP_SETTINGS.includes(k) || /password|token|secret|email/i.test(k)) continue;
        if (v === undefined || typeof v === 'function') continue;
        out[k] = v;
    }
    return out;
}

/* A log line from console arguments: errors by their message and the top of the stack; at most 500 characters. */
export function logText(args) {
    return [...args].map(a => {
        if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? ` @ ${String(a.stack).split('\n')[1] || ''}`.trimEnd() : ''}`;
        if (typeof a === 'string') return a;
        try {
            return JSON.stringify(a);
        } catch (e) {
            return String(a);
        }
    }).join(' ').slice(0, 500);
}

export class MarkBuffer {
    constructor({beforeS = BEFORE_S, afterS = AFTER_S} = {}) {
        this.beforeS = beforeS;
        this.afterS = afterS;
        this.ticks = [];      // [{t, me, riders, call}]
        this.log = [];        // [{t, level, text}]
        this.pending = [];    // dumps collecting their after part
    }

    /* One nearby tick. -> the dumps whose after part is complete (save them). */
    tick(t, entries, call = null) {
        const s = snapshotOf(entries, call);
        // your entry as it is now: a copy, so a later change to Sauce's object doesn't reach back
        const snap = {t, me: s.me ? JSON.parse(JSON.stringify(s.me)) : null, riders: s.riders, call: s.call};
        this.ticks.push(snap);
        const from = t - this.beforeS * 1000;
        while (this.ticks.length && this.ticks[0].t < from) this.ticks.shift();
        const done = [];
        for (const d of [...this.pending]) {
            d.ticks.push(snap);
            if (t >= d.at + this.afterS * 1000) done.push(this._finish(d));
        }
        return done;
    }

    /* A warning or error from the window (console.warn / console.error). */
    note(t, level, text) {
        this.log.push({t, level, text: String(text).slice(0, 500)});
        if (this.log.length > LOG_KEEP) this.log.splice(0, this.log.length - LOG_KEEP);
    }

    /*
     * A mark pressed: kind (intent.mjs MARKS id) and the state to keep (context: {version, settings, intent, ...}).
     * -> the dump (collecting AFTER_S more), or null when PENDING_MAX are already collecting.
     */
    press(t, kind, context = {}) {
        if (this.pending.length >= PENDING_MAX) return null;
        const d = {at: t, kind, context, ticks: [...this.ticks], done: false};
        this.pending.push(d);
        return d;
    }

    /* Everything still collecting, finished now (the window closing, the buffer switched off). */
    flush() {
        return [...this.pending].map(d => this._finish(d));
    }

    _finish(d) {
        this.pending = this.pending.filter(x => x !== d);
        d.done = true;
        const from = d.at - this.beforeS * 1000, to = d.at + this.afterS * 1000;
        d.log = this.log.filter(x => x.t >= from && x.t <= to);
        return d;
    }
}

/* A dump as a capture file (NDJSON): the header's meta.dump says what it is; the mark sits among the ticks at its time. */
export function dumpText(d) {
    const first = d.ticks.length ? d.ticks[0].t : d.at;
    const last = d.ticks.length ? d.ticks.at(-1).t : d.at;
    const meta = {
        app: 'director-sportif',
        version: d.context.version ?? null,
        dump: {v: DUMP_VERSION, kind: d.kind, at: d.at, beforeS: Math.round((d.at - first) / 1000),
               afterS: Math.round((last - d.at) / 1000), complete: d.done, intent: d.context.intent ?? null,
               settings: d.context.settings ?? null, log: d.log || [], note: d.note ?? null},
    };
    const rec = new CaptureRecorder({meta, now: first});
    let marked = false;
    for (const s of d.ticks) {
        if (!marked && s.t > d.at) {
            rec.mark(d.at, d.kind);
            marked = true;
        }
        rec.tickValues(s.t, s.me, s.riders, s.call);
    }
    if (!marked) rec.mark(d.at, d.kind);
    return [rec._metaLine(), ...rec._lines].join('\n') + '\n';
}

const pad = n => String(n).padStart(2, '0');
/* ds-mark-<kind>-YYYY-MM-DD_HH-MM-SS (local time, like the recordings). */
export function dumpName(d) {
    const x = new Date(d.at);
    return `ds-mark-${d.kind}-${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}_` +
        `${pad(x.getHours())}-${pad(x.getMinutes())}-${pad(x.getSeconds())}`;
}
