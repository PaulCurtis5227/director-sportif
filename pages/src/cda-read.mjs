/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your CdA, read live on the bike you ride, with an honest ± (docs/PLAN.md §44 "Your CdA per bike"; the user,
 * 2026-12-25: "DS looks at its confidence in its calculation and publishes CDA and confidence back"). Two reads, each
 * with its own sd, merged by inverse variance (weights 1/sd²):
 *
 * - draft: Zwift's draft is a share of your own air drag with a hard ceiling, DRAFT_MAX × CdA (caffecter report/cda.mjs,
 *   docs/FINDINGS.md 2026-10-23): CdA = the 90th percentile of draftW / (½ρv³) while drafting ÷ DRAFT_MAX, only once
 *   the top tenth bunches at the ceiling (P98 / P90 ≤ CEILING_SPREAD). Only speed and draft: no power, weight,
 *   rolling or grade. Works in a pack, where the power read can't.
 * - power: the energy balance on no-draft pedaling seconds, in WINDOW_S windows: what's left of your power after
 *   rolling, climbing and speeding up = CdA × ½ρv³ (+ an offset held near 0, OFFSET_SD_W), fitted robustly so the
 *   windows lost to braking or bumps (a one-sided tail) count less.
 *   Works alone (a TT, a free ride, a break).
 *
 * The sd floors (DRAFT_SYS, POWER_SYS) are what the method can't see in one ride: the draft read's whole rides spread
 * 0.4% and sat 0.3–0.8% under the equipment table (FINDINGS 2026-10-23, 2026-11-06); the power read ran ~1.5% high on
 * the Zwift Steel (FINDINGS 2026-11-07). Pure.
 *
 *   const r = new CdaRead();
 *   r.update({wt, v, power, draftW, powerUp, height, massKg, crr, pushing})   // each of your states; v m/s, height m
 *   r.read({socks}) -> null | {cda, sd, source: 'draft' | 'power' | 'both', bare, draft, power}
 *        bare = with the aero socks taken out (what is kept per bike); draft / power = each read {cda, sd, n} or null
 *   r.reset()   // a bike swap: the reads start over
 *   cdaRecordOf(read, {bike, wheels, why}) -> the recording's event {cdaRead: {...}} (rounded), or null
 */
import {RHO, G, DRAFT_MAX, AERO_SOCKS_FACTOR} from './engine/model/index.mjs';

// draft read
export const DRAFT_MIN_KMH = 30;       // integer draft watts are noise when slow (report/cda.mjs)
export const DRAFT_MIN_W = 5;
export const DRAFT_PCT = 0.9;
export const DRAFT_MIN_N = 120;        // two minutes of drafting states
export const DRAFT_KEEP_N = 3600;      // the last hour
export const CEILING_SPREAD = 1.02;
export const DRAFT_SYS = 0.005;        // the method's own sd, as a share of CdA
export const DRAFT_CORR_S = 10;        // 1 Hz states hang together: an effective sample every 10 s
// power read
export const POWER_MIN_KMH = 25;
export const PEDAL_W = 50;
export const NO_DRAFT_W = 3;
export const WINDOW_S = 10;
export const POWER_MIN_WINDOWS = 12;   // two minutes alone
export const POWER_KEEP_WINDOWS = 360; // the last hour of windows
// the offset's prior: 0 ± 1 W. Let free (± 8 W) it traded against CdA and read the 11-06 Steel event 6% under its draft
// read; held near 0 the Steel and SL9 rides read 1–3% under it, inside the ± (research/2026-12-25, FINDINGS 2026-12-25)
export const OFFSET_SD_W = 1;
export const POWER_SYS = 0.01;
export const HUBER_K = 1.5;            // windows off by more than 1.5 × the spread count less
// Crr is not known to better than this (the model's pavement values vs the fits: 0.0040–0.0046, FINDINGS 2026-10-02 /
// 11-07), and rolling grows with v as the air grows with v³, so its error moves CdA most when slow: counted in the ±
export const CRR_SD = 0.0004;
// both
export const CDA_RANGE = [0.15, 0.45];
const GAP_S = 3;                       // a hole in your states longer than this ends a window

const sq = x => x * x;

export const CDA_REC_S = 300;   // a recording gets the read every 5 minutes (and at a swap, and at Stop)

const r4 = x => Math.round(x * 1e4) / 1e4, r5 = x => Math.round(x * 1e5) / 1e5;
const part = p => p ? {cda: r4(p.cda), sd: r5(p.sd), n: p.n, ...(p.offsetW != null ? {offsetW: Math.round(p.offsetW * 10) / 10, tail: Math.round(p.tail * 100) / 100} : {})} : null;

/* The read as a recording's event: why = 'every' | 'swap' (the bike just left) | 'stop'. */
export function cdaRecordOf(read, {bike = null, wheels = null, why = 'every'} = {}) {
    if (!read || !Number.isFinite(read.cda)) return null;
    return {cdaRead: {why, bike, wheels, cda: r4(read.cda), sd: r5(read.sd), source: read.source,
                      bare: read.bare ? r4(read.bare.cda) : null, draft: part(read.draft), power: part(read.power)}};
}

export class CdaRead {
    constructor() { this.reset(); }

    reset() {
        this.ratios = [];
        this.windows = [];      // [{x, y, z}]: window means of ½ρv³, of what's left of the power, of m·g·v (rolling per Crr)
        this.win = null;        // {x, y, z, s}: sums over the window being built
        this.prev = null;
    }

