/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * v0.103.1: little runs open no save window, Recent recordings lists what's kept, and a Stream Deck swap signal sent
 * while moving in an event trades no bike unless the Garage Attendant confirmed it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {quietSave, recentList, QUIET_SAVE_S} from '../pages/src/save-queue.mjs';
import {DeckSwap, deckTrades, DECK_RACE_STOPPED_KMH} from '../pages/src/deck-swap.mjs';

test('a little run outside an event opens no save window', () => {
    const t = 1_000_000;
    assert.equal(quietSave({startedAt: t, endedAt: t + 30_000}), true, '30 s experiment');
    assert.equal(quietSave({startedAt: t, endedAt: t + QUIET_SAVE_S * 1000}), false, 'two minutes: a ride');
    assert.equal(quietSave({startedAt: t, endedAt: t + 30_000, event: true}), false, 'any event: always asked');
    assert.equal(quietSave({startedAt: t}), false, 'length unknown: asked');
    assert.equal(quietSave(), false);
});

test('Recent recordings: kept ones only, newest first, with minutes and age', () => {
    const day = 86400_000, now = 10 * day;
    const rides = [
        {id: 'a', name: 'ds-capture-old', startedAt: now - 3 * day, updatedAt: now - 3 * day + 36 * 60000, savedAt: now - 3 * day},
        {id: 'b', name: 'ds-capture-race', startedAt: now - 3600_000, updatedAt: now - 3600_000 + 36 * 60000, savedAt: now - 1000},
        {id: 'c', name: 'ds-capture-now', startedAt: now - 60_000, updatedAt: now},   // recording now / a leftover: not listed
        null,
    ];
    const l = recentList(rides, now);
    assert.deepEqual(l.map(x => x.id), ['b', 'a']);
    assert.equal(l[0].minutes, 36);
    assert.equal(l[1].ageDays, 3);
    assert.deepEqual(recentList(undefined), []);
});

test('a swap signal moving in an event trades nothing unless confirmed', () => {
    assert.equal(deckTrades({inEvent: true, speedKmh: 32.8}), false, 'the 12-20 race: 33 km/h');
    assert.equal(deckTrades({inEvent: true, speedKmh: 0}), true, 'stopped in a race');
    assert.equal(deckTrades({inEvent: true, speedKmh: DECK_RACE_STOPPED_KMH}), false);
    assert.equal(deckTrades({inEvent: false, speedKmh: 40}), true, 'free ride at speed: Zwift swaps');
    assert.equal(deckTrades({confirmed: true, inEvent: true, speedKmh: 5}), true, 'the Attendant saw it happen');
    assert.equal(deckTrades({inEvent: true, speedKmh: NaN}), true, 'speed unknown: trusted as before');
});

test('the Garage Attendant signal carries its slot and confirmed', () => {
    const d = new DeckSwap();
    assert.equal(d.update({self: true}), null);
    assert.deepEqual(d.update({self: true, dsSwap: {slot: 3, confirmed: true}}), {slot: 3, stale: false, confirmed: true});
    assert.equal(d.update({self: true}), null);
    assert.deepEqual(d.update({self: true, dsSwap: 2}), {slot: 2, stale: false, confirmed: false}, 'a Stream Deck URL');
    d.update({self: true});
    assert.deepEqual(d.update({self: true, dsSwap: {slot: 2, confirmed: 'yes'}}), {slot: 2, stale: false, confirmed: false}, 'only true counts');
});
