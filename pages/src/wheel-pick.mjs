/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your wheel: the rider ahead giving you draft, for the Wheel gap, Position and everything that reads "the wheel in
 * line". wheels.mjs calls a rider in line only within 0.44 m sideways (INLINE_LANE), so sitting a little to the side
 * of a wheel made the Wheel gap jump to the next rider in line, often 10 m+ up the road (the user, 2026-11-07: "I will
 * be on a wheel a little to the side and all of the sudden the wheel gap is looking 30 feet up the road"; "if I am
 * getting good draft from a wheel, I should see gap to that wheel").
 * So each rider ahead is scored by the draft they'd give you: the share by gap (gap-curve's steps, smoothed) × a
 * sideways factor. Alone behind one wheel Zwift keeps 91% of the in-line draft at 0.3–0.6 m aside, 66% at 0.6–1 m,
 * 40% at 1–1.5 m (docs/FINDINGS.md, straights); in a pack the offset barely matters (99% to 1.5 m). With good draft
 * (draftQ ≥ GOOD_Q) the wheel giving it is near, so the pack factor is used and the nearest wheel within 1.5 m aside
 * wins; without it, the lone-pair factor. A rider beside you (wheels overlapping: under ASIDE_FROM_M center to
 * center) gives no draft and is no wheel unless right in line. The wheel you're on is kept while it scores within
 * KEEP of the best, so two riders side by side ahead don't swap every second.
 * v0.60.3 (2026-11-08 Tour of Watopia stage 5: "right up on the wheel, and the wheel gap said 10 feet"): the share is flat
 * to 3.5 m, so a rider who slotted in between you and your wheel scored no better than it, and KEEP held the wheel
 * behind them: the gap read 2.5–3 m (8–10 ft) while you sat 0–0.5 m off the new wheel, on 25–50% of the ticks with a
 * rider in front (research/2026-11-08/wheel-gap-check.mjs, 4 rides). Now every rider within KEEP of the best draft is a
 * wheel you could be on, and the NEAREST of them is yours (the one between you and the others takes the wind); the
 * wheel you are on stays until another is SWITCH_M nearer.
 * v0.67.1 (2026-11-14: "wheel gap went to -4.x" ft): a rider level with you, under MIN_GAP_M 0.5 m center to center (where
 * the box starts), is on top of you, not a wheel: your draft was 0 W on 23 of 30 such ticks over 4 rides, and the rest came
 * from a rider further up (research/2026-11-14/neg-gap.mjs). The Wheel gap's floor is now -1 m (-3.3 ft), true overlap.
 * v0.72.2 (2026-11-26 ZRacing stage 3, 1.3 mi at 33 mph: "wheel gap of 2.2 [ft] ... on the screen a ~10 ft gap ahead, a rider a
 * good distance to the left"): with good draft the pack factor scores a rider 1.5 m aside like one in line, so the nearest
 * pick took a rider passing 1.5 m to the left at +3 km/h (2.2 m center to center) over the wheel in line 3.8 m ahead. Now
 * a rider within LINE_M 0.8 m sideways (where the draft and the box reach) and LINE_GAP_M 5 m center to center (the full
 * draft; a 3.5 m wheel gap) comes first; further up the road the v0.60.1 rule stands (a near wheel a little aside beats
 * one in line 10 m up) (research/2026-11-26/moment.mjs).
 * Pure: fed the engine's entries each tick.
 */
import {gapBetween} from './engine/wheels.mjs';
import {UNIT_PER_M} from './engine/pack-cost.mjs';
import {GAP_EDGES, PLACE_SHARE, placeOf, sideFade, SIDE_FADE} from './engine/model/draft.mjs';

export const WHEEL_PICK = {minGapM: 0.5, inlineM: 0.44, asideFromM: 1.5, maxGapM: 25, goodQ: 0.5, keep: 0.8, switchM: 1, lineM: 0.8, lineGapM: 5,
                           model: true, tieQ: 0.04, keepQ: 0.08};
const SIDE_REACH_M = SIDE_FADE.at(-1)[0];   // no draft past this far aside (the model)
const REACH_M = 20;                          // a rider's draft reaches this far back (GAP_EDGES' end)
const CENTERS = GAP_EDGES.slice(0, -1).map((e, i) => (e + GAP_EDGES[i + 1]) / 2);
/* The model's in-line draft (share of air) at a center-to-center gap and a place, between bin centers (no steps). */
export function modelShare(ccM, place = 'all') {
    const row = PLACE_SHARE[place] || PLACE_SHARE.all;
    if (!(ccM >= 0) || ccM >= GAP_EDGES.at(-1)) return 0;
    if (ccM <= CENTERS[0]) return row[0];
    for (let i = 1; i < CENTERS.length; i++) {
        if (ccM <= CENTERS[i]) return row[i - 1] + (row[i] - row[i - 1]) * (ccM - CENTERS[i - 1]) / (CENTERS[i] - CENTERS[i - 1]);
    }
    return row.at(-1) * Math.max(0, (GAP_EDGES.at(-1) - ccM) / (GAP_EDGES.at(-1) - CENTERS.at(-1)));
}
// [m, value] points, linear between, 0 past the last
const SHARE_PTS = [[0, 0.49], [3.5, 0.49], [5, 0.45], [6, 0.39], [8, 0.30], [10, 0.22], [15, 0.17], [20, 0.08], [25, 0.02]];   // still a wheel at 25 m (GAP_MAX_M)
const LONE_PTS = [[0, 1], [0.3, 1], [0.45, 0.91], [0.8, 0.66], [1.25, 0.40], [2, 0]];
const PACK_PTS = [[0, 1], [1.5, 0.99], [2, 0]];

const lerp = (pts, x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        if (x <= x1) {
            const [x0, y0] = pts[i - 1];
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
        }
    }
    return 0;
};
// the draft a rider `gap` m ahead and `asideM` m to the side would give you, as a share of your air drag
export const wheelDraft = (gap, asideM, pack = false) => lerp(SHARE_PTS, gap) * lerp(pack ? PACK_PTS : LONE_PTS, asideM);

