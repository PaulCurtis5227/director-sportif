/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your race card's setups to the Garage Attendant (pages/src/ga-card.mjs): gaCard from a card 1.4, cleared without
 * one, written only when it changes; RaceCards says which card it settled on.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {gaCardOf, GaCardWriter, GA_CARD_KEY, setupLines, garageChoices} from '../pages/src/ga-card.mjs';

const card = {cardVersion: '1.4', id: 'zrl-r3', name: 'ZRL R3', route: 'Tempus Fugit', items: [],
              setups: {bikes: [{bike: 'Concept Z1', wheel: null}, {bike: 'S-Works Tarmac SL9', wheel: 'Zipp 808'}], kit: {setup: 'Dinos kit'}}};

test("gaCard from the card's setups: bikes in order, the kit by its setup's name", () => {
    assert.deepEqual(gaCardOf(card), {v: 1, card: 'ZRL R3', cardId: 'zrl-r3',
        bikes: [{bike: 'Concept Z1', wheel: null}, {bike: 'S-Works Tarmac SL9', wheel: 'Zipp 808'}], kit: {setup: 'Dinos kit'}});
});

test('no card, or no setups on it: cleared (the last race\'s bikes never linger)', () => {
    assert.deepEqual(gaCardOf(null), {v: 1, card: null, cardId: null, bikes: [], kit: null});
    assert.deepEqual(gaCardOf({...card, setups: undefined}).bikes, []);
});

test('junk setups: at most 3 bikes, a gap ends the list, non-names dropped', () => {
    for (const j of [undefined, null, 0, 'x', [], {}, {bikes: 'x'}, {bikes: [null]}, {kit: 'x'}, {kit: {setup: 5}}]) {
        assert.doesNotThrow(() => gaCardOf({setups: j}));
    }
    const g = gaCardOf({setups: {bikes: [{bike: 'A'}, {bike: ''}, {bike: 'C'}], kit: {setup: 'x'.repeat(200)}}});
    assert.deepEqual(g.bikes, [{bike: 'A', wheel: null}]);
    assert.equal(g.kit, null);
    assert.equal(gaCardOf({setups: {bikes: [1, 2, 3, 4].map(i => ({bike: `B${i}`}))}}).bikes.length, 3);
});

test('written only when it changes (and not when Sauce already has it)', async () => {
    const store = {};
    let writes = 0;
    const w = new GaCardWriter({getSetting: async k => store[k], setSetting: async (k, v) => { writes++; store[k] = v; }});
    assert.equal(await w.use(card), true);
    assert.deepEqual(store[GA_CARD_KEY], gaCardOf(card));
    assert.equal(await w.use(card), false);
    assert.equal(await w.use(null), true, 'a new event with no card clears it');
    assert.equal(writes, 2);
    const w2 = new GaCardWriter({getSetting: async k => store[k], setSetting: async () => { writes++; }});
    assert.equal(await w2.use(null), false, 'a reopened window: Sauce already holds it');
    assert.equal(writes, 2);
});

test("the Race card tab's lines: each Card bike, the kit, what Card start does", () => {
    assert.deepEqual(setupLines(card), [
        'Card bike 1: Concept Z1 (you start on it)',
        'Card bike 2: S-Works Tarmac SL9 + Zipp 808 (swap to it)',
        'Card kit: the clothing of your setup Dinos kit',
        'Card start: S-Works Tarmac SL9, then Concept Z1, then Dinos kit',
    ]);
    assert.deepEqual(setupLines({...card, setups: undefined}), []);
    assert.deepEqual(setupLines(null), []);
});

test('your setups replace the card\'s (any card, one without setups too); null = the card\'s', () => {
    const mine = {bikes: [{bike: 'S-Works Tarmac SL9', wheel: 'ENVE SES 7.8'}], kit: null};
    assert.deepEqual(gaCardOf(card, mine).bikes, mine.bikes);
    assert.equal(gaCardOf(card, mine).kit, null);
    assert.deepEqual(gaCardOf(card, null).bikes, gaCardOf(card).bikes);
    assert.deepEqual(gaCardOf({id: 'shipped', name: 'Shipped'}, mine).bikes, mine.bikes, 'a card without setups gets yours');
    assert.deepEqual(gaCardOf(card, {bikes: [], kit: null}).bikes, [], 'yours can be none');
    assert.deepEqual(setupLines(card, mine)[0], 'Card bike 1: S-Works Tarmac SL9 + ENVE SES 7.8 (you start on it)');
});

test('what you pick from: the Garage Attendant\'s bikes (hidden marked), wheels by list, setups by name', () => {
    const c = garageChoices({
        gaBikes: {v: 1, bikes: [{name: 'Concept Z1', wheels: 'Other'}, {name: 'S-Works Tarmac SL9', wheels: 'Road'}, {name: 'Grizl', wheels: 'Gravel'}, null, {name: 5}]},
        gaHidden: {v: 1, names: ['grizl']},
        gaWheels: {v: 1, kinds: {Road: {wheels: ['Zipp 808', 'ENVE SES 7.8', 7]}, 'bad key!': {wheels: ['x']}}},
        gaSetups: {v: 2, aggs: [{name: 'Dinos kit', members: []}, {name: ''}]},
    });
    assert.deepEqual(c.bikes, [{name: 'Concept Z1', kind: 'Other', hidden: false}, {name: 'S-Works Tarmac SL9', kind: 'Road', hidden: false},
                               {name: 'Grizl', kind: 'Gravel', hidden: true}]);
    assert.deepEqual(c.wheels, {Road: ['Zipp 808', 'ENVE SES 7.8']});
    assert.deepEqual(c.setups, ['Dinos kit']);
    for (const j of [undefined, null, 'x', [], {gaBikes: 'x', gaWheels: {kinds: 'x'}, gaSetups: {aggs: {}}}]) assert.doesNotThrow(() => garageChoices(j || undefined));
});

test('a change to your setups mid-event is handed over again', async () => {
    const store = {};
    const w = new GaCardWriter({getSetting: async k => store[k], setSetting: async (k, v) => { store[k] = v; }});
    await w.use(card, null);
    assert.equal(await w.use(card, {bikes: [{bike: 'Grizl'}], kit: null}), true);
    assert.deepEqual(store[GA_CARD_KEY].bikes, [{bike: 'Grizl', wheel: null}]);
});
