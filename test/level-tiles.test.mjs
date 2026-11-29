/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * PLAN §31 step 4: the two level tiles as drawn (level-tiles.mjs levelView / powerView) and their Grid fields.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {levelView, powerView, levelFields, LEVEL_SIDE_X} from '../pages/src/level-tiles.mjs';
import {gridGroups, slotView} from '../pages/src/grid-fields.mjs';

test('position level as drawn: forward is up, sideways scaled, red in the box, gray with no wheel', () => {
    const seat = levelView({ring: 'inner', alongM: 0, sideM: 0, boxed: false});
    assert.deepEqual(seat, {gray: false, x: 0, y: 0, arrow: null, boxed: false, inner: true});
    const close = levelView({ring: 'outer', alongM: 2, sideM: 0.4, boxed: true});
    assert.equal(close.y, -2, 'closer than the seat: up');
    assert.ok(Math.abs(close.x - 0.4 * LEVEL_SIDE_X) < 1e-9);
    assert.equal(close.boxed, true);
    assert.equal(close.inner, false);
    const far = levelView({ring: 'outside', alongM: -9, sideM: 0});
    assert.equal(far.arrow, 'down', 'past the bottom edge: an arrow');
    assert.ok(far.y < 6);
    assert.equal(levelView({ring: 'outer', alongM: 0, sideM: -2}).arrow, 'left');
    assert.equal(levelView({ring: 'outer', alongM: 4, sideM: 0}).arrow, 'up');
    assert.equal(levelView({state: 'alone', value: null}).gray, true);
    assert.equal(levelView(null).gray, true);
});

test('power level as drawn: more power drives the dot up; the number under it; jump and coast pinned', () => {
    assert.deepEqual(powerView({state: 'ok', diffW: 0}), {gray: false, y: 0, text: '', kind: ''});
    const short = powerView({state: 'ok', diffW: 50});
    assert.ok(short.y > 0, 'short of the target: low');
    assert.equal(short.text, '+50');
    const over = powerView({state: 'ok', diffW: -40});
    assert.ok(over.y < 0, 'over it: high');
    assert.equal(over.text, '−40');
    assert.ok(powerView({state: 'ok', diffW: 20}).y > 1, 'the square root: small differences still show');
    assert.equal(powerView({state: 'ok', diffW: 800}).y, 4);
    assert.deepEqual(powerView({state: 'jump', diffW: 600}), {gray: false, y: 4, text: 'jump', kind: 'jump'});
    assert.deepEqual(powerView({state: 'coast', diffW: -180}), {gray: false, y: -4, text: 'coast', kind: 'coast'});
    assert.equal(powerView({state: 'no-wheel'}).gray, true);
    assert.equal(powerView(null).gray, true);
});

test('the Grid offers both, as graphic slots of their meters', () => {
    const ds = gridGroups().find(g => g.title === 'Director Sportif').fields;
    for (const f of levelFields()) {
        const g = ds.find(x => x.id === f.id);
        assert.ok(g, f.id);
        assert.ok(g.graphic && g.meter && g.tooltip);
    }
    const f = ds.find(x => x.id === 'ds-level');
    const v = slotView(f, {note: false}, {meters: {level: {value: 0, state: 'inner', level: 'good'}}});
    assert.equal(v.value, '', 'no number: the slot draws');
    assert.equal(v.key, 'Position');
});
