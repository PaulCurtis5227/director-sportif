/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The draft: Zwift's reported draft as a share of your own air drag, by gap to the wheel ahead (center to center), by
 * place in a pack or a TTT line, and beside a line. Its cut by the box is box.mjs; the van and AERO are powerups.mjs.
 *
 * The pack's in-line draft by gap (PRIOR_SHARE) is from pack data of 3 rides (2026-09-29 race, 09-28 and 10-02 pacer
 * rides; riders matching their group's speed, flat road): 0.49 up to ~3.5 m behind the bike ahead, then fading: 4–4.5 m
 * 0.47, 5–5.5 m 0.41, 6–7 m 0.33, 8–9 m 0.25, 10–12 m 0.19. PRIOR_PENALTY rows: the old "too close" penalty in watts at
 * REF_KMH, kept for the Data Tap's stored curve's format (the box replaced it, v0.74.0).
 */

// Zwift's draft never goes above this share of your air (each rider's own cap; 0.494 the fitted typical value, 0.496 the
// most the learned curve allows)
export const DRAFT_CAP = 0.494;
export const DRAFT_MAX = 0.496;

export const GAP_EDGES = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8, 9, 10, 12, 15, 20];
// Per bin [GAP_EDGES[i], GAP_EDGES[i + 1]); nothing at >= 20 m.
export const PRIOR_SHARE = [0.494, 0.493, 0.493, 0.493, 0.492, 0.492, 0.492, 0.482, 0.470, 0.444, 0.405, 0.389,
                            0.330, 0.286, 0.247, 0.207, 0.194, 0.148, 0.08];
export const PRIOR_PENALTY = [22.6, 22.0, 23.1, 26.6, 30.1, 30.6, 23.2, 17.0, 14.5, 9.5, 0.6, -2.1,
                              -2.0, -3.7, -4.4, -4.6, -3.2, -3, -2];
export const PRIOR_PENALTY_BOXED = [26.3, 23.7, 23.4, 23.6, 25.0, 25.0, 21.5, 20.0, 17.7, 11.3, 5.9, 2.2,
                                    3.2, -3.7, -4.4, -4.6, -3.2, -3, -2];
export const REF_KMH = 37.4;         // the penalty rows are watts at this speed
export const PENALTY_EXP = 2;        // the penalty grows as (v/REF)^this (v0.68.4; was 1)
// By place in the group (model 1.2.0, 2026-12-02; research/2026-12-02/draft-places.mjs, docs/FINDINGS.md "The draft gap"):
// Zwift's reported draft as a share of each rider's OWN air (their CdA from their draft cap), by center-to-center gap to
// the nearest rider ahead in line (within 0.4 m to the side), holding its speed, steady, 910 riders (the 15-ride
// corpus, races and group rides). Places as the DS reads them (gap-curve groupLayout: riders ahead of you in your group):
// one = 2nd wheel, two = 3rd, deep = 3+ ahead, all = every place pooled. PLACE_SHARE = the AVERAGE second (for watts over
// time); PLACE_SHARE_TYPICAL = the median second (deep in a pack the typical second is at the cap). Bins under 100 seconds
// take their neighbor's ratio to the deep row. Was (1.0–1.1): factors from the November maps scaled so the all-places
// peak sat at the cap, which was really the deep row (the all-places average is ~7% under it) and put 2nd and 3rd wheel
// together (2nd wheel drafts ~0.05 less than 3rd).
export const PLACE_SHARE = {one: [0.16, 0.203, 0.312, 0.378, 0.386, 0.38, 0.374, 0.359, 0.344, 0.32, 0.296, 0.286, 0.257, 0.224, 0.201, 0.167, 0.128, 0.114, 0.125],
                            two: [0.309, 0.354, 0.398, 0.427, 0.433, 0.438, 0.434, 0.42, 0.409, 0.392, 0.369, 0.345, 0.323, 0.287, 0.258, 0.216, 0.183, 0.175, 0.163],
                            deep: [0.457, 0.467, 0.473, 0.477, 0.479, 0.479, 0.478, 0.475, 0.469, 0.452, 0.43, 0.415, 0.398, 0.365, 0.342, 0.318, 0.313, 0.299, 0.278],
                            all: [0.439, 0.449, 0.456, 0.459, 0.456, 0.452, 0.449, 0.446, 0.436, 0.418, 0.395, 0.376, 0.354, 0.318, 0.293, 0.26, 0.219, 0.142, 0.091]};
