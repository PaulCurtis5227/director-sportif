/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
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
 */

export const BOX_FLOOR = 0.08;         // the draft Zwift applies in the full box, share of your air drag (research/2026-11-16/
                                       // box-fit.mjs: one rider ahead, holding, 1–2.5 m c-c: 31–37% shown, 8–9% applied)
export const BOX_WHEEL_TOP = 0.34;     // v0.76.0: the box cuts the draft only up to this share of air (one wheel's draft);
                                       // above it (riders further ahead, a van) the draft gets through
// the shape, free (box-fit.mjs: 943k steady steps, 93k holding one rider's speed, zero = riders in the same groups with
// nobody ahead; the share of (shown − BOX_FLOOR) not applied): along, center to center
export const BOX_ALONG = [[0, 0], [0.25, 0.7], [0.5, 0.75], [1.0, 1], [2.25, 1], [2.5, 0.9], [3.0, 0.63], [3.5, 0.36],
                          [4.0, 0.3], [4.5, 0.14], [5.0, 0.05], [5.25, 0]];
export const BOX_FULL_FROM_M = 1.0;    // full from here...
export const BOX_FULL_TO_M = 2.25;     // ...to here, then fading
export const BOX_HALF_M = 3.24;        // half of it here (the "you're about to be in it" mark)
export const BOX_TO_M = 5.25;          // nothing from here
// sideways the cut is bounded by the draft, which already fades (0.25–0.5 m 27% of air, 0.75 m+ ~0): full to 0.6 m
export const BOX_FULL_SIDE_M = 0.6;    // full within this far to the side of their line...
export const BOX_NONE_SIDE_M = 0.8;    // ...fading to nothing here
export const OPENING_KMH = -0.3;       // you minus them: slower than this = dropping back, no box
export const THROUGH_KMH = 3;          // closing this much faster: coming through, no box (block-rule.mjs)
export const CLOSING_MIN_KMH = 0.1;    // closing at least this fast counts as "on the way in"
// In a TTT's single line the shape along differs (2026-11-17 ZRL TTT, every rider's power, 3,460 holding steps:
// research/2026-11-17/ttt-checks.mjs §3, the cut by 0.25 m center to center: 16–18 points of air to 2.75 m, 11.3 at 3.0,
// 2.3 at 3.25, ~0 at 3.5–3.75, then 0–6 (noisy, ~1.7 mean) to 5.0 m); overlapping wheels (0.5–1.25 m) from the pack data.
// One race: the pack's second step (a third, to ~3.2 m wheel gap) was small there.
export const BOX_ALONG_TTT = [[0.25, 0], [0.5, 0.7], [1.0, 0.75], [1.25, 1], [2.75, 1], [3.0, 0.65], [3.25, 0.15], [3.5, 0.1],
                              [5.0, 0.1], [5.25, 0]];

/* How much of the box this spot is in (0..1), from along (center to center, m) and aside (m, either side); speed aside.
   shape: BOX_ALONG (a pack, the default) or BOX_ALONG_TTT (a team time trial's single line). */
export function boxShare(along, aside, shape = BOX_ALONG) {
    if (!(along > Math.max(0, shape[0][0]) && along < shape.at(-1)[0])) return 0;
    let lengthwise = 0;
    for (let i = 1; i < shape.length; i++) {
        const [a0, f0] = shape[i - 1], [a1, f1] = shape[i];
        if (along <= a1) { lengthwise = f0 + (f1 - f0) * (along - a0) / (a1 - a0); break; }
    }
    const a = Math.abs(aside);
    if (a <= BOX_FULL_SIDE_M) return lengthwise;
    if (a >= BOX_NONE_SIDE_M) return 0;
    return lengthwise * (BOX_NONE_SIDE_M - a) / (BOX_NONE_SIDE_M - BOX_FULL_SIDE_M);
}

/* The box's cost (W): the draft not applied, for Zwift's reported draftW (W) and your undrafted air drag airW (W): the
   draft between BOX_FLOOR and BOX_WHEEL_TOP of air (v0.76.0: draft above the top gets through). */
