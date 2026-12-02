/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * PLAN §34 (v0.75.0): split (the bunch leaving you: slow / surge) and gap (you and your wheel), the Power level's
 * target while split, the level's split drawing and the dot's color.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SplitWatch, WheelGapWatch, bunchAhead, SLOW, SURGE} from '../pages/src/split-watch.mjs';
import {splitPower} from '../pages/src/levels.mjs';
import {toneOf} from '../pages/src/ds-data.mjs';
import {levelView, TAIL_FULL_MPS} from '../pages/src/level-tiles.mjs';

const V = 7.5;   // 27 km/h, a climb
// a bunch of n riders ahead from firstM, gapM apart, each lead + grow(t)
const bunch = (n, firstM, gapM, t, grow, wkg = 4) => Array.from({length: n}, (_, i) =>
    ({id: `r${i}`, d: firstM + i * gapM + grow(t, i), v: V, wkg}));
function run(w, fromS, toS, riders, me = () => ({v: V, wkg: 3.2})) {
    const out = [];
    for (let t = fromS; t <= toS; t++) out.push([t, w.update({wt: t * 1000, me: me(t), riders: riders(t)})]);
    return out;
}

test('bunch ahead: chained 20 m apart from you, 3+ riders', () => {
    const rs = new Map([['a', {d: 5}], ['b', {d: 12}], ['c', {d: 30}], ['d', {d: 60}], ['e', {d: -3}]]);
    assert.deepEqual(bunchAhead(rs), ['a', 'b', 'c']);
    assert.equal(bunchAhead(new Map([['a', {d: 5}], ['b', {d: 40}]])), null);
});

test('slow: the bunch drawing away on a climb while you ride under them (11-29 5:00–5:45) fires once, then stays', () => {
    const w = new SplitWatch();
    // 20 s steady, then the bunch's lead grows 0.6 m/s; you 0.8 W/kg under them
    const grow = t => Math.max(0, t - 20) * 0.6;
    const res = run(w, 0, 90, t => bunch(12, 3, 3, t, grow));
    const first = res.find(([, o]) => o);
    assert.ok(first, 'fires');
    assert.equal(first[1].kind, 'slow');
    assert.ok(first[0] >= 20 + SLOW.holdS && first[0] <= 55, `at ${first[0]} s`);
    assert.ok(res.filter(([t]) => t > first[0]).every(([, o]) => o && o.startWt === first[1].startWt), 'one split, on while they leave');
    assert.ok(first[1].rateMps > 0.4 && first[1].rateMps < 0.8, `rate ${first[1].rateMps}`);
});

test('slow: the same drift with you on their power is no split (you are the one easing)', () => {
    const w = new SplitWatch();
    const grow = t => Math.max(0, t - 20) * 0.6;
    const res = run(w, 0, 90, t => bunch(12, 3, 3, t, grow), () => ({v: V, wkg: 3.9}));
    assert.ok(res.every(([, o]) => !o));
});

test('surge: a hole opening mid-bunch, the riders beyond faster and pushing more, fires within seconds', () => {
    const w = new SplitWatch();
    // 4 riders with you in front of the hole, 6 beyond it riding away 1 m/s faster from 15 s
    const riders = t => {
        const open = Math.max(0, t - 15);
        return [...bunch(4, 2, 2, t, () => 0, 3.3),
                ...Array.from({length: 6}, (_, i) => ({id: `f${i}`, d: 10 + i * 2 + open * 1.0, v: V + (t >= 15 ? 1.0 : 0), wkg: t >= 15 ? 4.5 : 3.3}))];
    };
    const res = run(w, 0, 40, riders, () => ({v: V, wkg: 3.3}));
    const first = res.find(([, o]) => o);
    assert.ok(first, 'fires');
    assert.equal(first[1].kind, 'surge');
    assert.ok(first[0] - 15 <= SURGE.winS + SURGE.holdS + 1, `at ${first[0]} s`);
    assert.ok(first[1].backM >= 10, 'the seat is the back of the riders beyond the hole');
});

