/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {BikeKindWatch, kindOf, DECIDE_S, BEFORE_MIN_S, SKIP_S} from '../pages/src/bike-kind.mjs';

// a rider whose balance sits at `off` W on the bike they're really on; the engine prices air at `setCda`
const RHO_V3 = 0.5 * 1.2 * (11 ** 3);   // air W per unit CdA at 11 m/s
function second(k, wt, {trueCda, setCda, off = -5, draftW = 0, power = 220, noise = 0}) {
    const airSet = RHO_V3 * setCda;
    // the true bike's air in your power, the set one's in the need: the difference shows up as leftover
    const left = off + RHO_V3 * (trueCda - setCda) + noise;
    return k.update({wt, left, airW: airSet, cda: setCda, draftW, power});
}

test('kinds: tt and espada are TT, the rest road', () => {
    assert.equal(kindOf('tt'), 'tt');
    assert.equal(kindOf('espada'), 'tt');
    assert.equal(kindOf('halo'), 'road');
    assert.equal(kindOf('gravel'), 'road');
});

test('a TT bike set, a swap to a road bike: picks road at 60 s no-draft, final at 300 s (12-10 Hanzo -> P74)', () => {
    const k = new BikeKindWatch();
    let wt = 0;
    for (let i = 0; i < 300; i++) second(k, wt += 1000, {trueCda: 0.264, setCda: 0.264, off: -4, noise: Math.sin(i) * 10});
    assert.equal(k.swapped({wt, candidates: {tt: 0.264, halo: 0.283}}), true);
    // the setting still says tt: the engine prices air at 0.264 while the rider is on 0.283
    let r = null;
    // seconds 1..SKIP_S−1 after the swap are skipped, so the 60th counted second is update SKIP_S − 1 + 60
    for (let i = 0; i < SKIP_S - 1 + DECIDE_S[0] - 1; i++) r = second(k, wt += 1000, {trueCda: 0.283, setCda: 0.264, off: -4, noise: Math.sin(i) * 10});
    assert.equal(r, null, 'not before 60 no-draft seconds');
    r = second(k, wt += 1000, {trueCda: 0.283, setCda: 0.264, off: -4});
    assert.equal(r.pick, 'halo');
    assert.equal(r.final, false);
    for (let i = 0; i < 300; i++) r = second(k, wt += 1000, {trueCda: 0.283, setCda: 0.283, off: -4});
    assert.equal(r.final, true);
    assert.equal(r.pick, 'halo');
});

test('drafted and coasting seconds don\'t count; a swap with too little riding before it picks nothing', () => {
    const k = new BikeKindWatch();
    let wt = 0;
    for (let i = 0; i < 100; i++) second(k, wt += 1000, {trueCda: 0.283, setCda: 0.283, draftW: 40});
    for (let i = 0; i < 100; i++) second(k, wt += 1000, {trueCda: 0.283, setCda: 0.283, power: 10});
    assert.ok(k.before.length < BEFORE_MIN_S);
    assert.equal(k.swapped({wt, candidates: {halo: 0.283, tt: 0.264}}), false);
    for (let i = 0; i < 400; i++) second(k, wt += 1000, {trueCda: 0.264, setCda: 0.283});
    assert.equal(k.result, null);
});

test('the right bike kept: a swap to a road bike that was really a road bike stays', () => {
    const k = new BikeKindWatch();
    let wt = 0;
    for (let i = 0; i < 300; i++) second(k, wt += 1000, {trueCda: 0.298, setCda: 0.298, off: 8});
    k.swapped({wt, candidates: {aero: 0.298, tt: 0.264}});
    let r;
    for (let i = 0; i < SKIP_S + 60; i++) r = second(k, wt += 1000, {trueCda: 0.298, setCda: 0.298, off: 8});
    assert.equal(r.pick, 'aero');
});
