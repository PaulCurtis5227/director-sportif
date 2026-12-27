/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your CdA per bike, kept by the Garage Attendant (docs/PLAN.md §44 "Your CdA per bike"; the user, 2026-12-25: "If the
 * DS thinks it got a good read, it tells the GA, and the GA remembers for next time"; "bad measurements shouldn't
 * overwrite good saved data"). The Attendant only keeps (Sauce setting gaCda {v, bikes: {"<bike>|<wheels>": entry}});
 * the DS merges and hands the new entry over (Sauce setting dsCda {v, ts, key, entry}).
 *
 * Kept per bike + the wheels last seen on it (the Attendant's gaBikes "wheel"; Zwift keeps the wheels on each bike), with
 * the aero socks taken out: entry {cda, sd, n, stage, at, aside?}.
 * - A ride counts once: its read is merged into the entry as it stood when the ride began on that bike (CdaHand.base),
 *   each later hand-over replacing the ride's earlier one, so the ± can't shrink from the same ride twice.
 * - Merged by inverse variance (1/sd²): the ± only shrinks, a loose read barely moves a tight value.
 * - A read beyond ASIDE_X × the combined ± is not merged but kept aside (the last ASIDE_KEEP); ASIDE_AGREE of them that
 *   agree replace the entry (Zwift changed the bike, or the wheels changed unseen).
 * - The frame a stage on since: the kept ± widened to at least STAGE_SD, so new reads take over quickly.
 * - Handed over only with the read's own ± at most HAND_SD (the draft read in a pack; the power read on a long solo ride).
 * Pure.
 *
 *   comboOf(ga, gaBikes) -> {key, bike, wheel, stage} | null      ga = the Attendant's state (Sauce setting 'ga')
 *   keptOf(gaCda, combo) -> entry (± widened for a new stage) | null
 *   mergeEntry(base, read {cda, sd}, {stage, at}) -> entry
 *   const h = new CdaHand();  h.offer({read, combo, gaCda, now, force}) -> {key, entry} to hand over | null;  h.reset()
 *   eventBikeOf(subgroup, event) -> {bikeHash, jerseyHash, noTT}: what the event puts you on (Zwift's bikeHash /
 *        jerseyHash, the subgroup's over the event's; "0x…" or null) and its no-TT-bikes rule
 *   eventCombo(combo, evBike, {ttFrame}) -> the key for the bike the event really puts you on: a forced bike by its hash
 *        ("event bike 0x…", no name needed: it gets its own kept CdA), a TT frame in a no-TT-bikes event the Zwift
 *        Steel with your TT bike's wheels (2026-10-23: Zwift kept the Hanzo's wheels on the Steel); else combo
 *   withKept(model, kept, combo) -> the rider model with the kept CdA in it (socks put back), or the model as it was:
 *        your own CdA setting first, then the kept one when its ± is at most KEPT_MAX_SD, then the bike type's guess
 *        (its mass, Crr and tyre stay the bike type's: only the CdA is measured)
 */
import {AERO_SOCKS_FACTOR} from './engine/model/index.mjs';

export const GA_CDA_KEY = 'gaCda';
export const DS_CDA_KEY = 'dsCda';
export const HAND_SD = 0.02;            // a read is handed over with a ± of 2% of CdA or less
export const HAND_EVERY_MS = 600000;    // at most every 10 minutes (and at a swap, and at Stop)
export const ASIDE_X = 3;
export const ASIDE_KEEP = 3;
export const ASIDE_AGREE = 2;
export const STAGE_SD = 0.03;           // as a share of CdA
export const KEPT_MAX_SD = 0.04;        // the bike type's guess is ±2–5% within a type, ~18% across: kept and tighter wins

const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function comboOf(ga, gaBikes) {
    const bike = ga && typeof ga === 'object' && typeof ga.bike === 'string' && ga.bike.trim() ? ga.bike.trim() : null;
    if (!bike) return null;
    const list = gaBikes && Array.isArray(gaBikes.bikes) ? gaBikes.bikes : [];
    const b = list.find(x => x && typeof x.name === 'string' && norm(x.name) === norm(bike)) || null;
    // a halo's wheels are its own (the user, 12-24): only the frame
    const halo = !!b && b.wheels === 'Other';
    const wheel = !halo && b && typeof b.wheel === 'string' && b.wheel ? b.wheel : null;
    const stage = b && num(b.stage) != null ? b.stage : null;
    const type = b && typeof b.type === 'string' ? b.type : null;   // the frame list's type (Road, TT, Gravel, MTB, Halo…)
    return {key: `${bike}|${wheel || ''}`, bike, wheel, stage, type};
}

export function keptOf(gaCda, combo) {
    const bikes = gaCda && typeof gaCda === 'object' && gaCda.bikes && typeof gaCda.bikes === 'object' ? gaCda.bikes : null;
    const e = combo && bikes ? bikes[combo.key] : null;
    if (!e || num(e.cda) == null || !(num(e.sd) > 0)) return null;
    const out = {...e};
    if (combo.stage != null && e.stage != null && combo.stage !== e.stage) out.sd = Math.max(e.sd, STAGE_SD * e.cda);
    return out;
}

const pool = rs => {
    const w = rs.reduce((t, r) => t + 1 / r.sd ** 2, 0);
    return {cda: rs.reduce((t, r) => t + r.cda / r.sd ** 2, 0) / w, sd: Math.sqrt(1 / w)};
};
const r5 = x => Math.round(x * 1e5) / 1e5, r6 = x => Math.round(x * 1e6) / 1e6;
const clean = e => ({...e, cda: r5(e.cda), sd: r6(e.sd)});

export function mergeEntry(base, read, {stage = null, at = Date.now()} = {}) {
    if (!read || num(read.cda) == null || !(num(read.sd) > 0)) return base || null;
    if (!base) return clean({cda: read.cda, sd: read.sd, n: 1, stage, at});
    const lim = ASIDE_X * Math.hypot(base.sd, read.sd);
    if (Math.abs(read.cda - base.cda) <= lim) {
        const p = pool([base, read]);
        return clean({cda: p.cda, sd: p.sd, n: (base.n || 1) + 1, stage: stage ?? base.stage ?? null, at, ...(base.aside ? {aside: base.aside} : {})});
    }
    // far off: kept aside; enough that agree with each other replace what was kept
    const aside = [...(base.aside || []), {cda: r5(read.cda), sd: r6(read.sd), at}].slice(-ASIDE_KEEP);
    const agree = aside.filter(a => Math.abs(a.cda - read.cda) <= ASIDE_X * Math.hypot(a.sd, read.sd));
    if (agree.length >= ASIDE_AGREE) {
        const p = pool(agree);
        return clean({cda: p.cda, sd: p.sd, n: agree.length, stage, at, replaced: {cda: base.cda, sd: base.sd, n: base.n || 1}});
    }
    return {...base, aside};
}

export class CdaHand {
    constructor() { this.reset(); }

    reset() { this.key = null; this.base = undefined; this.sentAt = -Infinity; this.combo = null; }

    /* read = the bare read {cda, sd} (socks out); combo = comboOf(...) now; gaCda = what the Attendant keeps; force = a
       swap or Stop (no 10 min wait). The combo seen first in this stint is kept: at a swap the Attendant already says
       the new bike. */
    offer({read, combo, gaCda, now = Date.now(), force = false} = {}) {
        if (!combo && !this.combo) return null;
        if (!this.combo) this.combo = combo;
        if (this.base === undefined) this.base = keptOf(gaCda, this.combo);
        this.key = this.combo.key;
        if (!read || num(read.cda) == null || !(num(read.sd) > 0) || read.sd / read.cda > HAND_SD) return null;
        if (!force && now - this.sentAt < HAND_EVERY_MS) return null;
        this.sentAt = now;
        return {key: this.key, entry: mergeEntry(this.base, read, {stage: this.combo.stage, at: now})};
    }
}

export function withKept(model, kept, combo) {
    if (!model || model.source === 'your CdA') return model;
    if (!kept || num(kept.cda) == null || !(num(kept.sd) > 0) || kept.sd / kept.cda > KEPT_MAX_SD || !combo) return model;
    const pct = Math.round(1000 * kept.sd / kept.cda) / 10;
    return {...model, cda: kept.cda * (model.socks ? AERO_SOCKS_FACTOR : 1),
            source: `kept for ${combo.bike}${combo.wheel ? ' + ' + combo.wheel : ''} (±${pct}%, ${kept.n || 1} ride${(kept.n || 1) === 1 ? '' : 's'})`,
            kept: {key: combo.key, cda: kept.cda, sd: kept.sd, n: kept.n || 1}};
}

// the user, 2026-12-26: "In yesterday's race the garage showed SL9 when I was on the R4000" (a ZRacing Halo Series stage:
// the event puts everyone on its bike; the garage keeps yours)
const hashOf = x => {
    if (typeof x === 'number' && Number.isFinite(x) && x > 0) return '0x' + x.toString(16);
    if (typeof x === 'string' && /^(0x[0-9a-f]+|[0-9]+)$/i.test(x.trim()) && !/^0+$|^0x0+$/i.test(x.trim())) {
        const t = x.trim().toLowerCase();
        return t.startsWith('0x') ? t : '0x' + BigInt(t).toString(16);
    }
    return null;
};

export function eventBikeOf(sg, ev) {
    const o = v => (v && typeof v === 'object' ? v : {});
    const g = o(sg), e = o(ev);
    const rules = [...(Array.isArray(g.rulesSet) ? g.rulesSet : []), ...(Array.isArray(e.rulesSet) ? e.rulesSet : [])];
    return {bikeHash: hashOf(g.bikeHash) || hashOf(e.bikeHash), jerseyHash: hashOf(g.jerseyHash) || hashOf(e.jerseyHash),
            noTT: rules.includes('NO_TT_BIKES')};
}

export const STEEL = 'Zwift Steel';

// the event you're in, for the Garage Attendant (Sauce setting dsEvent): its forced jersey makes a setup skip the kit
// (the user, 2026-12-26: "Skip the kit when the event forces a jersey"); the Attendant checks sg against your own state
export const DS_EVENT_KEY = 'dsEvent';
export function dsEventOf(sg, evBike, now = Date.now()) {
    if (!sg) return null;
    const b = evBike || {};
    return {v: 1, sg, jerseyHash: b.jerseyHash || null, bikeHash: b.bikeHash || null, noTT: !!b.noTT, ts: now};
}

export function eventCombo(combo, evBike, {ttFrame = null} = {}) {
    if (evBike && evBike.bikeHash) {
        const bike = `event bike ${evBike.bikeHash}`;
        return {key: `${bike}|`, bike, wheel: null, stage: null, type: null, forced: 'event'};
    }
    const tt = ttFrame ?? (combo ? combo.type === 'TT' : false);
    if (evBike && evBike.noTT && combo && tt) {
        return {key: `${STEEL}|${combo.wheel || ''}`, bike: STEEL, wheel: combo.wheel, stage: null, type: 'Road', forced: 'no-tt'};
    }
    return combo;
}
