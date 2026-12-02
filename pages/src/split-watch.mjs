/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Split: the bunch leaving you (docs/PLAN.md §34; the user, 2026-11-29 ZRacing stage 3: "Followed it off the back and
 * got dropped ... I heard the gap call, looked at the pack and it looked fine. then the whole back fell off";
 * "pack splits don't happen in 3 seconds"). Two detectors, from research/2026-11-29/split-both.mjs (races, every rider
 * of the event as the subject, 43.5 rider-hours): together 3.1 an hour, the split real 55% and closed by riders who
 * answered 13%, nothing 26%; 62% of race drops caught, warning P50 10 s (P25 5, P75 18).
 *   your bunch: the riders of your event (subgroup) ahead of you on your road chained CHAIN_M apart from you, 3+
 *   slow   (the climb drift, 11-29 5:00–5:45): held SLOW.holdS, the bunch's median lead +SLOW.trendMps over SLOW.winS,
 *          you SLOW.defWkg+ under their median W/kg over those seconds, their middle SLOW.midS+ ahead at your speed
 *   surge  (the mid-bunch split, 54 of 69 race drops): in the bunch of SURGE.winS ago, the biggest hole with half of it
 *          (3+) beyond: SURGE.holeM+, grown SURGE.growM+ over SURGE.winS, the riders beyond SURGE.dvKmh+ faster than
 *          you and SURGE.dwWkg+ more over those seconds; held SURGE.holdS
 * Each re-armed after clearS without it. Once on, the split stays on for the riders it was about while they still draw
 * away or their back (backM) is more than CLEAR.withinS ahead at your speed; it ends when you're back within CLEAR.withinS and their lead
 * no longer grows, when they're out of reach (CLEAR.goneS+ ahead: dropped, nothing left to say), or out of sight.
 *   new SplitWatch().update({wt, me: {v (m/s), wkg}, riders: [{id, d (m ahead of you), v, wkg}]})
 *     -> {kind: 'slow' | 'surge', n, startWt, aheadM (their median lead), aheadS, backM (the back of the main part: a
 *        quarter of them nearer), rateMps} or null
 * rateMps: how fast they leave now (their median lead over the last CLEAR.rateS), for the level's tail.
 */

export const SPLIT = {chainM: 20, minAhead: 3, maxM: 400, histS: 32};
export const SLOW = {winS: 30, trendMps: 0.4, defWkg: 0.5, midS: 1, holdS: 5, clearS: 30};
export const SURGE = {winS: 10, holeM: 10, growM: 3, share: 0.5, dvKmh: 1.5, dwWkg: 0.3, holdS: 2, clearS: 20};
export const CLEAR = {withinS: 2, rateS: 10, growMps: 0.1, goneS: 10, seenMin: 2};

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/* the bunch ahead of you: ids chained chainM apart from you (3+), or null. rs: Map(id -> {d, v, wkg}) */
export function bunchAhead(rs, o = SPLIT) {
    const ahead = [...rs].filter(([, r]) => r.d > 0).sort((a, b) => a[1].d - b[1].d);
    const b = [];
    let last = 0;
    for (const [k, r] of ahead) {
        if (r.d - last > o.chainM) break;
        b.push(k);
        last = r.d;
    }
    return b.length >= o.minAhead ? b : null;
}

export class SplitWatch {
    constructor() {
        this.reset();
    }

    reset() {
        this.hist = [];   // [{wt, v, wkg, rs: Map(id -> {d, v, wkg})}], ~histS s
        this.det = {slow: {run: 0, armed: true, clearFrom: null, runFrom: null}, surge: {run: 0, armed: true, clearFrom: null, runFrom: null}};
        this.on = null;   // {kind, about: [ids], startWt}
        this.last = null;
    }

    /* the row closest to secs before the last one (within a second either way), or null */
    back(secs) {
        const h = this.hist, wt = h.at(-1).wt - secs * 1000;
        let best = null;
        for (const x of h) if (Math.abs(x.wt - wt) <= 1000 && (!best || Math.abs(x.wt - wt) < Math.abs(best.wt - wt))) best = x;
        return best;
    }

