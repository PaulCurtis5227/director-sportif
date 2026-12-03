/*
 * Efficiency Meter — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The box: Zwift's pack rule as measured (docs/PLAN.md §26; docs/FINDINGS.md 2026-11-16 "THE BOX IS A DRAFT CUT").
 * Sitting in line just behind a rider while you hold their speed or close on them, Zwift APPLIES only about BOX_FLOOR
 * (8%) of your air drag as draft while it still SHOWS the full draft (~36%): the box costs the difference, share ×
 * (reported draft − BOX_FLOOR × air), ~28% of air in the full box (70 W at 85 kg, 40 km/h; it grows with air drag, v³ and
 * your CdA, not m·v²). It never takes more than the draft you have (with no draft it costs nothing). Full from 1.0 to
 * 2.25 m center to center, fading to nothing by 5.25 m (wheel gap 3.75 m); dropping back or coming by at THROUGH_KMH+,
 * none (you get the full reported draft). v0.74.0 (DS v0.68.0); was 0.0036·m·v², full 1.25–3.0 m, gone at 3.25 m: that
 * fit mixed holding and dropping-back seconds and took the tail for a draft discount. The blocked "spikes" before the
 * box were timing noise in other riders' states (±66 W a second).
 * v0.76.0 (DS v0.69.0, docs/FINDINGS.md 2026-11-19 "the van in the pack"): the box cuts only the draft ONE wheel gives,
 * up to BOX_WHEEL_TOP (34%) of air: draft from riders further ahead, and a van's extra, gets through. In the full box
 * (research/2026-11-19/van-box.mjs, steady, holding) 1 rider ahead: 35% shown, 10% got; 2–3: 42 -> 16; 4+: 45 -> 22 (the
 * old rule cut all of them to 8%: 37 points in a pack, measured ~23); a van there: +5.8 points shown, +5.4 got.
 * Read from where the riders are, no energy balance needed: so it can also say when you are about to enter it.
 *
 * Distances are center to center along the road (wheels.mjs leads, states aligned to one moment); the meters show Wheel
 * gap = this − BIKE_LENGTH_M. Pure: tested in Node.
 */

import {leads} from './wheels.mjs';

import {UNIT_PER_M, BIKE_LENGTH_M} from './model/constants.mjs';
import {BOX_FLOOR, BOX_WHEEL_TOP, BOX_ALONG, BOX_FULL_FROM_M, BOX_FULL_TO_M, BOX_HALF_M, BOX_TO_M, BOX_FULL_SIDE_M,
        BOX_NONE_SIDE_M, OPENING_KMH, THROUGH_KMH, CLOSING_MIN_KMH, boxShare, boxW} from './model/box.mjs';

// the box's rule and shape are the model's (model/box.mjs, docs/PLAN.md §35); this file reads it off the riders around you
export * from './model/box.mjs';
export {UNIT_PER_M, BIKE_LENGTH_M};
export const LOOK_M = 15;              // riders further ahead than this are not watched for the box

/*
 * You against the riders ahead on your road and direction: {share (0..1, the box you are in now), rider (the rider whose
 * box it is, or the one you are closing on), along, aside (m; aside + = you are to their right), closingKmh (you minus
 * them, km/h; + = closing), secsToBox (seconds until you reach their box at this closing speed: in line within
 * BOX_NONE_SIDE_M, closing CLOSING_MIN_KMH..THROUGH_KMH, not yet in its full part; else null)}. Null without a state.
 * The box with the biggest share wins; with none, the nearest rider you are closing on.
 */
export function boxOf(entries, me, lead = null) {
    if (!me || !me.state) return null;
    const s = me.state;
    const L = lead || leads(entries);
    const mine = L.get(me);
    if (mine == null) return null;
    let best = null, next = null;
    for (const o of entries || []) {
        if (o === me || !o.state || o.state.roadId !== s.roadId || !!o.state.reverse !== !!s.reverse) continue;
        const x = L.get(o);
        if (x == null) continue;
        const along = x - mine;
        if (!(along > 0 && along <= LOOK_M)) continue;
        const aside = ((s.roadPosition ?? 0) - (o.state.roadPosition ?? 0)) / UNIT_PER_M * (s.reverse ? -1 : 1);
        const closingKmh = (s.speed || 0) - (o.state.speed || 0);
        const through = closingKmh >= THROUGH_KMH;
        const share = through || closingKmh < OPENING_KMH ? 0 : boxShare(along, aside);
        if (share > 0 && (!best || share > best.share || (share === best.share && along < best.along))) {
            best = {share, rider: o, along, aside, closingKmh};
        }
        if (along >= BOX_FULL_TO_M && Math.abs(aside) < BOX_NONE_SIDE_M && closingKmh >= CLOSING_MIN_KMH && !through && !(share > 0.5)) {
            const secs = Math.max(0, along - BOX_HALF_M) / (closingKmh / 3.6);
            if (!next || secs < next.secs) next = {rider: o, along, aside, closingKmh, secs};
        }
    }
    if (best) return {...best, secsToBox: next && best.share < 1 ? next.secs : null};   // in its blurred edge: the full part still ahead
    if (next) return {share: 0, rider: next.rider, along: next.along, aside: next.aside, closingKmh: next.closingKmh, secsToBox: next.secs};
    return {share: 0, rider: null, along: null, aside: null, closingKmh: null, secsToBox: null};
}