    update({wt, v, power, draftW = 0, powerUp = false, height, massKg, crr, pushing = false} = {}) {
        if (!Number.isFinite(wt) || !Number.isFinite(v)) return;
        const kmh = v * 3.6;
        // the draft read
        if (!powerUp && kmh >= DRAFT_MIN_KMH && draftW >= DRAFT_MIN_W) {
            this.ratios.push(draftW / (0.5 * RHO * v ** 3));
            if (this.ratios.length > DRAFT_KEEP_N) this.ratios.shift();
        }
        // the power read: one second's balance against the state before
        const p = this.prev;
        this.prev = {wt, v, power, height};
        const dt = p ? (wt - p.wt) / 1000 : 0;
        if (!p || !(dt > 0) || dt > GAP_S) { this.win = null; return; }
        const ok = !powerUp && !pushing && draftW < NO_DRAFT_W && [power, p.power, height, p.height, massKg, crr].every(Number.isFinite) &&
            power >= PEDAL_W && p.power >= PEDAL_W && kmh >= POWER_MIN_KMH && p.v * 3.6 >= POWER_MIN_KMH;
        if (!ok) { this.win = null; return; }
        const vm = (v + p.v) / 2;
        const left = (power + p.power) / 2 - crr * massKg * G * vm - massKg * G * (height - p.height) / dt -
            0.5 * massKg * (v * v - p.v * p.v) / dt;
        const w = this.win || (this.win = {x: 0, y: 0, z: 0, s: 0});
        w.x += 0.5 * RHO * vm ** 3 * dt; w.y += left * dt; w.z += massKg * G * vm * dt; w.s += dt;
        if (w.s >= WINDOW_S) {
            this.windows.push({x: w.x / w.s, y: w.y / w.s, z: w.z / w.s});
            if (this.windows.length > POWER_KEEP_WINDOWS) this.windows.shift();
            this.win = null;
        }
    }

    draftRead() {
        const n = this.ratios.length;
        if (n < DRAFT_MIN_N) return null;
        const rs = [...this.ratios].sort((a, b) => a - b);
        const q = f => rs[Math.min(n - 1, Math.floor(n * f))];
        const p90 = q(DRAFT_PCT);
        if (!(p90 > 0) || q(0.98) / p90 > CEILING_SPREAD) return null;   // never long enough at the ceiling
        const cda = p90 / DRAFT_MAX;
        if (cda < CDA_RANGE[0] || cda > CDA_RANGE[1]) return null;
        // the 90th percentile's own sd: √(p(1−p)/n_eff) ÷ the density there (from the 88th–92nd percentiles)
        const nEff = Math.max(1, n / DRAFT_CORR_S);
        const perP = (q(0.92) - q(0.88)) / 0.04;
        const stat = Math.sqrt(DRAFT_PCT * (1 - DRAFT_PCT) / nEff) * perP / DRAFT_MAX;
        return {cda, sd: Math.sqrt(sq(stat) + sq(DRAFT_SYS * cda)), n};
    }

    powerRead() {
        const ws = this.windows, n = ws.length;
        if (n < POWER_MIN_WINDOWS) return null;
        // y = c·x + o, o ~ N(0, OFFSET_SD_W²), fitted robustly (Huber, HUBER_K × the spread): braking and bumps are
        // episodes, a one-sided tail of windows losing more than the model (the Hanzo's free rides, 2026-12-25: median
        // leftover ~0 W, p90 +8..+15, p10 −3..−5); least squares put them into the offset and read CdA 3–4% low
        let wts = ws.map(() => 1), c = 0, o = 0, inv00 = 0, sig2 = sq(10);
        for (let it = 0; it < 20; it++) {
            let sw = 0, sxx = 0, sx = 0, sxy = 0, sy = 0;
            ws.forEach(({x, y}, i) => { const w = wts[i]; sw += w; sxx += w * x * x; sx += w * x; sxy += w * x * y; sy += w * y; });
            const a11 = sw + sig2 / sq(OFFSET_SD_W), det = sxx * a11 - sx * sx;
            if (!(det > 0)) return null;
            c = (sxy * a11 - sx * sy) / det;
            o = (sxx * sy - sx * sxy) / det;
            inv00 = a11 / det;
            const res = ws.map(({x, y}) => y - c * x - o);
            const mad = [...res].map(Math.abs).sort((a, b) => a - b)[n >> 1] * 1.4826;
            sig2 = Math.max(1, sq(mad));
            const k = HUBER_K * Math.sqrt(sig2);
            wts = res.map(r => (Math.abs(r) <= k ? 1 : k / Math.abs(r)));
        }
        if (c < CDA_RANGE[0] || c > CDA_RANGE[1]) return null;
        let sz = 0, sx = 0;
        for (const {x, z} of ws) { sx += x; sz += z; }
        const stat = Math.sqrt(sig2 * inv00);
        const crrPart = CRR_SD * sz / sx;   // rolling's error over the air per CdA, at this ride's speeds
        const tail = wts.filter(w => w < 1).length / n;
        return {cda: c, sd: Math.sqrt(sq(stat) + sq(POWER_SYS * c) + sq(crrPart)), n, offsetW: o, rmseW: Math.sqrt(sig2), tail};
    }

    read({socks = false} = {}) {
        const draft = this.draftRead(), power = this.powerRead();
        const reads = [draft, power].filter(Boolean);
        if (!reads.length) return null;
        const wsum = reads.reduce((t, r) => t + 1 / sq(r.sd), 0);
        const cda = reads.reduce((t, r) => t + r.cda / sq(r.sd), 0) / wsum;
        const sd = Math.sqrt(1 / wsum);
        const f = socks ? AERO_SOCKS_FACTOR : 1;
        return {cda, sd, source: draft && power ? 'both' : draft ? 'draft' : 'power', bare: {cda: cda / f, sd: sd / f}, draft, power};
    }
}
