/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The two levels (docs/PLAN.md §31): where to sit, and the power that gets you there. Silent Grid tiles: they never
 * speak or wait for a call. Pure (fed by meter-engine.mjs each tick), so tested headless.
 *
 * Position level: you against the best seat, behind the wheel the DS picked (wheel-pick.mjs). The seat is the draft
 * default for now: in its line, wheel gap BEST_GAP_M 3 m (step 1: the applied draft is best at 2–4 m at every speed).
 * In a bend where the inside pays (bendCue: road saved against the draft lost, so slow hairpins and dirt, and alone
 * always) the seat moves toward the inside, held through the bend (meter-engine levelBend; 2026-11-28).
 *   alongM: + = closer than the seat (forward), − = further back; sideM: + = right of the wheel's line.
 *   ring: 'inner' (wheel gap 2–4 m, ±0.6 m), 'outer' (still drafting: overlap to the danger line 8.5 m, ±0.8 m;
 *   ±1.6 m level with the seat), 'outside'. boxed: in a wheel's box (pack-box.mjs share ≥ BOXED_SHARE).
 *
 * Power level: the power to ride now that brings the position bubble to the seat, from your power, as the
 * difference (target − you). PLAN §31 step 1 research/2026-11-27/follow.mjs "predict+self lag 3" (round 3, the best
 * on a steady wheel: inner 66–69% vs the rider's 47% at the same power; round 4 found no reference that does better
 * through wheel changes):
 *   target = P + m·v·(aWheel + aGrade + (want − closing) / 3 s − aYou), 0..cap
 *   aWheel = the wheel's speed change over the next LAG_S, predicted (research/2026-11-27/predict.mjs, its own last
 *     1 / 2 s, the riders just ahead of it and the grade it rides into: 72% of it explained at 3 s) / LAG_S
 *   aGrade = g × (the grade you reach in LAG_S − the grade now), from the road ahead
 *   want (m/s, + = close): wheel gap under 2 m: −drift (0.75 km/h: the slow drift back costs you least and boxes the
 *     rider behind longest); the danger line (8.5 m, or reaching it within 5 s): (gap − 3) / 4 s, up to Pmax while FRC
 *     is above 3 kJ ("jump"); between: (gap − 3) / 10 s, −0.2..0.5 m/s, never above max(FTP, holding power)
 *   your own wheel change (you came past the old wheel, or moved 0.4 m+ aside in 3 s with it 0.8 m+ aside): the new
 *     wheel's gap is no danger until it grows; the danger line starts at that gap + 2 m and comes back 0.3 m a second.
 * word: 'jump' over the jump line (the higher of jumpPct × Pmax and FTP; Pmax empty = 4.5 × FTP), 'coast' at 0 W.
 * diffW: rounded to 10 W; 0 under the power noise (NOISE_W).
 */
import {G} from './engine/model/constants.mjs';

export const LEVEL = {bestGapM: 3, innerGapM: [2, 4], innerSideM: 0.6, outerSideM: 0.8, outerWideSideM: 1.6,
                      overlapGapM: -1, dangerGapM: 8.5, bikeM: 1.5, boxedShare: 0.5};

/* {sideM, alongM, ring, boxed} for your wheel {gap (m, center to center), sideM (you right of its line, or of a bend's
   seat with bend: true, m)}, or null */
export function positionLevel(wheel, {boxShare = 0, bend = false} = {}, o = LEVEL) {
    if (!wheel || !Number.isFinite(wheel.gap)) return null;
    const wg = wheel.gap - o.bikeM;
    const side = Number.isFinite(wheel.sideM) ? wheel.sideM : 0;
    const a = Math.abs(side);
    const atSeat = wg >= o.innerGapM[0] && wg <= o.innerGapM[1];
    const ring = atSeat && a <= o.innerSideM ? 'inner' :
        wg >= o.overlapGapM && wg <= o.dangerGapM && a <= (atSeat ? o.outerWideSideM : o.outerSideM) ? 'outer' : 'outside';
    return {sideM: side, alongM: o.bestGapM - wg, ring, boxed: boxShare >= o.boxedShare, ...(bend ? {bend: true} : {})};
}

/*
 * With no wheel (alone, at the front, no draft) there is no draft to lose, so the best place is the cheapest line (the
 * user, 2026-11-28: "there is a right turn coming up. If it costs nothing I should turn into the corner"): a bend's
 * inside when it pays (meter-engine's bend seat, bend-live.mjs bendCue), else where you are. sideM: you right of the
 * bend's seat (m), or null. The same shape as positionLevel, free: true; ring 'inner' within innerSideM, else 'outer'.
 */
export function freeLevel(sideM = null, o = LEVEL) {
    const side = Number.isFinite(sideM) ? sideM : 0;
    return {sideM: side, alongM: 0, ring: Math.abs(side) <= o.innerSideM ? 'inner' : 'outer', boxed: false, free: true, bend: Number.isFinite(sideM)};
}

