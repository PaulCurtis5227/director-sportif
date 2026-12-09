/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {WheelPick} from '../pages/src/wheel-pick.mjs';
import {groupLayout} from '../pages/src/engine/gap-curve.mjs';
import {UNIT_PER_M} from '../pages/src/engine/pack-cost.mjs';
import {MeterEngine, DESCENT_NOTE} from '../pages/src/meter-engine.mjs';

const T = 1_000_000;
// a rider `ahead` m in front of you, `aside` m to the side, at 36 km/h
const rider = (id, ahead, aside = 0, kmh = 36) => ({athleteId: id, gapDistance: -ahead,
    state: {roadId: 5, reverse: false, worldTime: T, speed: kmh, roadPosition: 9_000_000 + aside * UNIT_PER_M}});
const me = rider(1, 0);
me.self = true;

test('v0.60.1 (2026-11-07): a wheel a little to the side is still your wheel, not the next one in line 10 m up', () => {
    const w = new WheelPick();
    const pick = w.update([me, rider(2, 3, 0.8), rider(3, 12, 0)], me);
    assert.equal(pick.id, 2);
    assert.ok(Math.abs(pick.gap - 3) < 0.01);
    // v0.80.0: the measured side fade (2026-11-21): 1.2 m aside keeps ~8% of their draft, less than the wheel 12 m up gives
    assert.equal(new WheelPick().update([me, rider(2, 3, 1.2), rider(3, 12, 0)], me).id, 3, '1.2 m aside: out of their draft');
    assert.equal(new WheelPick().update([me, rider(2, 3, 2.1), rider(3, 12, 0)], me).id, 3, 'over 2 m aside: no draft from them');
});

test('the user, 2026-11-07: "if I am getting good draft from a wheel, I should see gap to that wheel"', () => {
    // v0.80.0: the wheel giving the draft by the model; past 1.375 m aside a rider gives none (measured 2026-11-21)
    const riders = [me, rider(2, 3, 0.6), rider(3, 7, 0)];
    assert.equal(new WheelPick().update(riders, me, {q: 0.8}).id, 2, 'the near wheel 0.6 m over gives it');
    const far = [me, rider(2, 3, 1.4), rider(3, 7, 0)];
    assert.equal(new WheelPick().update(far, me, {q: 0.8}).id, 3, '1.4 m over gives none: the wheel in line 7 m up');
    assert.equal(new WheelPick({model: false}).update(far, me, {q: 0.8}).id, 2, 'the old pick (v0.60.1) took the near one');
});

test('a rider alongside (wheels overlapping) is not a wheel unless right in line', () => {
    assert.equal(new WheelPick().update([me, rider(2, 0.8, 0.7), rider(3, 9)], me).id, 3);
    assert.equal(new WheelPick().update([me, rider(2, 0.8, 0.2), rider(3, 9)], me).id, 2, 'in line: your wheel');
});

test('v0.67.1 (2026-11-14, "wheel gap went to -4.x"): a rider level with you is no wheel; the one ahead of them is', () => {
    assert.equal(new WheelPick().update([me, rider(2, 0.1, 0.1), rider(3, 3)], me).id, 3);
    assert.equal(new WheelPick().update([me, rider(2, 0.4, 0)], me), null, 'nobody else ahead: no wheel');
    assert.equal(new WheelPick().update([me, rider(2, 0.6, 0)], me).id, 2, 'from 0.5 m: overlapping wheels, your wheel');
});

test('the wheel you are on is kept against one barely better, not against one clearly better', () => {
    const w = new WheelPick();
    assert.equal(w.update([me, rider(2, 3, 0.3), rider(3, 4, -0.6)], me).id, 2);
    assert.equal(w.update([me, rider(2, 3.6, 0.5), rider(3, 3.0, -0.6)], me).id, 2, 'kept');
    assert.equal(w.update([me, rider(2, 6.5, 0.5), rider(3, 3.0, -0.3)], me).id, 3, 'the other gives clearly more draft');
    assert.equal(w.update([me, rider(2, 9, 0)], me).id, 2);
    assert.equal(w.update([me], me), null);
});

test('v0.60.3 (2026-11-08): a rider who slots in between you and your wheel becomes your wheel', () => {
    const w = new WheelPick();
    assert.equal(w.update([me, rider(2, 4.3, 0)], me, {q: 0.6}).id, 2);
    const pick = w.update([me, rider(2, 4.3, 0), rider(3, 1.7, 0.5)], me, {q: 0.6});
    assert.equal(pick.id, 3, 'right up on the new wheel: not 10 ft to the one behind it');
    assert.ok(Math.abs(pick.gap - 1.7) < 0.01);
    assert.equal(new WheelPick().update([me, rider(2, 4.3, 0), rider(3, 1.7, 0.5)], me).id, 3, 'a fresh pick too');
});

