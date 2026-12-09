/*
 * Efficiency Meter — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Real draft saving by gap to the bike ahead, learned live from every rider around you.
 *
 * Real saving (W) = Zwift's reported draft − a "too close" PENALTY in watts. Pack data of 3 rides (2026-09-29
 * race, 09-28 and 10-02 pacer rides; riders matching their group's speed, flat road; scratchpad pen-cal.mjs):
 *   - reported draft share of your air drag: 0.49 up to ~3.5 m behind the bike ahead (centre to centre), then
 *     fading: 4–4.5 m 0.47, 5–5.5 m 0.41, 6–7 m 0.33, 8–9 m 0.25, 10–12 m 0.19;
 *   - penalty (power + reported draft − what the speed needs): ~22–31 W up to 3.5 m, 17 W at 3.5–4 m, 10 W at
 *     4.5–5 m, ~0 from 5.5 m, at the calibration speed (~37 km/h). It grows about in proportion to speed: as a
 *     share of drag (v0.33.0) the Dinos' holding-place Holding fell 14 -> −21 W from < 35 to 50+ km/h, flat in
 *     watts it rose 7 -> 24 W, scaled by v it reads 10–16 W at every speed. Stored at REF_KMH, scaled by v/REF;
 *     v0.68.4 (DS 0.41.0): by (v/REF)² (PENALTY_EXP). Measured directly at speed (research/2026-10-24/descent-gap.mjs,
 *     2 races + 6 group rides, flat and descents): the penalty at 0–3 m grows ~v^1.6 flat, ~v^1.8–1.9 down; scaled by v
 *     the curve put the best spot at 0–1 m above ~50 km/h, where it is the worst place (best 4–6 m on descents);
 *   - boxed in (a rider < 1 m behind you): +2–4 W at < 1 m, mixed beyond; kept as its own row so it can learn.
 * So the best spot is ~4–5.5 m back, but only a few watts better than sitting on the wheel (more at slower
 * speeds, less when fast). Zwift Insider's minimum-power TTT tests (PD 4.1.1: 24/32/39% of total power for
 * 1/2/3 riders ahead) are a tight line of identical bots holding the least power that keeps formation, which
 * probably puts them at that edge. The 4–6 m part rests on little data (protocol I can't hold a gap in a free-ride
 * bunch: the wheel changed 20–60 times per step on 2026-10-05).
 *
 * Position's zero is this curve's best spot again (EM v0.67.0 / DS v0.31.0, the user: the absolute number; from
 * v0.50 to then it was what the best-placed rider in your group saved, groupShare, which read 0 whenever you were
 * that rider). groupShare still gives your own smoothed share. "Really save" = reported draft − pack cost
 * (pack-cost.mjs), the same price Holding and the Pack cost meter put on a spot.
 */

import {TeleportGuard} from './teleport.mjs';
import {leads} from './wheels.mjs';
import {packSituation, packCostW, DEFAULT_RIDER} from './pack-cost.mjs';
import {boxShare, BOX_FLOOR, BOX_WHEEL_TOP} from './pack-box.mjs';
import {RHO, G, ROAD_CRR, BIKE_KG} from './model/constants.mjs';
import {heightOf} from './model/physics.mjs';
import {GAP_EDGES, PRIOR_SHARE, PRIOR_PENALTY, PRIOR_PENALTY_BOXED, REF_KMH, PENALTY_EXP, PLACE_SHARE_X, placeOf, DRAFT_MAX}
    from './model/draft.mjs';

// the draft's tables are the model's (model/draft.mjs, docs/PLAN.md §35); this file learns from the riders around you
export {GAP_EDGES, PRIOR_SHARE, PRIOR_PENALTY, PRIOR_PENALTY_BOXED, REF_KMH, PENALTY_EXP, PLACE_SHARE_X, placeOf};
/* v0.74.0 (DS v0.68.0): the share of air the draft really saves at a reported share x, in share b of the box: the box
   applies only BOX_FLOOR of air (pack-box.mjs); out of it the reported draft is what you get (no discount). */
const appliedShare = (x, b = 0) => x - b * Math.max(0, Math.min(x, BOX_WHEEL_TOP) - BOX_FLOOR);   // v0.76.0: one wheel's draft only

