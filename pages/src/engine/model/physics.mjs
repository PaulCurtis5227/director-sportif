/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Cycling power physics: power ⇄ speed on a grade, with drag, rolling, gravity and the draft. Pure functions.
 *
 * Units: speed m/s, mass kg, grade as a fraction (0.05 = 5%), power W, CdA m², altitude m.
 * Sauce's `state.speed` is km/h and `state.grade` is already a fraction (stats.mjs computes it as
 * Δaltitude/Δdistance) — convert speed with kmhToMs() at the boundary.
 */
import {G, RHO, BIKE_KG, ROAD_CRR, FALLBACK_HEIGHT_CM, FALLBACK_WEIGHT_KG} from './constants.mjs';
import {sizeCda} from './rider.mjs';

export {G};

/* The defaults when a caller has nothing better (constants.mjs says where each comes from). */
export const DEFAULTS = Object.freeze({
    rho: RHO,
    bikeMassKg: BIKE_KG,
    crr: ROAD_CRR,
    heightCm: FALLBACK_HEIGHT_CM,
    weightKg: FALLBACK_WEIGHT_KG,
});

export function kmhToMs(kmh) {
    return kmh / 3.6;
}

export function msToKmh(ms) {
    return ms * 3.6;
}

function slope(grade) {
    const g = grade || 0;
    const h = Math.sqrt(1 + g * g);
    return {sin: g / h, cos: 1 / h};
}

/* Prior CdA for a rider whose bike is unknown (a road bike, stock wheels), from height and weight; missing fields fall
   back to DEFAULTS. Model 1.0.0: the rider model's size scaling (rider.mjs), was Bassett's frontal area × cd 0.90. */
export function cdaPrior({heightCm, weightKg} = {}) {
    return sizeCda({heightCm: heightCm || DEFAULTS.heightCm, weightKg: weightKg || DEFAULTS.weightKg});
}

/* Aero power (W) with no draft at speed v. */
export function aeroPower(v, cda, rho = DEFAULTS.rho) {
    return 0.5 * rho * cda * v * v * v;
}

/*
 * Power breakdown to ride at speed `v` (m/s). `draftW` is the watts Zwift reports as saved
 * (`state.draft`), subtracted from aero. `accel` (m/s²) adds the kinetic-energy term.
 * `solo` is the same speed with no draft — the "what this speed would cost alone" figure.
 */
export function powerComponents({v, grade = 0, massKg, cda, crr = DEFAULTS.crr, rho = DEFAULTS.rho,
                                 accel = 0, draftW = 0}) {
    const {sin, cos} = slope(grade);
    const roll = crr * massKg * G * cos * v;
    const gravity = massKg * G * sin * v;
    const aero = aeroPower(v, cda, rho);
    const kinetic = massKg * accel * v;
    const solo = roll + gravity + aero + kinetic;
    return {roll, gravity, aero, kinetic, draft: draftW, solo, total: solo - draftW};
}

export function powerRequired(opts) {
    return powerComponents(opts).total;
}

/*
 * Steady-state speed (m/s) that `power` sustains. `draftFraction` (0..1) scales aero down —
 * convert Zwift's draft watts with draftFraction = draftW / aeroPower(vObserved, cda), since the
 * watts saved scale with v³. Bisection: required power is monotonic in v for v > 0 whenever the
 * rider isn't coasting down a hill faster than terminal speed, which we clamp at `vMax`.
 */
export function speedForPower({power, grade = 0, massKg, cda, crr = DEFAULTS.crr, rho = DEFAULTS.rho,
                               draftFraction = 0, vMax = 40}) {
    const effCda = cda * (1 - Math.min(Math.max(draftFraction, 0), 0.95));
    const need = v => powerComponents({v, grade, massKg, cda: effCda, crr, rho}).total;
    let lo = 0;
    let hi = vMax;
    if (need(hi) < power) {
        return hi;
    }
    for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (need(mid) < power) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    return (lo + hi) / 2;
}
