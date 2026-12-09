/*
 * Efficiency Meter — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * How the road really rolls, learned from your own ride (2026-12-04; the user: "In Fine and Sandy there were a lot of calls
 * for dirt ... described as sand and that it had a rolling resistance of pavement"; "Do both"). Sauce's map style is not
 * Zwift's physics surface: on Makuri road 129 its COUNTRYDIRT rolled as pavement for the first 30% and the last 10% and as
 * dirt in between, the same label on road 6 as dirt and on road 41 as pavement (research/2026-12-04/sand-crr.mjs,
 * dirt-survey.mjs). Each steady, draft-free second, the rolling resistance the energy balance asks for:
 *   Crr = (power − Δ½mv²/Δt − m·g·Δh/Δt − ½ρ·CdA·v³) / (m·g·v)
 * with your CdA calibrated on the map's pavement (the median of the last CDA_KEEP pavement seconds at the table's pavement
 * Crr for your tyres), so bike, kit and size cancel. Kept per road in LEARN_BIN_M stretches; a stretch the map calls rough
 * (its Crr for your tyres at least ROUGH_EXTRA over pavement) that has LEARN_MIN_S seconds (with LEARN_POOL stretches
 * either side) measuring nearer pavement than
 * the map's surface is learned as pavement: surfaceAt says so and road-map.mjs RoadMap uses it (under you, ahead, how
 * long it lasts). Nothing else is ever learned (pavement the map calls pavement stays pavement); one that measures like the
 * map stays the map's. The first pass on a stretch trusts the map.
 *   const learn = new SurfaceLearn();
 *   learn.update(s, {massKg, mapSurface, atM, tyre})   // your own state, each tick (s: Sauce's state)
 *   learn.surfaceAt(courseId, roadId, atM, mapSurface) -> 'pavement' | null (null: the map's)
 *   learn.toJSON() / SurfaceLearn.fromJSON(x)           // kept between rides by the window (meters.mjs)
 */
import {SURFACES} from './model/surfaces.mjs';
import {RHO, G} from './model/constants.mjs';
import {heightOf} from './model/physics.mjs';

export const LEARN_BIN_M = 25;       // stretches of road (m)
export const LEARN_MIN_S = 6;        // measured seconds before a stretch is believed (pooled with its neighbors)
export const LEARN_POOL = 2;         // stretches either side pooled with it (±50 m: one pass gives ~3 s per stretch)
export const LEARN_KEEP = 20;        // seconds kept per stretch (the latest)
export const CDA_KEEP = 120;         // pavement seconds for your CdA
export const CDA_MIN_S = 20;         // ...before any stretch is measured
export const ROUGH_EXTRA = 0.003;    // a surface this much over pavement (your tyres) is worth checking
export const STEADY_MPS2 = 0.3;      // speeding up or slowing more than this: the second isn't used
export const BINS_MAX = 20000;       // stretches kept (500 km of road)

const crrOf = (surface, tyre) => {
    const x = SURFACES.find(y => y.id === surface);
    return x ? x.crr[tyre] ?? x.crr.road : null;
};
const median = a => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? s[Math.floor(s.length / 2)] : NaN;
};

export class SurfaceLearn {
    constructor() {
        this.bins = new Map();   // `${courseId}|${roadId}|${bin}` -> [crr, ...]
        this.cdas = [];
        this.prev = null;
    }

    static key(courseId, roadId, atM) {
        return `${courseId}|${roadId}|${Math.floor(atM / LEARN_BIN_M)}`;
    }

    /* Your state this tick; mapSurface: the map's surface where you are (road-map.mjs styleCategory), atM: m along the road. */
    update(s, {massKg, mapSurface, atM, tyre = 'road'} = {}) {
        const p = this.prev;
        const now = s && Number.isFinite(s.worldTime) ? {wt: s.worldTime, v: (s.speed || 0) / 3.6, alt: heightOf(s), power: s.power,
                                                        road: `${s.courseId}|${s.roadId}`, clean: !s.draft && !s.activePowerUp} : null;
        this.prev = now;
        if (!now || !p || !(massKg > 0) || !Number.isFinite(atM) || !mapSurface) return;
        const dt = (now.wt - p.wt) / 1000;
        if (!(dt > 0.5 && dt < 2) || now.road !== p.road || !now.clean || !p.clean) return;
        const v = (now.v + p.v) / 2;
        if (v < 5 || Math.abs(now.v - p.v) / dt > STEADY_MPS2 || !Number.isFinite(now.alt) || !Number.isFinite(p.alt) ||
            !Number.isFinite(now.power) || !Number.isFinite(p.power)) return;
        const rest = (now.power + p.power) / 2 - 0.5 * massKg * (now.v ** 2 - p.v ** 2) / dt - massKg * G * (now.alt - p.alt) / dt;
        const pave = crrOf('pavement', tyre), here = crrOf(mapSurface, tyre);
        if (mapSurface === 'pavement') {
            const cda = (rest - pave * massKg * G * v) / (0.5 * RHO * v ** 3);
            if (cda > 0.12 && cda < 0.5) {
                this.cdas.push(cda);
                if (this.cdas.length > CDA_KEEP) this.cdas.shift();
            }
            return;
        }
        if (this.cdas.length < CDA_MIN_S || here == null || pave == null || here - pave < ROUGH_EXTRA) return;
        const crr = (rest - 0.5 * RHO * median(this.cdas) * v ** 3) / (massKg * G * v);
        if (!Number.isFinite(crr)) return;
        const k = SurfaceLearn.key(s.courseId, s.roadId, atM);
        const a = this.bins.get(k) || [];
        a.push(Math.round(crr * 1e5) / 1e5);
        if (a.length > LEARN_KEEP) a.shift();
        this.bins.delete(k);   // the latest last: the oldest stretch goes first past BINS_MAX
        this.bins.set(k, a);
        if (this.bins.size > BINS_MAX) this.bins.delete(this.bins.keys().next().value);
    }

    /* 'pavement' where a stretch the map calls rough has measured as pavement; else null (the map's surface stands). */
    surfaceAt(courseId, roadId, atM, mapSurface, tyre = 'road') {
        if (!mapSurface || mapSurface === 'pavement' || !Number.isFinite(atM)) return null;
        const bin = Math.floor(atM / LEARN_BIN_M);
        if (!this.bins.has(`${courseId}|${roadId}|${bin}`)) return null;   // never measured right here: the map's
        const a = [];
        for (let k = bin - LEARN_POOL; k <= bin + LEARN_POOL; k++) a.push(...(this.bins.get(`${courseId}|${roadId}|${k}`) || []));
        if (a.length < LEARN_MIN_S) return null;
        const pave = crrOf('pavement', tyre), here = crrOf(mapSurface, tyre);
        if (pave == null || here == null || here - pave < ROUGH_EXTRA) return null;
        const m = median(a);
        return Math.abs(m - pave) < Math.abs(m - here) ? 'pavement' : null;
    }

    toJSON() {
        return {v: 1, bins: [...this.bins]};
    }

    static fromJSON(x) {
        const l = new SurfaceLearn();
        if (x && x.v === 1 && Array.isArray(x.bins)) {
            for (const e of x.bins.slice(-BINS_MAX)) {
                if (Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1])) {
                    const a = e[1].filter(Number.isFinite).slice(-LEARN_KEEP);
                    if (a.length) l.bins.set(e[0], a);
                }
            }
        }
        return l;
    }
}
