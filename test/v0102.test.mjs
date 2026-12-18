/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * v0.102.0, from the 12-17 ride: no "wood in N" for the next wood while you're on wood; a bend waits while a turn the
 * other way comes first; race cards found by Zwift's route id.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {surfaceToCall, otherWayFirst, BEND_AGAINST_FIRST_DEG} from '../pages/src/meter-engine.mjs';

test('surface: the next stretch of the surface you are on waits; another surface is still called', () => {
    const wood = {surface: 'wood', inM: 485, lengthM: 90};
    assert.equal(surfaceToCall('wood', wood), null, 'on wood: the next wood waits until you are off');
    assert.equal(surfaceToCall(null, wood), wood, 'on pavement: called');
    const dirt = {surface: 'dirt', inM: 40, lengthM: 300};
    assert.equal(surfaceToCall('brick', dirt), dirt, 'brick onto dirt: called (v0.66.1)');
    assert.equal(surfaceToCall('wood', null), null);
});

test('bends: a turn the other way first holds the call; a small one or one behind you does not', () => {
    const right = {startM: 60, endM: 110, angleDeg: 79, right: true};
    const left = deg => ({startM: 0, endM: 40, angleDeg: -deg, right: false});
    assert.ok(otherWayFirst([left(27), right], right), '12-17 37:55: a 27° left before "right in 6"');
    assert.ok(!otherWayFirst([left(BEND_AGAINST_FIRST_DEG - 3), right], right), 'a wiggle the other way');
    assert.ok(!otherWayFirst([{...left(40), startM: -50, endM: -5}, right], right), 'already behind you');
    assert.ok(!otherWayFirst([{startM: 0, endM: 40, angleDeg: 30, right: true}, right], right), 'the same way first');
    assert.ok(!otherWayFirst([right, {startM: 150, endM: 200, angleDeg: -60, right: false}], right), 'the other way after it');
});

test('race cards: Zwift\'s route id matches first, so a route Sauce has no name for still finds its card', async () => {
    const {cardFitsRoute, cardForRoute} = await import('../pages/src/engine/race-card.mjs');
    const {cardEntries} = await import('../pages/src/race-cards-live.mjs');
    const miles = {id: 'miles-of-isles', route: 'Miles of Isles', routeId: 3306391797};
    assert.ok(cardFitsRoute(miles, {id: 3306391797, name: null}), '12-15: Sauce had no name for the route');
    assert.ok(cardFitsRoute(miles, {id: '3306391797', name: null}), 'the id as text');
    assert.ok(!cardFitsRoute(miles, {id: 123, name: 'Miles of Isles'}), 'another route id: never that route');
    assert.ok(cardFitsRoute({route: 'Miles of Isles'}, {id: 3306391797, name: 'Miles of Isles'}), 'a card without an id: by name');
    assert.ok(cardFitsRoute({route: 'Miles of Isles'}, 'miles of isles'), 'a name alone, as before');
    assert.ok(!cardFitsRoute({route: 'Miles of Isles'}, {id: 3306391797, name: null}), 'no id on the card, no name from Sauce');
    const entries = cardEntries([], [{...miles, name: 'Miles of Isles', items: []}]);
    assert.equal(cardForRoute(entries, {id: 3306391797, name: null})?.id, 'miles-of-isles', 'an imported card keeps its route id');
});
