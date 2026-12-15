/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * "Front's going" (v0.97.0; 2026-12-13 Lightning Lap finish: from 1.9 km to 520 m you sat 11th–12th of 12; the front
 * three went 3.3 -> 4.7 W/kg at 804 m and never eased: 5 m ahead at 960 m, 31 m at your jump at 370 m, while the
 * countdown said "jump in 45 … 20". The user: "Front is going should be a power call, not a distance call. Once they
 * ramp up they won't spin down"). The front FRONT_N riders of your group (you not among them): their W/kg over
 * NOW_S against their own usual (a 30 s running mean held while they cruise); going once NOW is RATIO × usual and
 * PLUS_WKG over it for HOLD_S, in the last FROM_M. It stays going to the line (they don't spin down). The call: the
 * watts to ride with them = their W/kg now × your weight. Others' power is read live only (fair: their FTP and
 * power, never their tank). And by distance too (the user: "I guess it should be power and distance, but I can't imagine
 * the distance one will fire all that often"): the front GAP_M+ ahead and GAIN_M more than GAIN_S ago (12-13: 12 m at
 * 804 m, +6 in 10 s, the same moment as the power). The same front rider only: a rider moving up to the front is
 * not the front leaving (the 12-13 replay fired at 1.4 km on that). A distance call ends when the gap closes again
 * (under GAP_M); a power call stays. Either only once riding with them takes MIN_FTP × your FTP: 11 of 19 races
 * replayed, 5 called the front "going" 1.3–1.5 km out at 250–290 W (a harder tempo, not the wind-up).
 *
 *   const f = new FrontGo(); f.update({wt, remainingM, front: [{power, kg}], youInFront, groupSize, myKg})
 *     -> {going, why: 'power' | 'distance', wkg, usualWkg, powerW} | null   (frontM: meters to your group's front)
 */
export const FRONT_GO = {n: 3, nowS: 5, usualS: 30, ratio: 1.25, plusWkg: 0.7, freeze: 1.1, minFtp: 1.25, holdS: 3, fromM: 1500, minGroup: 4,
                         gapM: 10, gainM: 5, gainS: 10};

export class FrontGo {
    constructor(p = FRONT_GO) { this.p = p; this.reset(); }
    reset() { this.now = []; this.gaps = []; this.usual = null; this.lastWt = null; this.overSince = null; this.going = false; this.why = null; }
    update({wt, remainingM, front = [], frontM = null, frontId = null, youInFront = false, groupSize = 0, myKg = null, ftpW = null}) {
        const p = this.p;
        if (!(remainingM > 0) || remainingM > p.fromM + 1500) { this.reset(); return null; }
        // hard enough to be the wind-up: their W/kg × your weight over MIN_FTP × your FTP (unknown: no floor)
        const hard = w => !(ftpW > 0 && myKg > 0) || (w != null && w * myKg >= p.minFtp * ftpW);
        const kgs = front.filter(o => Number.isFinite(o.power) && o.kg > 0).slice(0, p.n);
        const wkg = kgs.length ? kgs.reduce((a, o) => a + o.power / o.kg, 0) / kgs.length : null;
        const dt = this.lastWt != null && wt > this.lastWt ? Math.min(3, (wt - this.lastWt) / 1000) : 0;
        if (wt != null) this.lastWt = wt;
        // the distance: the front leaving you by GAIN_M in GAIN_S, GAP_M+ away
        if (Number.isFinite(frontM) && !youInFront) {
            if (this.gaps.length && this.gaps[0].id !== frontId) this.gaps = [];
            this.gaps.push({wt, m: frontM, id: frontId});
            while (this.gaps.length > 1 && this.gaps[1].wt <= wt - p.gainS * 1000) this.gaps.shift();
            const old = this.gaps[0];
            if (!this.going && remainingM <= p.fromM && groupSize >= p.minGroup && wt - old.wt >= p.gainS * 1000 * 0.8 &&
                frontM >= p.gapM && frontM - old.m >= p.gainM && hard(wkg)) { this.going = true; this.why = 'distance'; }
            if (this.going && this.why === 'distance' && frontM < p.gapM) { this.going = false; this.why = null; this.gaps = []; }
        }
        if (wkg == null || groupSize < p.minGroup) return this.read(null, myKg, youInFront);
        this.now.push({wt, wkg});
        while (this.now.length && this.now[0].wt < wt - p.nowS * 1000) this.now.shift();
        const nowWkg = this.now.reduce((a, x) => a + x.wkg, 0) / this.now.length;
        const over = this.usual != null && nowWkg >= this.usual * p.ratio && nowWkg >= this.usual + p.plusWkg;
        // the usual holds still once they're FREEZE over it: a steady ramp (12-13: 3.3 -> 4.7 over 30 s) otherwise drags
        // it up behind them and the call comes at 500 m, not 750
        if (!this.going && !over && dt > 0 && (this.usual == null || nowWkg < this.usual * p.freeze)) this.usual = this.usual == null ? wkg : this.usual + (1 - Math.exp(-dt / p.usualS)) * (wkg - this.usual);
        else if (this.usual == null) this.usual = wkg;
        if (!this.going && remainingM <= p.fromM && !youInFront && over && hard(nowWkg)) {
            this.overSince ??= wt;
            if (wt - this.overSince >= p.holdS * 1000) { this.going = true; this.why = 'power'; }
        } else if (!over) this.overSince = null;
        return this.read(nowWkg, myKg, youInFront);
    }
    read(nowWkg, myKg, youInFront = false) {
        if (!this.going || youInFront) return {going: false, why: null, wkg: nowWkg, usualWkg: this.usual, powerW: null};
        const powerW = nowWkg != null && myKg > 0 ? Math.round(nowWkg * myKg / 10) * 10 : null;
        return {going: true, why: this.why, wkg: nowWkg, usualWkg: this.usual, powerW};
    }
}