export const POWER_LEVEL = {lagS: 3, driftKmh: 0.75, tauS: 10, dangerGapM: 8.5, bestGapM: 3, dangerTauS: 4, reachS: 5,
                            frcLowJ: 3000, jumpPct: 0.5, pmaxPerFtp: 4.5, noiseW: 20, selfDecayMps: 0.3, selfMoveM: 0.4,
                            lineM: 0.8, histS: 4, bikeM: 1.5};
// predict.mjs, all rides, L = 3 s: bias, acc1, acc2, ahead, aheadFar, aheadAcc, grade -> the wheel's Δv (m/s) in 3 s
export const PREDICT_3S = [0.00, 3.10, -1.80, 0.08, 0.02, 1.25, -1.38];

export class PowerLevel {
    constructor(opts = {}) {
        this.o = {...POWER_LEVEL, ...opts};
        this.reset();
    }

    reset() {
        this.hist = [];        // [{wt, v, lat, byId: Map(id -> {x, v, lat})}]
        this.wheelId = null;
        this.selfFrom = null;  // your own wheel change: {gapM, wt}
    }

    /* the update closest to `s` seconds before the newest (within ±0.6 s), or null */
    back(s) {
        const now = this.hist.at(-1);
        let best = null;
        for (const h of this.hist) {
            const d = (now.wt - h.wt) / 1000;
            if (Math.abs(d - s) <= 0.6 && (!best || Math.abs(d - s) < Math.abs((now.wt - best.wt) / 1000 - s))) best = h;
        }
        return best;
    }

    /* the predicted speed change of rider `id` over lagS (m/s), from what is known now; null without them */
    predictDv(id, gradeAt) {
        const o = this.o, now = this.hist.at(-1), w = now.byId.get(id);
        if (!w) return null;
        const h1 = this.back(1), h2 = this.back(2);
        const w1 = h1 && h1.byId.get(id), w2 = h2 && h2.byId.get(id);
        const acc1 = w1 ? (w.v - w1.v) / ((now.wt - h1.wt) / 1000) : 0;
        const acc2 = w2 ? (w.v - w2.v) / ((now.wt - h2.wt) / 1000) : acc1;
        const ahead = [], far = [], acc = [];
        for (const [rid, r] of now.byId) {
            const d = r.x - w.x;
            if (rid === id || d < 0.5 || Math.abs(r.lat) > 4) continue;
            if (d <= 15) {
                ahead.push(r.v - w.v);
                const r2 = h2 && h2.byId.get(rid);
                if (r2) acc.push((r.v - r2.v) / ((now.wt - h2.wt) / 1000));
            } else if (d <= 35) far.push(r.v - w.v);
        }
        const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
        const gr = gradeAt ? (gradeAt(w.x + w.v * o.lagS) ?? 0) - (gradeAt(w.x) ?? 0) : 0;
        const f = [1, acc1, acc2, mean(ahead), mean(far), mean(acc), gr * G];
        return {dv: f.reduce((s, x, i) => s + x * PREDICT_3S[i], 0), acc1};
    }