    /* the riders' median W/kg minus yours, averaged over the rows of the last secs, or null */
    deficit(ids, secs) {
        const now = this.hist.at(-1).wt;
        let t = 0, c = 0;
        for (const y of this.hist) {
            if (y.wt <= now - secs * 1000) continue;
            const b = ids.filter(k => y.rs.has(k)).map(k => y.rs.get(k).wkg);
            if (b.length) { t += q(b, 0.5) - y.wkg; c++; }
        }
        return c ? t / c : null;
    }

    slowAt(x, bunch) {
        const p = this.back(SLOW.winS);
        if (!p || !bunch) return null;
        const both = bunch.filter(k => p.rs.has(k));
        if (both.length < SPLIT.minAhead) return null;
        const now = both.map(k => x.rs.get(k).d), then = both.map(k => p.rs.get(k).d);
        const dt = (x.wt - p.wt) / 1000;
        const trend = (q(now, 0.5) - q(then, 0.5)) / dt;
        if (trend < SLOW.trendMps || q(now, 0.5) / Math.max(x.v, 1) < SLOW.midS) return null;
        const def = this.deficit(both, SLOW.winS);
        return def != null && def >= SLOW.defWkg ? both : null;
    }

    surgeAt(x) {
        const p = this.back(SURGE.winS);
        const pb = p ? bunchAhead(p.rs) : null;
        if (!pb) return null;
        const ids = pb.filter(k => x.rs.has(k));
        if (ids.length < SPLIT.minAhead) return null;
        const now = ids.map(k => [k, x.rs.get(k).d]).sort((a, b) => a[1] - b[1]);
        const need = Math.max(3, Math.ceil(SURGE.share * ids.length));
        let best = null;
        for (let i = 0; i < now.length && now.length - i >= need; i++) {
            const h = now[i][1] - (i ? now[i - 1][1] : 0);
            if (best && h <= best.h) continue;
            const then = p.rs.get(now[i][0]).d - (i ? p.rs.get(now[i - 1][0]).d : 0);
            best = {h, grow: h - then, beyond: now.slice(i).map(([k]) => k)};
        }
        if (!best || best.h < SURGE.holeM || best.grow < SURGE.growM) return null;
        const dv = (q(best.beyond.map(k => x.rs.get(k).v), 0.5) - x.v) * 3.6;
        if (dv < SURGE.dvKmh) return null;
        const dw = this.deficit(best.beyond, SURGE.winS);
        return dw != null && dw >= SURGE.dwWkg ? best.beyond : null;
    }

    /* a detector's firing: held holdS, re-armed clearS without it */
    fire(kind, about, wt, cfg) {
        const d = this.det[kind];
        if (about) {
            d.runFrom ??= wt;
            d.clearFrom = null;
        } else {
            d.runFrom = null;
            d.clearFrom ??= wt;
            if (wt - d.clearFrom >= cfg.clearS * 1000) d.armed = true;
        }
        // held: holdS seconds of it in a row (the first sight counts as one, as the research's ticks)
        if (about && d.armed && wt - d.runFrom >= (cfg.holdS - 1) * 1000) {
            d.armed = false;
            return true;
        }
        return false;
    }

    update({wt, me, riders = []}) {
        if (!Number.isFinite(wt) || !me || !Number.isFinite(me.v)) return this.last;
        if (this.hist.length && wt <= this.hist.at(-1).wt) return this.last;
        const rs = new Map();
        for (const r of riders) {
            if (r && r.id != null && Number.isFinite(r.d) && Math.abs(r.d) < SPLIT.maxM) rs.set(r.id, {d: r.d, v: r.v || 0, wkg: r.wkg || 0});
        }
        const x = {wt, v: me.v, wkg: me.wkg || 0, rs};
        this.hist.push(x);
        while (this.hist.length > 2 && wt - this.hist[0].wt > SPLIT.histS * 1000) this.hist.shift();
        const bunch = bunchAhead(rs);
        const slow = this.slowAt(x, bunch), surge = this.surgeAt(x);
        const slowFired = this.fire('slow', slow, wt, SLOW), surgeFired = this.fire('surge', surge, wt, SURGE);
        if (!this.on && (slowFired || surgeFired)) {
            this.on = {kind: surgeFired ? 'surge' : 'slow', about: surgeFired ? surge : slow, startWt: wt};
        }
        this.last = this.on ? this.state(x) : null;
        return this.last;
    }

