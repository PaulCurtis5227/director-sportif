/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {RaceCards, sauceRouteName} from '../pages/src/race-cards-live.mjs';
import {directorCalls} from '../pages/src/ds-data.mjs';
import {dsCall} from '../pages/src/calls.mjs';

// the shipped cards, read from disk as the window fetches them
const fetchJSON = async url => JSON.parse(fs.readFileSync(fileURLToPath(url), 'utf8'));
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let k = 0; k < 6; k++) await tick(); };

test('the card for the route you race, picked by itself; silent off its route and outside an event', async () => {
    const names = {1: 'Urumaze', 2: 'Watopia Flat Route'};
    const cards = new RaceCards({fetchJSON, routeName: async id => names[id]});
    const s = (routeId, edM, sg = 7) => ({routeId, eventDistance: edM, eventSubgroupId: sg});
    assert.equal(cards.call(s(1, 7300)), null, 'loading');
    await settle();
    const c = cards.call(s(1, 7300), {v: 11});   // Tower Sprint at 7.7 km: 400 m ahead
    assert.equal(c.about, 'segment');
    assert.equal(c.item.name, 'Tower Sprint');
    assert.ok(Math.abs(c.toM - 400) < 1e-6);
    assert.equal(cards.call(s(1, 7300, 0)), null, 'not in an event');
    assert.equal(cards.call(s(2, 7300)), null, 'another route: loading');
    await settle();
    assert.equal(cards.call(s(2, 7300)), null, 'no card for that route');
});

test('onCard: the card an event\'s route settled on, or null (ga-card.mjs fills the Garage Attendant from it)', async () => {
    const seen = [];
    const cards = new RaceCards({fetchJSON, routeName: async id => ({1: 'Urumaze', 2: 'No Such Route'})[id], onCard: (c, r) => seen.push([c && c.route, r])});
    cards.call({routeId: 1, eventDistance: 0, eventSubgroupId: 7});
    await settle();
    cards.call({routeId: 1, eventDistance: 100, eventSubgroupId: 7});
    await settle();
    cards.call({routeId: 2, eventDistance: 0, eventSubgroupId: 8});
    await settle();
    assert.deepEqual(seen, [['Urumaze', 1], [null, 2]], 'once per route');
});

test("a card naming the route's id is found at once: no wait for Sauce's route name (slow in the pen, 2026-12-25)", async () => {
    const seen = [];
    const card = {cardVersion: '1.4', id: 'mine', name: 'Mine', route: 'Tempus Fugit', routeId: 42, items: [{km: 1, kind: 'sprint', name: 'S', scored: true}]};
    const cards = new RaceCards({fetchJSON, routeName: () => new Promise(() => {}), imported: () => [card], onCard: c => seen.push(c && c.id)});
    cards.watch({routeId: 42, eventSubgroupId: 7, eventDistance: 0});
    await settle();
    assert.deepEqual(seen, ['mine']);
    cards.watch({routeId: 43, eventSubgroupId: 0});
    await settle();
    assert.deepEqual(seen, ['mine'], 'not in an event: no lookup');
});

test("in the pen, the event subgroup's route: Zwift's state keeps the free ride's for ~30 s (12-24 Crepe Escape: 32 s)", async () => {
    const seen = [];
    const card = {cardVersion: '1.4', id: 'crepe', name: 'Crepe', route: 'X', routeId: 3141079998, items: [{km: 1, kind: 'sprint', name: 'S', scored: true}]};
    const routes = new Map([[7533445, 3141079998]]);
    const cards = new RaceCards({fetchJSON, routeName: async () => null, imported: () => [card], eventRoute: sg => routes.get(sg) ?? null,
                                 onCard: c => seen.push(c && c.id)});
    const pen = {eventSubgroupId: 7533445, routeId: 2474227587, eventDistance: 0};   // still the free ride's route
    cards.watch(pen);
    await settle();
    assert.deepEqual(seen, ['crepe']);
    cards.call(pen);
    cards.watch({...pen, routeId: 3141079998});
    await settle();
    assert.deepEqual(seen, ['crepe'], 'no flip to the free ride\'s route and back');
    assert.equal(cards.routeOf({eventSubgroupId: 99, routeId: 5}), 5, 'subgroup not looked up yet: the state\'s');
    assert.equal(cards.routeOf({eventSubgroupId: 0, routeId: 5}), null, 'not in an event');
});

