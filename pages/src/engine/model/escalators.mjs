/*
 * Efficiency Meter — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version. This program is distributed WITHOUT ANY WARRANTY;
 * see the GNU General Public License <https://www.gnu.org/licenses/> for details.
 *
 * New York's subway escalators: ~20% ramps out of the subways, 50–100 m, with a boost built in (Zwift Insider:
 * nyc-expansion 2025-10-27, update 1.104 2025-12-16: the boost scales with W/kg). Measured on the 2026-10-20 Green to
 * Screen race (45 riders, 166 rider-escalators; research/2026-12-06/escalator-field.mjs): Zwift adds ~18.7 W per kg
 * (bike included) whatever your own power, so the ramp rides like a 3% climb (p10–p90 1.6–4.2%). 2026-12-08 Spinfinity:
 * the escalators lift you ~15 m in 7–8 s. They are not climbs: the director counted "steep" down to them and called
 * the feather on one (model 1.4.0). The descents into the subways are real and stay.
 *
 *   findEscalators(pts, courseId) -> [{fromM, toM, fromAlt, gainM}]   pts [{d m, alt m}], any spacing; New York only
 *   escalatorsAsRidden(pts, courseId) -> the points with each escalator at RIDES_LIKE_GRADE (the same array when none)
 */

export const NEW_YORK_COURSE = 8;        // Zwift's courseId (Sauce state.courseId)
export const ESCALATOR_UP = 0.10;        // the ramp: every step at least this steep
export const ESCALATOR_GRADE = 0.18;     // its steepest ESCALATOR_SPAN_M reaches this (escalators 19–20%; Empire's finish ramp 17%)
export const ESCALATOR_SPAN_M = 20;      // over 20 m at least, so a finely traced road's noise can't make one
export const ESCALATOR_MAX_M = 150;      // longest seen 100 m (Watts the Limit, Green to Screen)
export const RIDES_LIKE_GRADE = 0.03;    // measured, 2026-10-20 race (median 3.0%)

export function findEscalators(pts, courseId) {
    if (courseId !== NEW_YORK_COURSE || !Array.isArray(pts) || pts.length < 2) return [];
    const out = [];
    const up = i => pts[i + 1].d > pts[i].d && (pts[i + 1].alt - pts[i].alt) / (pts[i + 1].d - pts[i].d) >= ESCALATOR_UP;
    let i = 0;
    while (i + 1 < pts.length) {
        if (!up(i)) { i++; continue; }
        let j = i;
        while (j + 1 < pts.length && up(j)) j++;
        const len = pts[j].d - pts[i].d, gain = pts[j].alt - pts[i].alt;
        let steep = 0;
        for (let k = i, l = i; k < j; k++) {
            while (l < j && pts[l].d - pts[k].d < ESCALATOR_SPAN_M) l++;
            if (pts[l].d - pts[k].d >= ESCALATOR_SPAN_M) steep = Math.max(steep, (pts[l].alt - pts[k].alt) / (pts[l].d - pts[k].d));
        }
        if (len <= ESCALATOR_MAX_M && steep >= ESCALATOR_GRADE) {
            out.push({fromM: pts[i].d, toM: pts[j].d, fromAlt: pts[i].alt, gainM: gain});
        }
        i = j;
    }
    return out;
}

export function escalatorsAsRidden(pts, courseId) {
    const esc = findEscalators(pts, courseId);
    if (!esc.length) return pts;
    // each escalator lifts you by its rise above the 3% line: on it, what it has lifted so far; past it, all of it
    return pts.map(p => {
        let cut = 0;
        for (const e of esc) {
            if (p.d <= e.fromM) break;
            cut += p.d < e.toM ? (p.alt - e.fromAlt) - RIDES_LIKE_GRADE * (p.d - e.fromM) : e.gainM - RIDES_LIKE_GRADE * (e.toM - e.fromM);
        }
        return cut ? {...p, alt: p.alt - cut} : p;
    });
}