export class WheelPick {
    constructor(opts = {}) {
        this.o = {...WHEEL_PICK, ...opts};
        this.reset();
    }

    reset() {
        this.prevId = null;
        this.other = null;   // sticky: {id, wt} the pick that would replace yours, since
    }

    /*
     * entries: the riders (yours among them, gapDistance relative to the watched rider); me: your entry; q: your draft
     * as a share of the most you can get (draftQ), or null.
     * Returns {id, gap (m, center to center, aligned), gapSource, lane (roadPosition units, theirs − yours), speed (m/s)}
     * or null.
     */
    update(entries, me, {q = null} = {}) {
        const o = this.o;
        if (!me || !me.state || !Number.isFinite(me.gapDistance)) { this.prevId = null; return null; }
        if (o.model) return this._sticky(this._modelPick(entries, me), me);
        const pack = Number.isFinite(q) && q >= o.goodQ;
        let best = null;
        const cands = [];
        for (const r of entries || []) {
            if (!r || r === me || r.athleteId === me.athleteId || !r.state || !Number.isFinite(r.gapDistance)) continue;
            if (r.state.roadId !== me.state.roadId || !!r.state.reverse !== !!me.state.reverse) continue;
            const g = gapBetween(me, r);
            // ahead of you once the states are time-aligned (v0.60.3): Sauce's raw gapDistance put a rider whose state was
            // 1.4 s older 10 m behind you while they were 2.3 m in front (left out); one level with you was clamped to 0 (-5 ft)
            if (!(g.gap > 0)) continue;
            const gap = g.gap;
            if (gap > o.maxGapM || gap < o.minGapM) continue;   // level with you (v0.67.1): no wheel
            const lane = (r.state.roadPosition ?? 0) - (me.state.roadPosition ?? 0);
            const asideM = Math.abs(lane) / UNIT_PER_M;
            if (asideM > o.inlineM && gap < o.asideFromM) continue;   // beside you
            const score = wheelDraft(gap, asideM, pack);
            if (!(score > 0)) continue;
            const w = {id: r.athleteId, gap, gapSource: g.source, lane, speed: (r.state.speed || 0) / 3.6, score, inLine: asideM <= o.lineM && gap <= o.lineGapM};
            cands.push(w);
            if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && gap < best.gap)) best = w;
        }
        // within KEEP of the best draft: the nearest (the wheel you are on unless another is SWITCH_M nearer)
        let pick = null, prev = null;
        const keepers = cands.filter(w => w.score >= best.score * o.keep);
        const lined = keepers.filter(w => w.inLine);
        for (const w of lined.length ? lined : keepers) {
            if (w.id === this.prevId) prev = w;
            if (!pick || w.gap < pick.gap) pick = w;
        }
        if (prev && pick && pick.gap > prev.gap - o.switchM) pick = prev;
        return this._sticky(pick && {...pick, best: best.score}, me, cands);
    }

    /*
     * v0.80.0 (2026-12-06 ZRacing stage 4 Crit Cross, the user: "The wheel gap is really having trouble with picking the
     * wrong wheel. Now that we have the full simulator maybe it can do better"): each rider ahead scored by the draft the
     * model (engine/model, the TTT simulator's draftFor) says they give you: the in-line draft by gap at their place
     * (riders ahead of them in reach) × the measured side fade (none past 1.375 m; 2026-11-21). The old score called a
     * rider up to 1.5 m aside as good as one in line when your draft was good, and the nearest won: on 12-06 the Wheel
     * gap sat on a rider 0.7–1.3 m aside (the model: 0.1–0.2 of air) while the rider in line 1–3 m further gave the
     * 0.4–0.45 Zwift showed (research/2026-12-06/wheel-pick-check.mjs). Within tieQ of the best draft the nearest wins
     * (a rider slotting in between, v0.60.3); the wheel you are on stays while within keepQ, until another is SWITCH_M
     * nearer.
     */
    _modelPick(entries, me) {
        const o = this.o, cands = [];
        for (const r of entries || []) {
            if (!r || r === me || r.athleteId === me.athleteId || !r.state || !Number.isFinite(r.gapDistance)) continue;
            if (r.state.roadId !== me.state.roadId || !!r.state.reverse !== !!me.state.reverse) continue;
            const g = gapBetween(me, r);
            if (!(g.gap > 0)) continue;
            const gap = g.gap;
            if (gap > o.maxGapM || gap < o.minGapM) continue;   // level with you (v0.67.1): no wheel
            const lane = (r.state.roadPosition ?? 0) - (me.state.roadPosition ?? 0);
            const asideM = Math.abs(lane) / UNIT_PER_M;
            if (asideM > o.inlineM && gap < o.asideFromM) continue;   // beside you
            if (asideM >= SIDE_REACH_M) continue;
            cands.push({id: r.athleteId, gap, gapSource: g.source, lane, speed: (r.state.speed || 0) / 3.6, asideM});
        }
        let best = null;
        for (const c of cands) {
            let n = 0;   // riders ahead of this one, in its reach and lane: its place in a line
            for (const x of cands) {
                if (x !== c && x.gap > c.gap + 0.3 && x.gap - c.gap <= REACH_M && Math.abs(x.lane - c.lane) / UNIT_PER_M < SIDE_REACH_M) n++;
            }
            // past the draft's reach (20 m) a rider in line is still the wheel to bridge to, up to maxGapM: a tiny score
            c.score = (modelShare(c.gap, placeOf(n + 1)) + 1e-4 * (1 - c.gap / (o.maxGapM + 1))) * sideFade(c.asideM);
            if (!best || c.score > best.score) best = c;
        }
        if (!best || !(best.score > 0)) return null;
        let pick = null;
        for (const c of cands) if (c.score >= best.score - o.tieQ && (!pick || c.gap < pick.gap)) pick = c;
        const prev = cands.find(c => c.id === this.prevId);
        if (prev && prev.score >= best.score - o.keepQ && pick.gap > prev.gap - o.switchM) pick = prev;
        return {...pick, best: best.score, cands};
    }

    /* the levels' stickiness on top of a pick; the pick without its working fields */
    _sticky(pick, me, cands = pick?.cands) {
        const o = this.o;
        const best = pick ? {score: pick.best} : null;
        // sticky (opts stickyS, stickyShare; the position level, v0.75.0: the dot jumped with every wheel change in a
        // 75-rider bunch, "like a pinball machine"): your wheel stays while it still gives stickyShare of the best draft,
        // until another has been the pick for stickyS
        if (o.stickyS && this.prevId != null && pick && pick.id !== this.prevId) {
            const mine = cands.find(w => w.id === this.prevId);
            const wt = me.state.worldTime;
            if (!this.other || this.other.id !== pick.id) this.other = {id: pick.id, wt};
            if (mine && mine.score >= best.score * o.stickyShare && Number.isFinite(wt) && wt - this.other.wt < o.stickyS * 1000) pick = mine;
        } else this.other = null;
        this.prevId = pick ? pick.id : null;
        if (!pick) return null;
        const {score, inLine, best: _b, cands: _c, asideM: _a, ...out} = pick;
        return out;
    }
}
