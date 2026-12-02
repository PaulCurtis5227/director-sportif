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

test('position level as drawn: steer to the dot (the seat from you), forward is up, square in the box, gray with no wheel', () => {
    const seat = levelView({ring: 'inner', alongM: 0, sideM: 0, boxed: false});
    assert.deepEqual(seat, {gray: false, x: 0, y: 0, arrow: null, boxed: false, inner: true, tone: 'hold', split: false, tail: 0});
    const close = levelView({ring: 'outer', alongM: 2, sideM: 0.4, boxed: true});
    assert.equal(close.y, 2, 'closer than the seat: the dot below you, drop back');
    assert.ok(Math.abs(close.x + 0.4 * LEVEL_SIDE_X) < 1e-9, 'you right of the seat: the dot left, steer left');
    assert.equal(close.boxed, true);
    assert.equal(close.inner, false);
    const far = levelView({ring: 'outside', alongM: -9, sideM: 0});
    assert.equal(far.arrow, 'up', 'the seat far ahead: an arrow up the top edge, move up');
    assert.ok(far.y > -6);
    assert.equal(levelView({ring: 'outer', alongM: 0, sideM: -2}).arrow, 'right', 'you left of the seat: steer right');
    assert.equal(levelView({ring: 'outer', alongM: 4, sideM: 0}).arrow, 'down');
    for (const [a, s] of [[-9, 0.5], [0, -2], [0, 2], [4, 1]]) {
        const v = levelView({ring: 'outer', alongM: a, sideM: s});
        const way = v.arrow === 'up' ? v.y < 0 : v.arrow === 'down' ? v.y > 0 : v.arrow === 'left' ? v.x < 0 : v.x > 0;
        assert.ok(way, `the arrow points the dot's way: ${a}, ${s} -> ${v.arrow}`);
    }
    assert.equal(levelView({state: 'alone', value: null}).gray, true);
    assert.equal(levelView(null).gray, true);
});

test('power level as drawn: the dot up asks for more power; the number under it; jump and coast pinned', () => {
    assert.deepEqual(powerView({state: 'ok', diffW: 0}), {gray: false, y: 0, text: '', kind: ''});
    const short = powerView({state: 'ok', diffW: 50});
    assert.ok(short.y < 0, 'short of the target: up, more power');
    assert.equal(short.text, '+50');
    const over = powerView({state: 'ok', diffW: -40});
    assert.ok(over.y > 0, 'over it: down, less');
    assert.equal(over.text, '−40');
    assert.ok(powerView({state: 'ok', diffW: 20}).y < -1, 'the square root: small differences still show');
    assert.equal(powerView({state: 'ok', diffW: 800}).y, -4);
    assert.deepEqual(powerView({state: 'jump', diffW: 600}), {gray: false, y: -4, text: 'jump', kind: 'jump'});
    assert.deepEqual(powerView({state: 'coast', diffW: -180}), {gray: false, y: 4, text: 'coast', kind: 'coast'});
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

test('the levels\' wheel is sticky: a wheel change waits 3 s while yours still gives half the best draft', async () => {
    const {WheelPick} = await import('../pages/src/wheel-pick.mjs');
    const {LEVEL_PICK} = await import('../pages/src/meter-engine.mjs');
    const T = 1_000_000;
    const me = wt => ({athleteId: 1, self: true, gapDistance: 0, state: {roadId: 5, reverse: false, roadPosition: 9_000_000, worldTime: T + wt, speed: 36}});
    const r = (id, gap, wt) => ({athleteId: id, gapDistance: -gap, state: {roadId: 5, reverse: false, roadPosition: 9_000_000, worldTime: T + wt, speed: 36}});
    const plain = new WheelPick(), sticky = new WheelPick(LEVEL_PICK);
    const pick = (p, wt, aGap, bGap) => p.update([me(wt), r(2, aGap, wt), r(3, bGap, wt)], me(wt))?.id;
    assert.equal(pick(plain, 0, 4, 8), 2);
    assert.equal(pick(sticky, 0, 4, 8), 2);
    // rider 3 comes in nearer (2.5 m) than yours (now 7 m)
    assert.equal(pick(plain, 1000, 7, 2.5), 3, 'Wheel gap switches at once');
    assert.equal(pick(sticky, 1000, 7, 2.5), 2, 'the level holds yours');
    assert.equal(pick(sticky, 3000, 7, 2.5), 2);
    assert.equal(pick(sticky, 4000, 7, 2.5), 3, '3 s later: the new wheel');
});