test('card calls in words, with seconds; your plan and the power-up you hold', async () => {
    const cards = new RaceCards({fetchJSON, routeName: async () => 'Urumaze',
                                 planFor: () => ({'15|Tidepool Sprint Reverse': {plan: 'position'}, '9.3|Castle to Castle virtual arch': {power: 'keep'}})});
    const s = edM => ({routeId: 1, eventDistance: edM, eventSubgroupId: 7});
    cards.call(s(0));
    await settle();
    const word = (edM, held = null) => {
        const c = cards.call(s(edM), {v: 11, held});
        return directorCalls({card: {about: c.about, kind: c.item.kind, plan: c.plan, power: c.power, held: c.held,
                                     note: c.note, inS: c.toM / 11, endS: c.toEndM / 11, priority: c.priority, state: c.state}})[0];
    };
    assert.deepEqual([word(7300).word, word(7300).in], ['sprint', 35], 'Tower Sprint 400 m ahead at 11 m/s');
    assert.equal(word(7800).word, 'sprint line', 'inside it: to the line');
    assert.equal(word(14800).word, 'position', 'your plan for the second Tidepool');
    assert.equal(word(9000, 'DRAFTBOOST').word, 'keep VAN', 'your plan at the Castle arch: keep what you hold');
    for (const edM of [7300, 7800, 14800]) assert.ok(word(edM).word.length <= 12);
    // a scored segment ahead (contest, 75) outranks a rider creeping up (60)
    const c = cards.call(s(7300), {v: 11});
    const call = dsCall({meters: {passing: {value: 2, state: 'rider-left'}}},
        directorCalls({card: {about: c.about, kind: c.item.kind, plan: c.plan, inS: 36, priority: c.priority, state: c.state}}));
    assert.equal(call.id, 'card');
});

// ----- imported cards (a file from caffecter.com's race card maker, or written by hand) -----

const ownCard = (over = {}) => ({id: 'my-race-2026-11-03', name: 'My race', date: '2026-11-03', format: 'points',
    route: 'Watopia Flat Route', distanceKm: 10.3,
    items: [{km: 3.5, kind: 'sprint', name: 'Fuego Flats', lengthKm: 0.4, scored: true},
            {km: 10.3, kind: 'finish', name: 'Finish', scored: true}], ...over});

test('importing a card: checked like a shipped one, needs its route; the same id replaces the old one', async () => {
    const {importCard} = await import('../pages/src/race-cards-live.mjs');
    const [one, msg] = importCard(JSON.stringify(ownCard()), []);
    assert.equal(one.length, 1);
    assert.match(msg, /imported My race \(Watopia Flat Route\)/);
    const [two, msg2] = importCard(JSON.stringify(ownCard({name: 'My race, fixed'})), one);
    assert.equal(two.length, 1);
    assert.equal(two[0].name, 'My race, fixed');
    assert.match(msg2, /replaced/);
    assert.throws(() => importCard('{not json', []), /not JSON/);
    assert.throws(() => importCard(JSON.stringify(ownCard({route: undefined})), []), /no route/);
    assert.throws(() => importCard(JSON.stringify(ownCard({cardVersion: '99.0'})), []), /card version 99\.0 needs a newer Director Sportif/);
    assert.match(importCard(JSON.stringify(ownCard({cardVersion: '1.9'})), [])[1], /imported My race .*some extras may go unused/);
    assert.doesNotMatch(importCard(JSON.stringify(ownCard({cardVersion: '1.0'})), [])[1], /extras/);
});

