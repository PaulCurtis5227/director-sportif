/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Altitude and the climb's top (pages/src/altitude.mjs, v0.96.0).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {climbTop, climbTopAhead, TOP_MIN_M} from '../pages/src/altitude.mjs';
import {buildData} from '../pages/src/ds-data.mjs';
import {meterFields} from '../pages/src/meter-fields.mjs';

/* A profile every 5 m from you: alt(d). */
const prof = (lenM, alt) => Array.from({length: lenM / 5 + 1}, (_, i) => ({d: i * 5, alt: alt(i * 5)}));
// 6% for 1 km, then flat, from 100 m
const hill = d => 100 + 0.06 * Math.min(1000, d);

test('on a climb: the meters to its top and the road to it', () => {
    const t = climbTop(prof(3000, hill));
    assert.ok(Math.abs(t.riseM - 60) < 2, `rise ${t.riseM}`);
    assert.ok(Math.abs(t.inM - 1000) < 60, `top at ${t.inM}`);
});

test('a pause on the way up is not the top', () => {
    // 6% for 500 m, flat 100 m, 6% for 500 m more
    const alt = d => 100 + 0.06 * (Math.min(500, d) + Math.max(0, Math.min(500, d - 600)));
    const t = climbTop(prof(3000, alt));
    assert.ok(Math.abs(t.riseM - 60) < 2, `rise ${t.riseM}`);
});

test('flat, descending, or a roller under TOP_MIN_M: nothing', () => {
    assert.equal(climbTop(prof(3000, () => 50)), null);
    assert.equal(climbTop(prof(3000, d => 200 - 0.05 * d)), null);
    assert.equal(climbTop(prof(3000, d => 50 + 0.04 * Math.min(TOP_MIN_M * 20, d))), null, '4 m roller');
    assert.equal(climbTop([]), null);
    assert.equal(climbTop([{d: 0, alt: NaN}, {d: 'x'}, null]), null);
});

test('a long climb: its top looked up further on the route; a top not in view = nothing', () => {
    const alp = d => 100 + 0.08 * Math.min(12000, d);
    const near = prof(3000, alp);
    assert.equal(climbTopAhead(near), null, 'still rising at the end of 3 km');
    const t = climbTopAhead(near, maxM => prof(Math.min(maxM, 15000), alp));
    assert.ok(Math.abs(t.riseM - 960) < 5 && Math.abs(t.inM - 12000) < 60, JSON.stringify(t));
    assert.equal(climbTopAhead(prof(3000, () => 50), () => assert.fail('not looked up off a climb')), null);
});

test('the tiles: altitude and to the top, in m or ft, the road to the top under it', () => {
    const data = buildData({me: {athleteId: 1}, ds: {altM: 812.4, toTopM: 61.6, topInM: 1240}});
    assert.equal(data.meters.alt.value, 812.4);
    assert.equal(data.meters.totop.state, 'climbing');
    const x = {dsData: data};
    const f = id => meterFields().find(y => y.id === id);
    assert.equal(f('ds-alt').format(x), '812');
    assert.equal(f('ds-totop').format(x), '62');
    assert.equal(f('ds-totop').label(x), '1.2 km');
    const ft = id => meterFields({imperial: true}).find(y => y.id === id);
    assert.equal(ft('ds-alt').format(x), '2665');
    assert.equal(ft('ds-totop').label(x), '0.8 mi');
    const off = {dsData: buildData({me: {athleteId: 1}, ds: {altM: 10, toTopM: null}})};
    assert.equal(f('ds-totop').format(off), null);
    assert.equal(f('ds-totop').label(off), '');
    assert.equal(off.dsData.meters.totop.state, 'none');
});