test('v0.60.3: ahead by the time-aligned gap: a rider whose state is 1.4 s older is in front of you, not 10 m behind', () => {
    const old = rider(2, -10.5, 0.2);   // Sauce: 10.5 m behind, but at 36 km/h they rode 14 m since that state
    old.state.worldTime = T - 1400;
    const pick = new WheelPick().update([me, old, rider(3, 16, 0)], me, {q: 0});
    assert.equal(pick.id, 2);
    assert.ok(Math.abs(pick.gap - 3.5) < 0.1, String(pick.gap));
    const level = rider(4, 1, 0);   // 1 m ahead by Sauce, 3 m behind once aligned: no wheel at all
    level.state.worldTime = T + 400;
    assert.equal(new WheelPick().update([me, level], me), null);
});

test('v0.60.3: two riders side by side ahead: your wheel stays until the other is 1 m nearer', () => {
    const w = new WheelPick();
    assert.equal(w.update([me, rider(2, 3.0, 0.2), rider(3, 3.2, -0.3)], me, {q: 0.6}).id, 2);
    assert.equal(w.update([me, rider(2, 3.1, 0.2), rider(3, 2.9, -0.3)], me, {q: 0.6}).id, 2, 'kept: 0.2 m nearer');
    assert.equal(w.update([me, rider(2, 4.0, 0.2), rider(3, 2.9, -0.3)], me, {q: 0.6}).id, 3, 'switched: 1.1 m nearer');
});

test('v0.60.1: your group does not split under 8 m (a slow climb: 1 s is 4.4 m at 16 km/h)', () => {
    const slow = [rider(1, 0, 0, 16), rider(2, 6.2, 0, 16), rider(3, 12, 0, 16)];
    assert.equal(groupLayout(slow).get(1).size, 3);
    const apart = [rider(1, 0, 0, 16), rider(2, 9, 0, 16)];
    assert.equal(groupLayout(apart).get(1).size, 1, 'past 8 m: apart');
    const fast = [rider(1, 0, 0, 45), rider(2, 11, 0, 45)];
    assert.equal(groupLayout(fast).get(1).size, 2, 'at 45 km/h 1 s is 12.5 m');
});

test('v0.60.1: Position is quiet on a fast descent (it read 65–104 W "close up" at 50+ km/h in the draft)', () => {
    const e = new MeterEngine();
    const spot = {positionW: 80, smoothed: true, best: {lo: 3, hi: 5}, boxed: false, gapW: 60};
    const p = e.readPosition({speed: 52, grade: -0.06, worldTime: T}, spot, {size: 5, ahead: 2, gapAhead: 7.5}, false, 150);
    assert.equal(p.state, 'coasting');
    assert.equal(p.w, null);
    assert.equal(p.note, DESCENT_NOTE);
    const flat = e.readPosition({speed: 52, grade: 0, worldTime: T + 1000}, spot, {size: 5, ahead: 2, gapAhead: 7.5}, false, 150);
    assert.notEqual(flat.state, 'coasting', 'fast on the flat: Position reads');
});

test('v0.72.2 (2026-11-26, 1.3 mi at 33 mph): a rider passing 1.5 m aside is not your wheel while one sits in line 3.8 m ahead', () => {
    const riders = [me, rider(2, 2.2, 1.5, 39), rider(3, 3.8, 0.05)];
    assert.equal(new WheelPick().update(riders, me, {q: 0.8}).id, 3, 'good draft');
    assert.equal(new WheelPick().update(riders, me).id, 3, 'draft unknown');
    assert.equal(new WheelPick().update([me, rider(2, 2.2, 1.5, 39), rider(3, 7, 0)], me, {q: 0.8}).id, 3, 'v0.80.0: 1.5 m aside gives no draft, the one in line 7 m up does');
});

test('v0.80.0 (2026-12-06 Crit Cross, "picking the wrong wheel"): in a pack, the rider in line beats a nearer one 0.8 m aside', () => {
    // the bunch: your line (3 at 5 m, more ahead of them) and a rider in the next lane 2.5 m ahead
    const pack = [me, rider(2, 2.5, 0.77), rider(3, 5, 0.05), rider(4, 8, 0), rider(5, 11, 0.1), rider(6, 6, 0.9)];
    const pick = new WheelPick().update(pack, me, {q: 0.85});
    assert.equal(pick.id, 3);
    assert.ok(Math.abs(pick.gap - 5) < 0.01);
    assert.equal(new WheelPick({model: false}).update(pack, me, {q: 0.85}).id, 2, 'the old pick: the nearer one aside');
});
