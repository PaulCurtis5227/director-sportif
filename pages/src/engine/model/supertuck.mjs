/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The supertuck: when Zwift tucks you.
 *
 * Zwift's rules (Zwift Insider, zwiftinsider.com/supertuck, updated 2026-08-13): Zwift tucks you automatically at
 * ~58 km/h or more, on −3% or steeper, under 11 W, out of the draft (not in a pack); not on TT or MTB frames; any
 * rule failing ends it. No cadence rule. No drag numbers: "doesn't make you faster", rest only.
 */

export const TUCK = {
    minKmh: 58,         // Zwift Insider: ~36 mph
    maxGrade: -0.03,    // −3% or steeper
    maxW: 11,           // under 11 W
    showKmh: 45,        // below this "+x km/h to tuck" is no use: blank
    coastKmh: 40,       // coasting from here up is the tuck's comparison (air drag dominates the balance)
    noFrames: ['tt', 'mtb'],
};

/*
 * Your tuck state now. kmh, grade (fraction), power (W), draft (W, Zwift's), bike (rider-model id).
 * {state: 'tucked' | 'ready' (fast enough, still pedaling: stop) | 'build' (needKmh more) | 'draft' (in the draft:
 * no tuck) | 'frame' (a TT or MTB frame), needKmh} or null off a descent.
 */
export function tuckState({kmh, grade, power, draft = 0, bike = null, powerUp = null} = {}) {
    if (!Number.isFinite(kmh) || !Number.isFinite(grade) || grade > TUCK.maxGrade) return null;
    if (TUCK.noFrames.includes(bike)) return {state: 'frame', needKmh: null};
    if (kmh < TUCK.showKmh) return null;
    if ((draft || 0) > 0) return {state: 'draft', needKmh: null};
    if (kmh >= TUCK.minKmh) return {state: (power || 0) < TUCK.maxW ? 'tucked' : 'ready', needKmh: 0};
    return {state: 'build', needKmh: TUCK.minKmh - kmh};
}

/*
 * What the tuck does to your drag (model 1.1.0): in RACE events it cuts CdA about 25%, like AERO (2026-10-27, 12 riders:
 * tuck CdA 0.217 against their own pedaling 0.294); in group rides and free rides it cuts nothing (2026-10-16/17: tuck
 * 0.283 against pedaling 0.280).
 */
export const RACE_TUCK_CDA_X = 0.75;
export const tuckCdaX = race => (race ? RACE_TUCK_CDA_X : 1);