// v0.74.0 / DS v0.68.0 (docs/FINDINGS.md 2026-11-16): the "too close" penalty is Zwift's box as a draft cut (pack-box.mjs) for a typical
// rider holding the wheel's speed: full 1.0–2.25 m center to center, fading to nothing by 5.25 m, ~8% of air applied. The
// PENALTY rows below are no longer used for the saving (kept for the stored curve's format).
const BOX_SAMPLES = 10;
/* The box's mean share over a gap bin, for a typical rider in line (straight behind, holding the wheel's speed). */
const binBox = i => {
    let t = 0;
    for (let k = 0; k < BOX_SAMPLES; k++) t += boxShare(GAP_EDGES[i] + (k + 0.5) / BOX_SAMPLES * (GAP_EDGES[i + 1] - GAP_EDGES[i]), 0);
    return t / BOX_SAMPLES;
};

export const PRIOR_WEIGHT = 60;      // the prior counts as this many measured windows per bin
export const BEST_MAX_GAP = 12;      // advice never sends you further back than this
export const BEST_TOLERANCE_W = 1.5; // bins within this many watts of the best count as the best range
export const BOXED_M = 1;            // a rider this close behind you boxes you in
export const MATCH_KMH = 0.5;        // "matching the group's speed"
export const GROUP_SPLIT_S = 1.0;
// DS v0.60.1: and never under this many m (center to center): at 16 km/h 1 s is 4.4 m, so a wheel 4.7 m ahead on a climb
// made you "alone" every few seconds (2026-11-07 43:07); the draft still counts at 8 m. From ~29 km/h up 1 s is longer.
export const GROUP_SPLIT_MIN_M = 8;
export const SHARE_TAU_S = 10;       // smoothing of each rider's real saving share (Position's 10 s; 30 s until v0.50.0)
// Position's zero: what the best-placed rider in your group saves (was 0.75, the better-placed quarter: the user
// read 0 nearly all race at the back of the pack, 2026-10-07; 0 should mean you are AT the best spot).
export const SHARE_PCT = 1;
const MAX_PER_BIN = 300;
const CAP_SAMPLES_MIN = 60;
const CRR = ROAD_CRR, F_MAX = DRAFT_MAX;
const guard = new TeleportGuard();   // other riders hop groups too (teleport.mjs)

// clamped to what 18.7–74.8 km/h gives (as before: 0.5–2 × REF)
const speedScale = v => Math.min(2 ** PENALTY_EXP, Math.max(0.5 ** PENALTY_EXP, (v * 3.6 / REF_KMH) ** PENALTY_EXP));
const center = i => (GAP_EDGES[i] + GAP_EDGES[i + 1]) / 2;
const median = a => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? s[s.length >> 1] : null;
};

/*
 * Group the riders on each road and direction (chained while consecutive gaps are <= 1 s). For every
 * rider: {size, ahead (riders in the group ahead of them), vGroup (median speed, m/s), gapAhead / gapBehind
 * (m to the rider directly ahead / behind, along the road, all placed at one moment (wheels.mjs leads); null
 * at the front / back), gid (same for everyone in the group, this snapshot only)}.
 */
export function groupLayout(entries) {
    const out = new Map();
    const roads = new Map();
    const lead = leads(entries);
    for (const o of entries || []) {
        const s = o.state;
        if (!s || !lead.has(o)) continue;
        const k = `${s.roadId}|${s.reverse ? 1 : 0}`;
        (roads.get(k) || roads.set(k, []).get(k)).push(o);
    }
    for (const list of roads.values()) {
        const x = o => lead.get(o);
        list.sort((a, b) => x(b) - x(a));
        let start = 0;
        for (let i = 1; i <= list.length; i++) {
            if (i < list.length) {
                const v = Math.max((list[i].state.speed || 0) / 3.6, 3);
                if (x(list[i - 1]) - x(list[i]) <= Math.max(GROUP_SPLIT_S * v, GROUP_SPLIT_MIN_M)) continue;
            }
            const grp = list.slice(start, i);
            const vGroup = median(grp.map(o => (o.state.speed || 0) / 3.6));
            const gid = `${grp[0].athleteId}`;   // the group's front rider names it (this snapshot only)
            grp.forEach((o, j) => {
                out.set(o.athleteId, {size: grp.length, ahead: j, vGroup, gid,
                                      gapAhead: j > 0 ? x(grp[j - 1]) - x(o) : null,
                                      gapBehind: j < grp.length - 1 ? x(o) - x(grp[j + 1]) : null});
            });
            start = i;
        }
    }
    return out;
}