export const PLACE_SHARE_TYPICAL = {one: [0, 0.215, 0.368, 0.396, 0.392, 0.383, 0.374, 0.36, 0.345, 0.327, 0.288, 0.273, 0.254, 0.227, 0.199, 0.17, 0.133, 0.074, 0.004],
                                    two: [0.364, 0.391, 0.437, 0.459, 0.467, 0.473, 0.469, 0.443, 0.428, 0.394, 0.366, 0.35, 0.325, 0.287, 0.242, 0.204, 0.168, 0.164, 0.156],
                                    deep: [0.491, 0.491, 0.491, 0.491, 0.491, 0.491, 0.491, 0.491, 0.49, 0.464, 0.445, 0.429, 0.406, 0.363, 0.334, 0.312, 0.325, 0.316, 0.3],
                                    all: [0.491, 0.491, 0.491, 0.491, 0.49, 0.49, 0.489, 0.489, 0.48, 0.445, 0.422, 0.395, 0.367, 0.318, 0.273, 0.239, 0.172, 0.083, 0]};
// as factors on the prior (gap-curve's learned share keeps working): PLACE_SHARE / PRIOR_SHARE
export const PLACE_SHARE_X = Object.fromEntries(Object.entries(PLACE_SHARE).map(([p, r]) => [p, r.map((x, i) => x / PRIOR_SHARE[i])]));
export const placeOf = ahead => (ahead >= 3 ? 'deep' : ahead === 2 ? 'two' : ahead === 1 ? 'one' : 'all');

/* The in-line draft (share of your own air) by center-to-center gap in a pack, at a place ('one' | 'two' | 'deep' |
   'all'): the average second (typical: the median), never above DRAFT_MAX. Past GAP_EDGES' end: none. */
export function packShare(ccM, place = 'all', {typical = false} = {}) {
    if (!(ccM >= 0) || ccM >= GAP_EDGES.at(-1)) return 0;
    let i = 0;
    while (ccM >= GAP_EDGES[i + 1]) i++;
    const rows = typical ? PLACE_SHARE_TYPICAL : PLACE_SHARE;
    return Math.min(DRAFT_MAX, (rows[place] || rows.all)[i]);
}

/*
 * A TTT line (Zwift Insider's 4-rider test; our 2026-10-13 TTT energy balance agrees): Zwift's reported draft by place
 * within ~3.5 m center to center, 1 = the front. Place 6+ as the 5th.
 */
export const TTT_BY_PLACE = [0, 0.28, 0.37, 0.45, 0.49];

/*
 * Draft kept beside a LINE, by meters to the side of its line (research/2026-11-21/pass-beside.mjs: clean single lines,
 * nobody else near, 0.5–4 m behind a line rider, holding its speed; reported 45% of air in line, 43% at 0.2–0.4 m, 34% at
 * 0.4–0.6, 25% at 0.6–0.8, 16% at 0.8–1.0, 5% at 1.0–1.25, none past 1.25 m; coming through 3+ km/h a few points less).
 */
export const SIDE_FADE = [[0.1, 1], [0.3, 0.94], [0.5, 0.75], [0.7, 0.55], [0.9, 0.35], [1.125, 0.12], [1.375, 0]];
export function sideFade(sideM) {
    const s = Math.abs(Number.isFinite(sideM) ? sideM : 0), p = SIDE_FADE;
    if (s <= p[0][0]) return 1;
    for (let i = 1; i < p.length; i++) {
        if (s <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (s - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
    }
    return 0;
}