    /* the split now (on), or null once it ends */
    state(x) {
        const on = this.on;
        const seen = on.about.filter(k => x.rs.has(k));
        if (seen.length < CLEAR.seenMin) { this.on = null; return null; }
        const aheadM = q(seen.map(k => x.rs.get(k).d), 0.5);
        const backM = q(seen.map(k => x.rs.get(k).d), 0.25);   // the back of the main part (3/4 of them beyond it)
        const aheadS = aheadM / Math.max(x.v, 1);
        const p = this.back(CLEAR.rateS);
        const both = p ? seen.filter(k => p.rs.has(k)) : [];
        const rateMps = both.length >= CLEAR.seenMin ?
            (q(both.map(k => x.rs.get(k).d), 0.5) - q(both.map(k => p.rs.get(k).d), 0.5)) / ((x.wt - p.wt) / 1000) : 0;
        if (aheadS >= CLEAR.goneS || (backM / Math.max(x.v, 1) <= CLEAR.withinS && rateMps < CLEAR.growMps)) {   // back with the back of them
            this.on = null;
            return null;
        }
        return {kind: on.kind, n: seen.length, startWt: on.startWt, aheadM, aheadS, backM, rateMps};
    }
}

/* The riders for SplitWatch from Sauce's nearby list: your event's (subgroup's) riders on your road, by id. lead: wheels.mjs leads(entries). */
export function splitRiders(entries, me, lead) {
    const s = me && me.state, mine = lead.get(me), out = [];
    if (!s || !Number.isFinite(mine)) return out;
    for (const o of entries || []) {
        const t = o && o.state;
        if (o === me || !t || t.roadId !== s.roadId || !!t.reverse !== !!s.reverse) continue;
        if (s.eventSubgroupId && t.eventSubgroupId !== s.eventSubgroupId) continue;
        const d = lead.get(o);
        if (!Number.isFinite(d)) continue;
        out.push({id: o.athleteId, d: d - mine, v: (t.speed || 0) / 3.6, wkg: (t.power || 0) / (o.athlete?.weight || o.weight || 75)});
    }
    return out;
}

/*
 * Gap: you and your wheel only (PLAN §34: "gap (as in my gap to my wheel)"): your wheel gap (wheel to wheel) past the
 * seat, GAP.fromM+, and grown GAP.growM+ over GAP.lookS behind the same wheel. Growing toward the seat from too close
 * never counts (11-29 5:33–5:41: eased off the box, 1.0 -> 4.4 m): the gap GAP.lookS ago must already be GAP.seatM+.
 * On GAP.holdS after the last sight, off at once back under GAP.seatM or with another wheel.
 *   new WheelGapWatch().update({wt, wheelId, gapM (wheel gap, m)}) -> {gapM, growM} or null
 */
export const GAP = {fromM: 5, growM: 1.5, lookS: 4, seatM: 3.5, holdS: 6};

export class WheelGapWatch {
    constructor() {
        this.reset();
    }

    reset() {
        this.hist = [];
        this.lastWt = null;
        this.last = null;
    }

    update({wt, wheelId = null, gapM = null}) {
        if (!Number.isFinite(wt)) return this.last;
        if (wheelId == null || !Number.isFinite(gapM)) { this.reset(); return null; }
        if (this.hist.length && this.hist.at(-1).id !== wheelId) this.reset();
        if (this.hist.length && wt <= this.hist.at(-1).wt) return this.last;
        this.hist.push({wt, id: wheelId, gapM});
        while (this.hist.length > 2 && wt - this.hist[1].wt >= GAP.lookS * 1000) this.hist.shift();
        const old = this.hist[0];
        const span = (wt - old.wt) / 1000;
        if (span >= GAP.lookS - 1 && gapM >= GAP.fromM && old.gapM >= GAP.seatM && gapM - old.gapM >= GAP.growM) {
            this.lastWt = wt;
            this.last = {gapM, growM: gapM - old.gapM};
        } else if (this.lastWt == null || wt - this.lastWt > GAP.holdS * 1000 || gapM < GAP.seatM) {
            this.lastWt = null;
            this.last = null;
        } else if (this.last) {
            this.last = {...this.last, gapM};
        }
        return this.last;
    }
}