test('a card with something this version doesn\'t know: the rest is used, the import says so, the card keeps it', async () => {
    const {importCard, loadEntry} = await import('../pages/src/race-cards-live.mjs');
    const items = [{km: 3.5, kind: 'sprint', name: 'Fuego Flats', scored: true, somethingNew: {a: 1}},
                   {km: 5, kind: 'wall', name: 'A new kind'},
                   {km: 7, kind: 'kom', name: 'Needs a feature', needs: ['futureThing']}];
    const [list, msg] = importCard(JSON.stringify(ownCard({items})), []);
    assert.match(msg, /imported My race \(Watopia Flat Route\), 2 items skipped: needs a newer Director Sportif/);
    assert.equal(list[0].items.length, 3, 'all kept, for the mod that can call them');
    const card = await loadEntry(fetchJSON, {id: 'x', card: list[0]});
    assert.deepEqual(card.items.map(i => i.name), ['Fuego Flats'], 'an unknown field is ignored: the sprint stays');
    assert.equal(card.skipped, 2);
    assert.doesNotMatch(importCard(JSON.stringify(ownCard()), [])[1], /skipped/);
});

test('an imported card is used on its route like a shipped one, after a refresh', async () => {
    let imported = [];
    const cards = new RaceCards({fetchJSON, routeName: async () => 'Watopia Flat Route', imported: () => imported});
    const s = edM => ({routeId: 2, eventDistance: edM, eventSubgroupId: 7});
    cards.call(s(3000));
    await settle();
    assert.equal(cards.call(s(3000)), null, 'no card for this route yet');
    imported = [ownCard()];
    cards.refresh();
    cards.call(s(3000));
    await settle();
    const c = cards.call(s(3000), {v: 11});
    assert.equal(c.item.name, 'Fuego Flats');
    assert.ok(Math.abs(c.toM - 500) < 1e-6);
});

test('the card list: shipped entries plus imported cards, each carrying its card', async () => {
    const {cardEntries, loadEntry} = await import('../pages/src/race-cards-live.mjs');
    const list = cardEntries([{id: 'a', name: 'A', route: 'R', file: 'a.json'}], [ownCard()]);
    assert.deepEqual(list.map(e => [e.id, !!e.imported]), [['a', false], ['my-race-2026-11-03', true]]);
    const card = await loadEntry(fetchJSON, list[1]);
    assert.deepEqual(card.items.map(i => i.km), [3.5, 10.3]);
    await assert.rejects(loadEntry(fetchJSON, cardEntries([], [ownCard({items: [{km: 'x', kind: 'sprint', name: 'bad'}]})])[0]), /bad km/);
});

test('the route name from Sauce getRoute: a promise (first look) or the route itself (cached), both find the card', async () => {
    // Sauce's common.mjs getRoute: a promise until the route arrives, then the route object (2026-12-01: .then threw)
    const cache = new Map();
    const getRoute = id => {
        if (!cache.has(id)) cache.set(id, Promise.resolve({id, name: 'Urumaze'}).then(r => (cache.set(id, r), r)));
        return cache.get(id);
    };
    const name = sauceRouteName(getRoute);
    assert.equal(await name(1), 'Urumaze', 'first look: a promise');
    assert.ok(!(cache.get(1) instanceof Promise), 'now cached as the route itself');
    assert.equal(await name(1), 'Urumaze', 'cached: the route itself');
    assert.equal(await sauceRouteName(() => null)(9), null, 'no route');
    const cards = new RaceCards({fetchJSON, routeName: name});
    cards.call({routeId: 1, eventDistance: 7300, eventSubgroupId: 7});
    await settle();
    assert.equal(cards.call({routeId: 1, eventDistance: 7300, eventSubgroupId: 7}, {v: 11})?.item.name, 'Tower Sprint');
});
