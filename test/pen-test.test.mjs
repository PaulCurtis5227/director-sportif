/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {PenTest, PEN_TEST_START_S, PEN_TEST_RIDE_S, isPenTestSg} from '../pages/src/pen-test.mjs';
import {inPen} from '../pages/src/panel.mjs';
import {eventLapsOf} from '../pages/src/engine/auto-record.mjs';

const me = (s = {}) => ({self: true, athleteId: 1, state: {distance: 5000, progress: 0.4, eventSubgroupId: 0, ...s}});

test('a pen test: in the pen until the start, then racing from where you were, then out of the event', () => {
    const pt = new PenTest(), t0 = 1_000_000;
    const sg = pt.begin(t0);
    assert.ok(isPenTestSg(sg));
    const pen = pt.apply(me(), t0 + 1000);
    assert.equal(pen.state.eventSubgroupId, sg);
    assert.equal(pen.state.eventDistance, 0);
    assert.equal(pen.state.progress, 0);
    assert.ok(inPen(pen));
    assert.equal(pt.phase(t0 + 1000), 'pen');
    const start = t0 + PEN_TEST_START_S * 1000;
    assert.equal(pt.apply(me({distance: 6000}), start).state.eventDistance, 0);
    const racing = pt.apply(me({distance: 6200}), start + 10_000);
    assert.equal(racing.state.eventDistance, 200);
    assert.ok(!inPen(racing));
    const after = pt.apply(me({distance: 6500}), start + PEN_TEST_RIDE_S * 1000);
    assert.equal(after.state.eventSubgroupId, 0);
    assert.equal(pt.active(start + PEN_TEST_RIDE_S * 1000), false);
    assert.equal(pt.ended, 'done');
});

test('a real event joined ends the test; other riders are untouched; a new test has a new id', () => {
    const pt = new PenTest();
    const a = pt.begin(1000);
    const other = {self: false, state: {distance: 1}};
    assert.equal(pt.apply(other, 2000), other);
    assert.equal(pt.apply(me({eventSubgroupId: 4242}), 3000).state.eventSubgroupId, 4242);
    assert.equal(pt.ended, 'event');
    assert.notEqual(pt.begin(5000), a);
});

test('the fake event\'s lookups are answered here, everything else goes to Sauce', async () => {
    const pt = new PenTest(), t0 = 2_000_000;
    const sg = pt.begin(t0);
    const calls = [];
    const sauce = new Proxy({}, {get: (_, p) => (...args) => { calls.push([p, ...args]); return Promise.resolve('sauce'); }});
    const rpc = pt.wrapRpc(sauce);
    const x = await rpc.getEventSubgroup(sg);
    assert.equal(x.ts, t0 + PEN_TEST_START_S * 1000);
    assert.equal(eventLapsOf(x), 1);
    const e = await rpc.getEvent(x.eventId);
    assert.equal(e.name, 'Pen test');
    assert.equal(e.eventType, 'RACE');
    assert.deepEqual(await rpc.getEventSubgroupResults(sg), []);
    assert.equal(await rpc.getEventSubgroup(77), 'sauce');
    assert.equal(await rpc.updateAthleteData('self', {a: 1}), 'sauce');
    assert.deepEqual(calls.map(c => c[0]), ['getEventSubgroup', 'updateAthleteData']);
    pt.cancel();
    assert.equal(await rpc.getEventSubgroup(sg), null);   // an old test's id: nothing
});
