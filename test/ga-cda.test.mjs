/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your CdA per bike, kept by the Garage Attendant (pages/src/ga-cda.mjs): the key, the merge, bad reads, a ride once.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {comboOf, keptOf, mergeEntry, CdaHand, HAND_EVERY_MS, STAGE_SD} from '../pages/src/ga-cda.mjs';

const gaBikes = {bikes: [
    {name: 'S-Works Tarmac SL9', wheels: 'Road', wheel: '808/Super9', stage: 3},
    {name: 'PROJECT 74', wheels: 'Other', wheel: 'something', stage: 4},
    {name: 'Factor Hanzō', wheels: 'Road', stage: 2},
]};

test('the key: the bike you ride + the wheels last seen on it; a halo by its frame only; spelled loosely', () => {
    assert.deepEqual(comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes), {key: 'S-Works Tarmac SL9|808/Super9', bike: 'S-Works Tarmac SL9', wheel: '808/Super9', stage: 3, type: null});
    assert.equal(comboOf({bike: 'PROJECT 74'}, gaBikes).key, 'PROJECT 74|');
    assert.equal(comboOf({bike: 'Factor Hanzō'}, gaBikes).key, 'Factor Hanzō|');
    assert.equal(comboOf({bike: 'S-WORKS TARMAC SL9 '}, gaBikes).wheel, '808/Super9');
    assert.equal(comboOf({bike: 'Unknown bike'}, gaBikes).key, 'Unknown bike|');
    for (const j of [null, {}, {bike: ''}, {bike: 5}, 'x']) assert.equal(comboOf(j, gaBikes), null);
    assert.equal(comboOf({bike: 'X'}, null).key, 'X|');
});

test('kept: as stored; a frame a stage on since: the ± widened', () => {
    const combo = comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes);
    const gaCda = {bikes: {[combo.key]: {cda: 0.281, sd: 0.0014, n: 3, stage: 3}}};
    assert.equal(keptOf(gaCda, combo).sd, 0.0014);
    const up = keptOf(gaCda, {...combo, stage: 4});
    assert.ok(Math.abs(up.sd - STAGE_SD * 0.281) < 1e-12);
    for (const j of [null, {}, {bikes: null}, {bikes: {[combo.key]: {cda: 'x', sd: 1}}}]) assert.equal(keptOf(j, combo), null);
});

test('merge: inverse variance, the ± only shrinks; a loose read barely moves a tight value', () => {
    const e1 = mergeEntry(null, {cda: 0.281, sd: 0.0014}, {stage: 3, at: 1});
    assert.deepEqual([e1.cda, e1.n, e1.stage], [0.281, 1, 3]);
    const e2 = mergeEntry(e1, {cda: 0.284, sd: 0.006}, {at: 2});
    assert.ok(e2.sd < e1.sd);
    assert.ok(Math.abs(e2.cda - 0.281) < 0.0003, e2.cda);
    assert.equal(e2.n, 2);
    assert.equal(e2.stage, 3);
});

test('a bad read is set aside, never merged; two that agree replace the kept value', () => {
    const kept = {cda: 0.281, sd: 0.0014, n: 5, stage: 3, at: 1};
    const a = mergeEntry(kept, {cda: 0.302, sd: 0.0015}, {at: 2});
    assert.equal(a.cda, 0.281); assert.equal(a.n, 5); assert.equal(a.aside.length, 1);
    const b = mergeEntry(a, {cda: 0.250, sd: 0.0015}, {at: 3});   // another far one, not agreeing with the first
    assert.equal(b.cda, 0.281); assert.equal(b.aside.length, 2);
    const c = mergeEntry(b, {cda: 0.3015, sd: 0.0015}, {stage: 3, at: 4});   // agrees with the first aside
    assert.ok(Math.abs(c.cda - 0.30175) < 0.0002, c.cda);
    assert.equal(c.n, 2);
    assert.equal(c.aside, undefined);
    assert.equal(c.replaced.cda, 0.281);
});

test('a ride counts once: each hand-over merges into the entry as it stood when the ride began', () => {
    const combo = comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes);
    let gaCda = {bikes: {[combo.key]: {cda: 0.281, sd: 0.003, n: 2, stage: 3}}};
    const h = new CdaHand();
    const first = h.offer({read: {cda: 0.2812, sd: 0.0014}, combo, gaCda, now: 1e6});
    assert.equal(first.entry.n, 3);
    gaCda = {bikes: {[combo.key]: first.entry}};   // the Attendant kept it
    assert.equal(h.offer({read: {cda: 0.2811, sd: 0.0013}, combo, gaCda, now: 1e6 + 1000}), null, '10 minutes apart');
    const later = h.offer({read: {cda: 0.2811, sd: 0.0013}, combo, gaCda, now: 1e6 + HAND_EVERY_MS});
    assert.equal(later.entry.n, 3, 'still the one ride');
    assert.ok(later.entry.sd > 0.0013 * 0.85, 'the ± from this ride once');
});