test('split ends: back within 2 s of them and their lead no longer growing; or out of reach', () => {
    const w = new SplitWatch();
    const lead = t => (t <= 20 ? 0 : t <= 60 ? (t - 20) * 0.6 : Math.max(0, 24 - (t - 60) * 1.2));
    const res = run(w, 0, 100, t => bunch(12, 3, 3, t, lead));
    const on = res.filter(([, o]) => o).map(([t]) => t);
    assert.ok(on.length > 10);
    assert.ok(on.at(-1) < 100, 'closed: it ends');
    const far = new SplitWatch();
    const gone = run(far, 0, 260, t => bunch(12, 3, 3, t, () => Math.max(0, t - 20) * 0.8));
    assert.equal(gone.at(-1)[1], null, '20 s+ up the road: dropped, nothing left to say');
});

test('gap: your wheel gap past the seat and growing; easing back from too close never counts (11-29 5:33–5:41)', () => {
    const g = new WheelGapWatch();
    const at = (t, gapM, id = 'w') => g.update({wt: t * 1000, wheelId: id, gapM});
    for (let t = 0; t <= 8; t++) assert.equal(at(t, 1.0 + t * 0.425), null, 'from the box to 4.4 m: no gap');
    const g2 = new WheelGapWatch();
    let hit = null;
    for (let t = 0; t <= 10; t++) { const o = g2.update({wt: t * 1000, wheelId: 'w', gapM: 3.5 + t * 0.6}); if (o && hit == null) hit = t; }
    assert.ok(hit != null && hit <= 4, `3.5 m growing 0.6 m/s: gap at ${hit} s`);
    assert.equal(g2.update({wt: 11000, wheelId: 'x', gapM: 9}), null, 'another wheel: starts over');
});

test('the Power level while split: the bunch is the target, never under your power, no coast', () => {
    const coast = {targetW: 0, diffW: -250, word: 'coast', danger: false};
    const p = splitPower(coast, {rateMps: 0.6, v: V, massKg: 85, power: 250});
    assert.equal(p.word, null);
    assert.ok(p.diffW >= 120 && p.diffW <= 130, `m·v·rate / 3 s: ${p.diffW}`);
    assert.equal(splitPower(null, {rateMps: 0, v: V, massKg: 85, power: 250}).diffW, 0, 'no wheel, not leaving: hold');
    assert.equal(splitPower({targetW: 900, diffW: 650, word: 'jump'}, {rateMps: 0.2, v: V, massKg: 85, power: 250}).word, 'jump');
});

test('the dot: color from the Power level, the split snaps it up to the back of the bunch with a tail as long as they leave fast', () => {
    assert.equal(toneOf(null), 'hold');
    assert.equal(toneOf({diffW: 0}), 'hold');
    assert.equal(toneOf({diffW: 40}), 'more');
    assert.equal(toneOf({diffW: 400, word: 'jump'}), 'jump');
    assert.equal(toneOf({diffW: -60}), 'ease');
    assert.equal(toneOf({diffW: -250, word: 'coast'}), 'ease');
    const v = levelView({ring: 'outside', alongM: -20, sideM: 0, split: {rateMps: TAIL_FULL_MPS / 2}, tone: 'more'});
    assert.equal(v.arrow, 'up', 'the bunch\'s back is far ahead: the dot at the top edge, move up');
    assert.equal(v.split, true);
    assert.equal(v.tone, 'more');
    const full = levelView({ring: 'outside', alongM: -20, sideM: 0, split: {rateMps: 5}});
    assert.ok(v.tail > 0 && Math.abs(v.tail - full.tail / 2) < 1e-9, 'half the rate: half the tail; capped');
    assert.equal(levelView({ring: 'inner', alongM: 0, sideM: 0}).tail, 0, 'no split: no tail');
});