export class GapCurve {
    /* learn: false = the model's curve only (the Director Sportif, docs/PLAN.md §35 step 3); true = it also learns from the
       riders around you (the Data Tap, stored between rides). */
    constructor({priorWeight = PRIOR_WEIGHT, learn = true} = {}) {
        this.k = priorWeight;
        this.learn = learn;
        this.prior = {share: PRIOR_SHARE, open: PRIOR_PENALTY, boxed: PRIOR_PENALTY_BOXED};
        this.bins = {share: PRIOR_SHARE.map(() => []), open: PRIOR_SHARE.map(() => []), boxed: PRIOR_SHARE.map(() => [])};
        this.riders = new Map();   // athleteId -> {hist, rr, w, seen}
    }

    static binOf(gap) {
        if (!(gap >= 0) || gap >= GAP_EDGES.at(-1)) return -1;
        return GAP_EDGES.findIndex((e, i) => gap >= e && gap < GAP_EDGES[i + 1]);
    }

    estimate(kind, i) {
        const b = this.bins[kind][i], p = this.prior[kind][i];
        return b.length ? (p * this.k + median(b) * b.length) / (this.k + b.length) : p;
    }

    /* A bin's estimate, the share scaled to a place (PLACE_SHARE_X; null = all places). */
    est(kind, i, place = 'all') {
        const x = this.estimate(kind, i);
        return kind === 'share' && PLACE_SHARE_X[place || 'all'] ? Math.min(F_MAX, x * PLACE_SHARE_X[place || 'all'][i]) : x;
    }

    interp(kind, gap, place = null) {
        if (!(gap >= 0) || gap >= GAP_EDGES.at(-1)) return 0;
        const n = PRIOR_SHARE.length;
        if (gap <= center(0)) return this.est(kind, 0, place);
        for (let i = 0; i < n - 1; i++) {
            if (gap <= center(i + 1)) {
                const t = (gap - center(i)) / (center(i + 1) - center(i));
                return this.est(kind, i, place) + t * (this.est(kind, i + 1, place) - this.est(kind, i, place));
            }
        }
        const t = (gap - center(n - 1)) / (GAP_EDGES.at(-1) - center(n - 1));
        return this.est(kind, n - 1, place) * (1 - t);
    }

    /* The "too close" penalty (W) at a gap for your air-drag power aeroW: the box's cut (v0.74.0: a share of the draft,
       not m·v²; boxed = a rider within BOXED_M behind you: no different). */
    penalty(gap, aeroW, boxed = false, place = null) {
        const x = this.interp('share', gap, place);
        return (x - appliedShare(x, boxShare(gap, 0))) * (Number.isFinite(aeroW) ? aeroW : 0);
    }

    /* What a typical rider really saves (W) at a gap, for your air-drag power aeroW at speed v (m/s). */
    savingW(gap, aeroW, boxed = false, v = REF_KMH / 3.6, place = null) {
        return appliedShare(this.interp('share', gap, place), boxShare(gap, 0)) * aeroW;
    }

    /*
     * The best spot at your air drag (with room behind): {savingW, gap, lo, hi}. Half-meter bins are noisy, so
     * the range is chosen on a 3-bin running mean and its mean saving reported.
     */
    best(aeroW, v = REF_KMH / 3.6, place = null) {
        const raw = PRIOR_SHARE.map((_, i) => appliedShare(this.est('share', i, place), binBox(i)) * aeroW);
        const sm = raw.map((_, i) => {
            const w = raw.slice(Math.max(0, i - 1), i + 2);
            return w.reduce((a, b) => a + b, 0) / w.length;
        });
        let bi = 0;
        for (let i = 0; i < sm.length; i++) {
            if (center(i) <= BEST_MAX_GAP && sm[i] > sm[bi]) bi = i;
        }
        let lo = bi, hi = bi;
        while (lo > 0 && sm[lo - 1] >= sm[bi] - BEST_TOLERANCE_W) lo--;
        while (hi < sm.length - 1 && center(hi + 1) <= BEST_MAX_GAP && sm[hi + 1] >= sm[bi] - BEST_TOLERANCE_W) hi++;
        const inRange = raw.slice(lo, hi + 1);
        return {savingW: inRange.reduce((a, b) => a + b, 0) / inRange.length, gap: center(bi),
                lo: GAP_EDGES[lo], hi: GAP_EDGES[hi + 1]};
    }

