/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Road or TT bike after a swap, from your riding (v0.98.0; the user, 2026-12-13: "you don't need to know which bike,
 * just that a bike swap happened, and a list of potential bikes"; "if you can't tell the difference it just doesn't
 * matter"). docs/FINDINGS.md 2026-12-13 "Which bike after a swap?" (research/2026-12-13/bike-pick.mjs): frames of one
 * kind can't be told apart (and differ by 2–4 W at 40 km/h alone), road vs TT can, but only against THIS ride's balance
 * (yours drifts ~13 W ride to ride): right 92% at 10 s of no draft, 95–96% at 30–120 s, with the offset from before the
 * swap. The 12-10 swap read TT for 30 s after it, road by 60 s.
 *
 * Each no-draft pedaling second: your balance with no air (left + the air term, so any CdA can be put back). Before a
 * swap: your offset = the mean balance on the bike you were on (last BEFORE_S seconds). After it: each candidate's mean
 * balance against that offset; the nearest wins, decided at DECIDE_S no-draft seconds, looked at again at RECHECK_S.
 * Pure.
 *
 *   const k = new BikeKindWatch();
 *   k.update({wt, left, airW, cda, draftW, power})   // left = power − need at the bike you're set to (airW at cda)
 *   k.swapped({candidates: {road: 0.283, tt: 0.264}})  // a swap: from here on the pick; candidates = CdA by bike id
 *   -> k.result: null | {pick, s, means: {id: W}, final}   (new object each time it decides)
 */

export const BEFORE_S = 300;          // your offset: the last 300 no-draft s before the swap (the replay used 300)
export const BEFORE_MIN_S = 30;       // fewer than this before the swap: no offset, no pick
export const SKIP_S = 10;             // the swap's first seconds left out (a swap through the menus, settling)
export const DECIDE_S = [60, 120, 300];   // no-draft seconds after the swap at which it picks (the last is final)
export const NO_DRAFT_W = 3;
export const PEDAL_W = 50;

const TT_KIND = new Set(['tt', 'espada']);
export const kindOf = bike => (TT_KIND.has(bike) ? 'tt' : 'road');

export class BikeKindWatch {
    constructor() { this.reset(); }

    reset() {
        this.before = [];      // {wt, v}: balance at the bike set then
        this.after = null;     // {from wt, candidates, offset, rows: [{airPerCda, base}], step}
        this.result = null;
    }

    update({wt, left, airW, cda, draftW, power}) {
        if (![wt, left, airW, cda, power].every(Number.isFinite) || !(cda > 0)) return this.result;
        if ((draftW || 0) >= NO_DRAFT_W || power < PEDAL_W) return this.result;
        const airPerCda = airW / cda, base = left + airW;   // the balance with no air: base − airPerCda × CdA
        const a = this.after;
        if (!a) {
            this.before.push(left);
            if (this.before.length > BEFORE_S) this.before.shift();
            return this.result;
        }
        if (wt - a.wt < SKIP_S * 1000) return this.result;
        a.rows.push({airPerCda, base});
        if (a.step < DECIDE_S.length && a.rows.length >= DECIDE_S[a.step]) {
            const means = {};
            for (const [id, c] of Object.entries(a.candidates)) {
                means[id] = a.rows.reduce((t, r) => t + r.base - r.airPerCda * c, 0) / a.rows.length - a.offset;
            }
            const pick = Object.keys(means).sort((x, y) => Math.abs(means[x]) - Math.abs(means[y]))[0];
            a.step++;
            this.result = {pick, s: a.rows.length, means, final: a.step >= DECIDE_S.length};
            // the seconds since the swap, at the bike picked, are the next swap's offset
            this.before = a.rows.slice(-BEFORE_S).map(r => r.base - r.airPerCda * a.candidates[pick]);
            if (this.result.final) this.after = null;
        }
        return this.result;
    }

    /* A swap happened. Without enough riding before it there is nothing to measure against: no pick (returns false). */
    swapped({wt, candidates}) {
        this.result = null;
        const ids = Object.keys(candidates || {});
        if (this.before.length < BEFORE_MIN_S || ids.length < 2) { this.after = null; return false; }
        const offset = this.before.reduce((t, x) => t + x, 0) / this.before.length;
        this.after = {wt, candidates, offset, rows: [], step: 0};
        this.before = [];
        return true;
    }
}