    /*
     * wt (ms), v (m/s), power (W), massKg, lat (you, m toward your right along the road), wheelId (the picked wheel),
     * riders: [{id, x (m ahead of you, aligned), v (m/s), lat (m, their right of you +)}], gradeAt(d) (the road's grade
     * d m ahead, or null), ftpW, pMaxW, frcLeftJ, jumpPct.
     * Returns {targetW, diffW, word: null | 'jump' | 'coast', danger} or null (no wheel among the riders).
     */
    update({wt, v, power, massKg, lat = 0, wheelId, riders = [], gradeAt = null, ftpW, pMaxW = null, frcLeftJ = null, jumpPct = null}) {
        const o = this.o;
        if (!Number.isFinite(wt) || !Number.isFinite(v)) return null;
        if (this.hist.length && wt <= this.hist.at(-1).wt) return this.last ?? null;
        const byId = new Map(riders.filter(r => r && r.id != null && Number.isFinite(r.x)).map(r => [r.id, {x: r.x, v: r.v || 0, lat: r.lat || 0}]));
        const prevRow = this.hist.at(-1);
        this.hist.push({wt, v, lat, byId});
        while (this.hist.length > 2 && wt - this.hist[0].wt > o.histS * 1000) this.hist.shift();
        const w = wheelId != null ? byId.get(wheelId) : null;
        if (!w || !(ftpW > 0) || !(massKg > 0)) {
            this.wheelId = wheelId ?? null;
            this.last = null;
            return null;
        }
        const P = Number.isFinite(power) ? power : 0;
        const gap = w.x - o.bikeM;   // wheel gap, m
        // your own wheel change: you passed the old wheel, or moved over with it aside
        if (this.wheelId != null && wheelId !== this.wheelId && prevRow) {
            const old = byId.get(this.wheelId);
            const h3 = this.back(3) || this.hist[0];
            const passed = old && old.x < 0.5;
            const moved = old && Math.abs(lat - h3.lat) > o.selfMoveM && Math.abs(old.lat) > o.lineM;
            this.selfFrom = passed || moved ? {gapM: gap, wt} : null;
        }
        this.wheelId = wheelId;
        let dangerM = o.dangerGapM;
        if (this.selfFrom) {
            const raised = this.selfFrom.gapM + 2 - o.selfDecayMps * (wt - this.selfFrom.wt) / 1000;
            if (raised > o.dangerGapM) dangerM = raised;
            else this.selfFrom = null;
        }
        // your acceleration over ~2 s, the wheel's coming change, the grade you ride into
        const h2 = this.back(2) || (this.hist.length > 1 ? this.hist[0] : null);
        const aYou = h2 && h2 !== this.hist.at(-1) ? (v - h2.v) / ((wt - h2.wt) / 1000) : 0;
        const pred = this.predictDv(wheelId, gradeAt);
        const aWheel = pred ? pred.dv / o.lagS : 0;
        const aGrade = gradeAt ? G * ((gradeAt(v * o.lagS) ?? 0) - (gradeAt(0) ?? 0)) : 0;
        const closing = v - w.v;
        const hold = P + massKg * v * ((pred ? pred.acc1 : 0) - aYou - closing / 3);
        const reach = closing < 0 ? gap - closing * o.reachS : gap;
        const pMax = pMaxW > 0 ? pMaxW : o.pmaxPerFtp * ftpW;
        const danger = gap >= 2 && (gap >= dangerM || reach >= dangerM);
        let want, cap;
        if (gap < 2) {
            want = -o.driftKmh / 3.6;
            cap = Math.max(ftpW, hold);
        } else if (danger) {
            want = (gap - o.bestGapM) / o.dangerTauS;
            cap = Number.isFinite(frcLeftJ) && frcLeftJ < o.frcLowJ ? Math.max(ftpW, hold) : pMax;
        } else {
            want = Math.max(-0.2, Math.min(0.5, (gap - o.bestGapM) / o.tauS));
            cap = Math.max(ftpW, hold);
        }
        const targetW = Math.max(0, Math.min(cap, P + massKg * v * (aWheel + aGrade + (want - closing) / 3 - aYou)));
        const jumpLine = Math.max((jumpPct > 0 ? jumpPct : o.jumpPct) * pMax, ftpW);
        const word = targetW > jumpLine ? 'jump' : targetW < 1 ? 'coast' : null;
        const d = targetW - P;
        const diffW = Math.abs(d) < o.noiseW ? 0 : Math.round(d / 10) * 10;
        this.last = {targetW: Math.round(targetW), diffW, word, danger};
        return this.last;
    }
}

/* the road's grade d m ahead from road-ahead points [{d, alt}] (±10 m), or null without altitudes */
export function gradeAlong(pts) {
    if (!Array.isArray(pts) || pts.length < 2 || !pts.every(p => Number.isFinite(p.d) && Number.isFinite(p.alt))) return null;
    const altAt = d => {
        if (d <= pts[0].d) return pts[0].alt;
        const n = pts.length - 1;
        if (d >= pts[n].d) return pts[n].alt;
        let lo = 0, hi = n;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
        const a = pts[lo], b = pts[hi];
        return b.d > a.d ? a.alt + (b.alt - a.alt) * (d - a.d) / (b.d - a.d) : a.alt;
    };
    return d => (altAt(d + 10) - altAt(d - 10)) / 20;
}

/*
 * The Power level while the bunch is leaving you (PLAN §34; 11-29 6:10–6:42: "back off", −100..−260 and "coast" behind
 * a 10–15 m hole while the back four went with the user): the target is the bunch, not the wheel. Never under your
 * power now, no "coast"; at least what stops their lead growing within SPLIT_POWER_S (m·v·rate / 3 s). The wheel's own
 * "jump" stays. pl: PowerLevel's {targetW, diffW, word, danger} or null (no wheel).
 */
export const SPLIT_POWER_S = 3;
export function splitPower(pl, {rateMps = 0, v = 0, massKg = 0, power = 0} = {}, o = POWER_LEVEL) {
    const P = Number.isFinite(power) ? power : 0;
    const bunchW = P + (massKg > 0 && v > 0 ? massKg * v * Math.max(0, rateMps) / SPLIT_POWER_S : 0);
    const targetW = Math.max(pl && Number.isFinite(pl.targetW) ? pl.targetW : 0, P, bunchW);
    const d = targetW - P;
    return {targetW: Math.round(targetW), diffW: Math.abs(d) < o.noiseW ? 0 : Math.round(d / 10) * 10,
            word: pl && pl.word === 'jump' ? 'jump' : null, danger: !!(pl && pl.danger), split: true};
}