test('handed over only with a tight read; at a swap the bike the ride began on, even when the Attendant says the new one', () => {
    const sl9 = comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes), hanzo = comboOf({bike: 'Factor Hanzō'}, gaBikes);
    const h = new CdaHand();
    assert.equal(h.offer({read: {cda: 0.28, sd: 0.009}, combo: sl9, gaCda: null, now: 1}), null, '±3%: not handed');
    const forced = h.offer({read: {cda: 0.28, sd: 0.004}, combo: hanzo, gaCda: null, now: 2, force: true});
    assert.equal(forced.key, sl9.key);
    h.reset();
    assert.equal(h.offer({read: {cda: 0.246, sd: 0.004}, combo: hanzo, gaCda: null, now: 3}).key, hanzo.key);
    assert.equal(new CdaHand().offer({read: {cda: 0.28, sd: 0.001}, combo: null}), null, 'no bike known: nothing');
});

test('the model: your own CdA first, then the kept one (socks put back) when tight, else the bike type\'s guess', async () => {
    const {withKept, KEPT_MAX_SD} = await import('../pages/src/ga-cda.mjs');
    const {riderModel, AERO_SOCKS_FACTOR} = await import('../pages/src/engine/model/index.mjs');
    const combo = comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes);
    const kept = {cda: 0.281, sd: 0.0014, n: 3};
    const guess = riderModel({athlete: {height: 180, weight: 80}, bike: 'aero', wheels: 'deep', socks: true});
    const m = withKept(guess, kept, combo);
    assert.ok(Math.abs(m.cda - 0.281 * AERO_SOCKS_FACTOR) < 1e-12);
    assert.deepEqual([m.crr, m.massKg, m.tyre, m.bike], [guess.crr, guess.massKg, guess.tyre, guess.bike], 'only the CdA changes');
    assert.match(m.source, /kept for S-Works Tarmac SL9 \+ 808\/Super9 \(±0\.5%, 3 rides\)/);
    assert.equal(m.kept.key, combo.key);
    const own = riderModel({bike: 'aero', myCda: 0.27});
    assert.equal(withKept(own, kept, combo), own, 'your own CdA wins');
    assert.equal(withKept(guess, {cda: 0.281, sd: 0.281 * (KEPT_MAX_SD + 0.01), n: 1}, combo), guess, 'too loose: the guess');
    assert.equal(withKept(guess, null, combo), guess);
    assert.equal(withKept(guess, kept, null), guess);
});

test('the event\'s bike: its hash (the subgroup\'s first), the no-TT rule; junk reads as nothing', async () => {
    const {eventBikeOf} = await import('../pages/src/ga-cda.mjs');
    assert.deepEqual(eventBikeOf({bikeHash: 0x1a2b3c4d, rulesSet: ['NO_TT_BIKES']}, {bikeHash: 99}), {bikeHash: '0x1a2b3c4d', jerseyHash: null, noTT: true});
    assert.equal(eventBikeOf({bikeHash: 0}, {bikeHash: '305419896'}).bikeHash, '0x12345678');
    assert.equal(eventBikeOf({}, {jerseyHash: '0x997D9DF7'}).jerseyHash, '0x997d9df7');
    for (const j of [null, undefined, 'x', {bikeHash: 'abc'}, {bikeHash: -5}, {bikeHash: '0'}, {rulesSet: 'NO_TT_BIKES'}]) {
        assert.deepEqual(eventBikeOf(j, j), {bikeHash: null, jerseyHash: null, noTT: false});
    }
});

test('the bike the event puts you on: a forced bike by its hash; a TT frame in a no-TT event = the Steel with its wheels', async () => {
    const {eventCombo, STEEL} = await import('../pages/src/ga-cda.mjs');
    const sl9 = comboOf({bike: 'S-Works Tarmac SL9'}, gaBikes);
    const hanzo = comboOf({bike: 'Hanzo'}, {bikes: [{name: 'Hanzo', wheels: 'Road', wheel: 'Reserve Infinity', type: 'TT'}]});
    const forced = eventCombo(sl9, {bikeHash: '0xabc', noTT: false});
    assert.deepEqual([forced.key, forced.forced], ['event bike 0xabc|', 'event']);
    assert.equal(eventCombo(null, {bikeHash: '0xabc'}).key, 'event bike 0xabc|', 'no Attendant needed');
    const steel = eventCombo(hanzo, {bikeHash: null, noTT: true});
    assert.deepEqual([steel.key, steel.bike, steel.forced], [`${STEEL}|Reserve Infinity`, STEEL, 'no-tt']);
    assert.equal(eventCombo(sl9, {bikeHash: null, noTT: true}), sl9, 'a road bike in a no-TT event: as it is');
    assert.equal(eventCombo(sl9, {noTT: true}, {ttFrame: true}).bike, STEEL, 'TT from your bike setting');
    assert.equal(eventCombo(sl9, null), sl9);
});

test('the event for the Garage Attendant: its subgroup and forced jersey; none in a free ride', async () => {
    const {dsEventOf} = await import('../pages/src/ga-cda.mjs');
    assert.deepEqual(dsEventOf(5, {jerseyHash: '0x997d9df7', bikeHash: null, noTT: false}, 9), {v: 1, sg: 5, jerseyHash: '0x997d9df7', bikeHash: null, noTT: false, ts: 9});
    assert.equal(dsEventOf(null, {jerseyHash: '0x1'}), null);
    assert.equal(dsEventOf(5, null, 1).jerseyHash, null);
});
