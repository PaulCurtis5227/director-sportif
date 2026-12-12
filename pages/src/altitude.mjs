/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Altitude and the climb's top (v0.96.0; the user, 2026-12-11: "Seems like we should add an altitude meter to DS. I
 * always wanted one", then "both, current altitude and m to the top"). Your altitude is Zwift's own (state.altitude,
 * as Sauce gives it). The top: the crest of the climb you're on in the road ahead (engine/pacing-cue.mjs climbAhead,
 * the same crest as "top in N": a pause on the way up is not the top), from your route or Zwift's map. Pure.
 */

import {climbAhead} from './engine/pacing-cue.mjs';

export const TOP_MIN_M = 5;          // a top this little above you is a roller, not a climb: nothing shown
export const TOP_LOOK_M = 25000;     // on a route, a climb whose top isn't in the usual 3 km is looked for this far ahead

/* The profile's altitude at d (m from you), between its points; null outside it. */
function altAt(pts, d) {
    if (!pts.length || d < pts[0].d || d > pts.at(-1).d) return null;
    let i = 1;
    while (i < pts.length && pts[i].d < d) i++;
    if (i >= pts.length) return pts.at(-1).alt;
    const [a, b] = [pts[i - 1], pts[i]];
    return b.d > a.d ? a.alt + (b.alt - a.alt) * (d - a.d) / (b.d - a.d) : b.alt;
}

/*
 * The top of the climb you're on: {riseM (m above you), inM (m of road to it)}, or null (no climb: the road ahead
 * doesn't rise TOP_MIN_M to a crest, or the profile ends before its crest). pts: [{d (m from you), alt}] ahead.
 */
export function climbTop(pts) {
    const p = (pts || []).filter(x => x && Number.isFinite(x.d) && Number.isFinite(x.alt) && x.d >= 0);
    if (p.length < 4) return null;
    const crest = (climbAhead(p) || {}).crest;
    if (!crest) return null;
    const here = p[0].d <= 10 ? p[0].alt : null, top = altAt(p, crest.crestM);
    if (here == null || top == null) return null;
    const riseM = top - here;
    return riseM >= TOP_MIN_M ? {riseM, inM: crest.crestM} : null;
}

/*
 * The climb's top from the road ahead (pts, the usual 3 km), looking further on your route (far(maxM) -> pts) when
 * the road is still rising at its end. null off a climb.
 */
export function climbTopAhead(pts, far = null) {
    const near = climbTop(pts);
    if (near || !far || !pts || pts.length < 4) return near;
    const p = pts.filter(x => Number.isFinite(x.alt));
    if (p.length < 4 || !(p.at(-1).alt - p[0].alt >= TOP_MIN_M)) return null;   // not climbing to the end of what's seen
    return climbTop(far(TOP_LOOK_M));
}