    add(kind, gap, value) {
        const i = GapCurve.binOf(gap);
        if (i < 0 || !Number.isFinite(value)) return;
        const b = this.bins[kind][i];
        b.push(kind === 'share' ? Math.max(0, Math.min(1, value)) : Math.max(-150, Math.min(150, value)));
        if (b.length > MAX_PER_BIN) b.shift();
    }

    /*
     * Feed one nearby snapshot (fresh entries). Each rider's last 5 samples form an energy-balance window;
     * it counts when they stayed on flat road (|grade| <= 2%), no power-up, in a group of 3+, not at its
     * front, matching the group's speed. Their CdA comes from their own draft cap (P90 of draft/½ρv³ ÷ 0.496).
     */
    ingest(entries, layout = groupLayout(entries)) {
        const now = Date.now();
        const lead = leads(entries || []);
        for (const o of entries || []) {
            const s = o.state;
            if (!s || !Number.isFinite(s.worldTime)) continue;
            let r = this.riders.get(o.athleteId);
            if (!r) this.riders.set(o.athleteId, r = {hist: [], rr: [], w: o.athlete?.weight});
            r.seen = now;
            const last = r.hist.at(-1);
            if (last && s.worldTime <= last.wt) continue;
            const v = (s.speed || 0) / 3.6;
            const L = layout.get(o.athleteId);
            if (v > 8.3 && s.draft > 5 && !s.activePowerUp) {
                r.rr.push(s.draft / (0.5 * RHO * v ** 3));
                if (r.rr.length > 600) r.rr.shift();
            }
            const settling = guard.settling(o.athleteId, {wt: s.worldTime, x: s.x, y: s.y, v});
            r.hist.push({wt: s.worldTime, v, p: s.power || 0, d: s.draft || 0, alt: heightOf(s), grade: s.grade || 0,
                         pu: !!s.activePowerUp || settling, L: L ? {...L} : null});
            r.L = L || null;
            const cda = L && L.size >= 3 ? this.cdaOf(o.athleteId) : null;
            const packW = cda ? packCostW(packSituation(entries, o, lead), L, v,
                                          {massKg: (r.w || 75) + BIKE_KG, cda, crr: CRR}, s.draft || 0) : 0;
            this.trackShare(r, o.athleteId, s, v, L, settling, packW);
            if (r.hist.length > 5) r.hist.shift();
            if (this.learn && r.hist.length === 5 && r.rr.length >= CAP_SAMPLES_MIN) {
                this.window(r);
            }
        }
        for (const [id, r] of this.riders) {
            if (now - r.seen > 60000) this.riders.delete(id);
        }
    }

    window(r) {
        const h = r.hist;
        const T = (h[4].wt - h[0].wt) / 1000;
        if (!(T > 3 && T < 12)) return;
        const mid = h[2];
        if (h.some(x => x.pu || Math.abs(x.grade) > 0.02 || x.v < 8.3 || !x.L || x.L.size < 3 || x.L.ahead === 0)) return;
        if (Math.abs(mid.v - mid.L.vGroup) * 3.6 > MATCH_KMH || mid.L.gapAhead == null) return;
        const s = [...r.rr].sort((a, b) => a - b);
        const cda = s[Math.floor(s.length * 0.9)] / F_MAX;
        const m = (r.w || 75) + BIKE_KG;
        let need = 0, push = 0, aero = 0, draft = 0;
        for (let k = 1; k < 5; k++) {
            const a = h[k - 1], b = h[k], dt = (b.wt - a.wt) / 1000;
            if (!(dt > 0) || dt > 2.6) return;
            const ae = cda * 0.5 * RHO * (a.v ** 3 + b.v ** 3) / 2;
            aero += ae * dt;
            need += (ae + CRR * m * G * (a.v + b.v) / 2) * dt;
            push += (a.p + b.p) / 2 * dt;
            draft += (a.d + b.d) / 2 * dt;
        }
        need += 0.5 * m * (h[4].v ** 2 - h[0].v ** 2) + m * G * (h[4].alt - h[0].alt);
        if (aero <= 0) return;
        const gap = mid.L.gapAhead;
        const boxed = mid.L.gapBehind != null && mid.L.gapBehind < BOXED_M;
        this.add('share', gap, draft / aero);
        this.add(boxed ? 'boxed' : 'open', gap, (push + draft - need) / T / speedScale(mid.v));
    }

