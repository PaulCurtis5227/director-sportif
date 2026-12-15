/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventMoving} from '../pages/src/event-moving.mjs';

test('a free ride\'s frozen distance under the new event is not the race moving (2026-12-13 pen entry)', () => {
    const m = new EventMoving();
    for (let i = 0; i < 30; i++) assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 14849}), false, 'frozen');
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 0}), false, 'in the pen');
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 3}), true, 'the start');
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 3}), true, 'stays moving');
});

test('in the pen from the first state, then the start; a free ride or no distance is never moving', () => {
    const m = new EventMoving();
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 0}), false);
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 1}), true);
    assert.equal(m.moving({eventSubgroupId: 0, eventDistance: 500}), false, 'free ride');
    assert.equal(m.moving({eventSubgroupId: 7}), false, 'no distance');
    assert.equal(m.moving(null), false);
});

test('a window opened mid-race counts at the next meter; a new event starts over', () => {
    const m = new EventMoving();
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 12000}), false, 'first state seen');
    assert.equal(m.moving({eventSubgroupId: 7, eventDistance: 12011}), true);
    assert.equal(m.moving({eventSubgroupId: 8, eventDistance: 12020}), false, 'another event');
});
