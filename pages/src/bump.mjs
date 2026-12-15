/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version. This program is distributed WITHOUT ANY WARRANTY;
 * see the GNU General Public License <https://www.gnu.org/licenses/> for details.
 *
 * The watts you waste in contact (the Contact tile; the user, 2026-12-09: "bumping handle bars, scraping, collision"; v0.90.0; docs/FINDINGS.md 2026-12-08 "the red shield"): pushing into the rail or a rider
 * with Zwift's red shield up. Found from your own state (the user: "You can probably detect bumping/rubbing by steering
 * but not shifting"): you steer (state.activeSteer) and your place across the road (roadPosition) hardly moves. What it
 * costs is MEASURED, not looked up: the second's energy balance (power − what the second needed) over your usual balance
 * (a running baseline from the seconds you were not pushing, so the CdA / bike guess drops out). Steering without moving
 * costs nothing when there is nothing to push against (2026-12-08 race after minute 12: ~0 W), so the balance tells
 * the two apart. Race of truth 2026-12-08 (research/2026-12-08/bump-detect.mjs): +80..+221 W in each red-shield stretch.
 *
 *   const b = new BumpWatch();
 *   b.update({wt, roadId, roadPosition, steer, power, v, height, massKg, steadyW, pause})
 *     -> {w (W now, 3 s), state 'none' | 'contact', kj (this ride), s (seconds in contact)}
 *   steadyW = air + rolling − Zwift's draft + the pack cost (W) at this second; height = heightOf(state) (m)
 */

import {G} from './engine/model/constants.mjs';

export const UNIT_PER_M = 113513;            // roadPosition units per meter (director.mjs)
export const BUMP_STILL_MPS = 0.1;           // steering but moving across the road slower than this = pushing
export const BUMP_SHOW_W = 25;               // 'contact' from this many W (3 s): 2026-12-08 13:20 a shield in a right turn read 31 W (peak 35)
export const BUMP_AVG_S = 3;                 // the reading: the last 3 s
export const BASE_TAU_S = 60;                // your usual balance: a 60 s running mean of the seconds not pushing
const MIN_KMH = 15;
// v0.93.2 (the user, 2026-12-10: "Is it possible to delay it by a second to lower the false positives?"): 'contact'
// only once the 3 s reading has held BUMP_SHOW_W+ for BUMP_HOLD updates and you are still pushing (a lone noisy second,
// and the 3 s tail after a push ends, no longer show);
// and your usual balance starts over after a gap in the data (a new activity, a bike swap through the menus: 12-10 the
// Hanzo's baseline read the P74 +30 W for 25 s), measuring only once it has BASE_MIN_S of seconds behind it
export const BUMP_HOLD = 2;
export const BASE_GAP_S = 10;
export const BASE_MIN_S = 20;
export const PEDAL_W = 50;                   // pedaling from this many W (else coasting)

export class BumpWatch {
    constructor() { this.reset(); }

    reset() {
        this.prev = null;
        this.base = {pedal: null, coast: null};   // your usual balance, pedaling and coasting
        this.baseS = {pedal: 0, coast: 0};         // seconds in each since it (re)started
        this.streak = 0;
        this.pushing = false;
        this.recent = [];    // [{wt, w}]
        this.kj = 0;
        this.s = 0;
    }

    update({wt, roadId, roadPosition, steer, power, v, height, massKg, steadyW, pause = false}) {
        const p = this.prev;
        // a gap in Zwift's states (seen even while paused or settling): your usual balance starts over
        if (p && Number.isFinite(wt) && Number.isFinite(p.wt) && wt - p.wt > BASE_GAP_S * 1000) {
            this.base = {pedal: null, coast: null}; this.baseS = {pedal: 0, coast: 0}; this.recent = []; this.streak = 0;
        }
        this.prev = {wt, roadId, roadPosition, power, v, height};
        this.left = null;    // this second's balance, when measured (bike-kind.mjs reads it)
        if (pause || !p || !Number.isFinite(wt) || !Number.isFinite(power) || !Number.isFinite(v) || !Number.isFinite(height) ||
            !Number.isFinite(massKg) || !Number.isFinite(steadyW)) return this.reading(wt);
        const dt = (wt - p.wt) / 1000;
        if (!(dt >= 0.5 && dt <= 2) || v * 3.6 < MIN_KMH || roadId !== p.roadId) return this.reading(wt);
        const need = steadyW + massKg * G * (height - p.height) / dt + 0.5 * massKg * (v * v - p.v * p.v) / dt;
        const left = (power + p.power) / 2 - need;
        this.left = left;
        const across = Number.isFinite(roadPosition) && Number.isFinite(p.roadPosition) ?
            Math.abs(roadPosition - p.roadPosition) / UNIT_PER_M / dt : Infinity;
        const pushing = !!steer && across < BUMP_STILL_MPS;
        // pedaling and coasting each against their own usual balance: coasting (the tuck, a descent) runs ~60 W under
        // pedaling in the balance (2026-12-08: one baseline read −60 W after a 0 W descent, and a coasting shield at
        // 14:17 shows only against other coasting seconds); a second between the two (one end pedaling) counts for neither
        const mode = power >= PEDAL_W && p.power >= PEDAL_W ? 'pedal' : power < PEDAL_W && p.power < PEDAL_W ? 'coast' : null;
        let w = 0;
        if (!mode) {
            // nothing
        } else if (!pushing) {
            const k = Math.min(1, dt / BASE_TAU_S);
            this.base[mode] = this.base[mode] == null ? left : this.base[mode] + k * (left - this.base[mode]);
            this.baseS[mode] += dt;
        } else if (this.base[mode] != null && this.baseS[mode] >= BASE_MIN_S) {
            w = Math.max(0, left - this.base[mode]);
            if (w >= BUMP_SHOW_W) { this.kj += w * dt / 1000; this.s += dt; }
        }
        this.recent.push({wt, w});
        this.pushing = pushing;
        this.streak = this.avg(wt) >= BUMP_SHOW_W ? this.streak + 1 : 0;   // readings in a row at BUMP_SHOW_W+
        return this.reading(wt);
    }

    avg(wt) {
        if (Number.isFinite(wt)) this.recent = this.recent.filter(x => wt - x.wt < BUMP_AVG_S * 1000);
        return this.recent.length ? this.recent.reduce((t, x) => t + x.w, 0) / this.recent.length : 0;
    }

    reading(wt) {
        const w = this.avg(wt);
        return {w, state: w >= BUMP_SHOW_W && this.streak >= BUMP_HOLD && this.pushing ? 'contact' : 'none', kj: this.kj, s: this.s};
    }
}