    /*
     * Each rider's real saving as a share of their own air drag (reported draft minus the pack cost of their spot,
     * pack-cost.mjs), smoothed over SHARE_TAU_S. Power-up and teleport seconds are left out.
     */
    trackShare(r, id, s, v, L, settling, packW) {
        const cda = this.cdaOf(id);
        if (!cda || !L || v <= 8.3 || s.activePowerUp || settling) return;
        const real = Math.max(0, (s.draft || 0) - packW) / (cda * 0.5 * RHO * v ** 3);
        const x = r.share;
        if (!x || !(s.worldTime > x.wt) || s.worldTime - x.wt > 10000) {
            r.share = {wt: s.worldTime, v: real};
        } else {
            x.v += (1 - Math.exp(-(s.worldTime - x.wt) / 1000 / SHARE_TAU_S)) * (real - x.v);
            x.wt = s.worldTime;
        }
    }

    /* A rider's smoothed share starts over (Position after a gap opening: the old share still held the gap's cost). */
    resetShare(athleteId) {
        const r = this.riders.get(athleteId);
        if (r) r.share = null;
    }

    /*
     * The group-relative zero for Position: what the best-placed rider in your group really saves right now
     * (SHARE_PCT of the smoothed shares of riders in your group, its front rider left out), and your own share.
     * Null until 2+ of them have a share. The prior curve's best spot is a ceiling nobody holds in a moving bunch:
     * on the 2026-10-03/10-05 rides every rider averaged ~16 W against it; against this, sitting at the back
     * as well as you can reads < 3 W most of the time (research/2026-10-05/position-group.mjs).
     */
    groupShare(athleteId, L) {
        const me = this.riders.get(athleteId);
        if (!L || !me || !me.share) return null;
        const shares = [];
        for (const r of this.riders.values()) {
            if (r.L && r.L.gid === L.gid && r.L.ahead > 0 && r.share && r.seen === me.seen) shares.push(r.share.v);
        }
        if (shares.length < 2) return null;
        shares.sort((a, b) => a - b);
        return {ref: shares[Math.round(SHARE_PCT * (shares.length - 1))], mine: me.share.v, n: shares.length};
    }

    /* A rider's CdA from their own draft cap (P90 of draft/½ρv³ ÷ 0.496), once enough samples; else null. */
    cdaOf(athleteId) {
        const r = this.riders.get(athleteId);
        if (!r || r.rr.length < CAP_SAMPLES_MIN) return null;
        const s = [...r.rr].sort((a, b) => a - b);
        return s[Math.floor(s.length * 0.9)] / F_MAX;
    }

    toJSON() {
        const pack = a => a.map(b => b.slice(-150).map(x => Math.round(x * 1000) / 1000));
        return {v: 3, share: pack(this.bins.share), open: pack(this.bins.open), boxed: pack(this.bins.boxed)};
    }

    /* Older formats (v1 shares of drag, v2 unscaled watts) meant something else: dropped, start from the prior. */
    load(json) {
        if (!json || json.v !== 3) return;
        for (const kind of ['share', 'open', 'boxed']) {
            if (Array.isArray(json[kind]) && json[kind].length === PRIOR_SHARE.length) {
                this.bins[kind] = json[kind].map(b => (Array.isArray(b) ? b.filter(Number.isFinite) : []));
            }
        }
    }
}
