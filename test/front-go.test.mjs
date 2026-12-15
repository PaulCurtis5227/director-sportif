/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {FrontGo} from '../pages/src/front-go.mjs';

const front = w => [{power: w, kg: 78}, {power: w, kg: 78}, {power: w, kg: 78}];
const run = (f, from, to, w, step = 1000, startM = 2000, mps = 11) => {
    let out = null;
    for (let t = from; t < to; t += step) out = f.update({wt: t, remainingM: startM - (t / 1000) * mps, front: front(w(t)), groupSize: 12, myKg: 78});
    return out;
};

test('the front ramps 3.3 -> 4.7 W/kg and stays: going after 3 s, the watts to ride with them (2026-12-13)', () => {
    const f = new FrontGo();
    assert.equal(run(f, 0, 60000, () => 257).going, false, 'cruising at 3.3 W/kg');
    let r = run(f, 60000, 63000, () => 367);
    assert.equal(r.going, false, 'not yet: the 5 s mean and 3 s held');
    r = run(f, 63000, 70000, () => 367);
    assert.equal(r.going, true);
    assert.equal(r.powerW, 370, '4.7 W/kg × 78 kg');
    r = run(f, 70000, 75000, () => 260);
    assert.equal(r.going, true, 'once going it stays: they don\'t spin down');
});

test('a short surge, a front you lead, a small group, far out: no call', () => {
    const f = new FrontGo();
    run(f, 0, 60000, () => 257);
    assert.equal(run(f, 60000, 62000, () => 500).going, false, 'two seconds');
    run(f, 62000, 80000, () => 257);
    const g = new FrontGo();
    run(g, 0, 60000, () => 257);
    const r = g.update({wt: 60000, remainingM: 1200, front: front(400), youInFront: true, groupSize: 12, myKg: 78});
    assert.equal(r.going, false, 'you are the front');
    const h = new FrontGo();
    let x = null;
    for (let t = 0; t < 70000; t += 1000) x = h.update({wt: t, remainingM: 1200, front: front(t < 60000 ? 257 : 400), groupSize: 3, myKg: 78});
    assert.equal(x.going, false, 'group of 3');
    const k = new FrontGo();
    for (let t = 0; t < 70000; t += 1000) x = k.update({wt: t, remainingM: 2900, front: front(t < 60000 ? 257 : 400), groupSize: 12, myKg: 78});
    assert.equal(x.going, false, '2.9 km out');
});

test('the distance alone: the front 10 m+ away and 5 m more than 10 s ago, at the same power', () => {
    const f = new FrontGo();
    let r = null;
    for (let t = 0; t < 80000; t += 1000) {
        const frontM = t < 60000 ? 6 : 6 + (t - 60000) / 1000 * 0.6;   // leaving you at 0.6 m/s
        r = f.update({wt: t, remainingM: 1300, front: front(257), frontM, frontId: 'a', groupSize: 12, myKg: 78});
        if (r.going) break;
    }
    assert.equal(r.going, true);
    assert.equal(r.why, 'distance');
    assert.equal(r.powerW, 260, 'their watts now');
    const g = new FrontGo();
    for (let t = 0; t < 80000; t += 1000) r = g.update({wt: t, remainingM: 1300, front: front(257), frontM: 14, groupSize: 12, myKg: 78});
    assert.equal(r.going, false, 'far but steady: not leaving');
});

test('a new rider at the front is not the front leaving; a distance call ends when the gap closes', () => {
    const f = new FrontGo();
    let r = null;
    for (let t = 0; t < 30000; t += 1000) r = f.update({wt: t, remainingM: 1300, front: front(257), frontM: t < 20000 ? 6 : 14, frontId: t < 20000 ? 'a' : 'b', groupSize: 12, myKg: 78});
    assert.equal(r.going, false, 'b moved up to 14 m: a new front, not a gain');
    const g = new FrontGo();
    for (let t = 0; t < 40000; t += 1000) r = g.update({wt: t, remainingM: 1300, front: front(257), frontM: 4 + t / 1000 * 0.6, frontId: 'a', groupSize: 12, myKg: 78});
    assert.equal(r.going, true);
    r = g.update({wt: 41000, remainingM: 1290, front: front(257), frontM: 8, frontId: 'a', groupSize: 12, myKg: 78});
    assert.equal(r.going, false, 'closed back under 10 m');
});

test('a harder tempo is not the wind-up: riding with them must take 1.25 × your FTP', () => {
    const f = new FrontGo();
    let r = null;
    for (let t = 0; t < 80000; t += 1000) r = f.update({wt: t, remainingM: 1400, front: front(t < 60000 ? 200 : 280), groupSize: 12, myKg: 78, ftpW: 240});
    assert.equal(r.going, false, '280 W < 300 W (1.25 × 240)');
    const g = new FrontGo();
    for (let t = 0; t < 80000; t += 1000) r = g.update({wt: t, remainingM: 900, front: front(t < 60000 ? 257 : 367), groupSize: 12, myKg: 78, ftpW: 240});
    assert.equal(r.going, true, '370 W: the wind-up');
});