export const boxW = (draftW, airW, share = 1) => (Number.isFinite(draftW) && Number.isFinite(airW) && airW > 0 && share > 0 ?
    share * Math.max(0, Math.min(draftW, BOX_WHEEL_TOP * airW) - BOX_FLOOR * airW) : 0);

/*
 * The closing brake (model 1.3.0; docs/FINDINGS.md 2026-12-04 "the box vs a brake when closing" and 2026-12-06 "one
 * brake, not two?"). On top of the box, closing slowly on a wheel in line slows you as a fixed deceleration (∝ m·v, not
 * air drag: 16 / 23 / 21 W at 25–35 / 35–40 / 40–45 km/h while air went 126 -> 288 W). ONE effect: it shifts nearly
 * every second (p50–p90 +0.02–0.03 m/s²) and the "hard brakes" (> 0.25 m/s²) are its tail, rising and vanishing with it
 * over the same closing window; usually ~20 W, now and then several times that (research/2026-12-06/brake-one-effect.mjs:
 * held at its median shift it predicts 0.84% hard seconds, seen 1.4–2.6%). The table is the MEAN, tail included.
 * Measured with one rider in line (aside < 0.6 m) 1.25–3 m center to center, ~1 s steps, 28–45 km/h, against holding the
 * same wheel (the box in both); elsewhere it is assumed to follow the box's footprint (boxShare). Not measured: packs
 * (2+ riders near), power-ups.
 */
// [closing km/h (you − them), mean extra deceleration m/s²] (W ÷ ~900 W per m/s² at 35 km/h, ~85 kg + bike)
export const CLOSING_BRAKE = [[0.2, 0], [0.4, 0.016], [0.75, 0.020], [1.25, 0.022], [1.75, 0.007], [2.25, 0]];

/* The closing brake's mean deceleration (m/s²) at closingKmh (you minus them; + = closing). 0 outside 0.2–2.25 km/h. */
export function closingBrakeDecel(closingKmh) {
    const t = CLOSING_BRAKE;
    if (!(closingKmh > t[0][0] && closingKmh < t.at(-1)[0])) return 0;
    for (let i = 1; i < t.length; i++) {
        const [k0, d0] = t[i - 1], [k1, d1] = t[i];
        if (closingKmh <= k1) return d0 + (d1 - d0) * (closingKmh - k0) / (k1 - k0);
    }
    return 0;
}

/*
 * No closing brake without draft (model 1.5.0; docs/FINDINGS.md 2026-12-08; the user: "they disabled braking on TT
 * bikes, not on 0 draft"). Your own seconds closing 0.5–2 km/h on a wheel 1.25–3 m in line: road bike with draft,
 * +13.4 ± 2.0 W over holding (21 rides, research/2026-12-08/brake-steer.mjs); a TT bike in 12 free rides (no draft),
 * −3..−4 W against alone (no-draft-riders.mjs); the PROJECT 74 (a halo road bike) in a race of truth (draft off for
 * everyone) mid-race +1..+4 W. Every no-brake case had no draft: a TT bike, or a draft-off event. Whether it's the bike
 * or the draft needs a road bike in a draft-off event; until then: no draft, no brake (a TT bike never drafts).
 */
export const CLOSING_BRAKE_DRAFTLESS = false;

/* The closing brake's cost (W) for massKg (rider + bike) at v (m/s), closing at closingKmh, share = the box share there;
   draftless: you get no draft (a TT bike, a draft-off event: none, CLOSING_BRAKE_DRAFTLESS). */
export const closingBrakeW = (closingKmh, massKg, v, share = 1, {draftless = false} = {}) =>
    (draftless && !CLOSING_BRAKE_DRAFTLESS) ? 0 :
    (Number.isFinite(massKg) && Number.isFinite(v) && v > 0 && share > 0 ? share * closingBrakeDecel(closingKmh) * massKg * v : 0);
