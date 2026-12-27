import test from 'node:test';
import assert from 'node:assert/strict';
import {PenSetup, penWork, penText, penAsks, checkedBike, bikeTypeOf, PEN_MIN_S, REPEAT_S, RUN_MAX_S} from '../pages/src/pen-setup.mjs';

const card = {bikes: [{bike: 'R4000 Roller Blade', wheel: null}, {bike: 'Zwift Aero', wheel: 'DT Swiss ARC 1100 DICUT 62'}], kit: {setup: 'Yellow Dino Race'}};

test('what the press runs: the card start and a bike check, minus what the event forces; nothing without the Attendant', () => {
    assert.deepEqual(penWork({gaFresh: true, card}), {check: true, bike: 'R4000 Roller Blade', wheel: null, kit: 'Yellow Dino Race'});
    assert.equal(penWork({gaFresh: false, card}), null);
    assert.deepEqual(penWork({gaFresh: true, card, ev: {jerseyHash: '0x1'}}), {check: true, bike: 'R4000 Roller Blade', wheel: null, kit: null});
    assert.deepEqual(penWork({gaFresh: true, card, ev: {bikeHash: '0x2'}}), {check: false, bike: null, wheel: null, kit: 'Yellow Dino Race'});
    assert.equal(penWork({gaFresh: true, card, ev: {bikeHash: '0x2', jerseyHash: '0x1'}}), null, 'the event forces it all: nothing to run');
    assert.deepEqual(penWork({gaFresh: true, card: null}), {check: true, bike: null, wheel: null, kit: null}, 'no card: still the bike check');
    assert.deepEqual(penWork({gaFresh: true, card: {bikes: 'junk', kit: 7}}), {check: true, bike: null, wheel: null, kit: null});
    assert.equal(penText(penWork({gaFresh: true, card})), 'pen setup: R4000 Roller Blade · Yellow Dino Race');
    assert.equal(penText({check: true, bike: 'Zwift Aero', wheel: 'Zipp 404', kit: null}), 'pen setup: Zwift Aero + Zipp 404');
    assert.equal(penText({check: true, bike: null, kit: null}), 'pen setup: check the bike');
});

test('one pen entry: asked (said again every 30 s) until pressed, running until the Attendant is done, late under 30 s', () => {
    const p = new PenSetup(), work = penWork({gaFresh: true, card}), t0 = 1e6;
    const at = (dt, o = {}) => p.update({sg: 5, inPen: true, work, startMs: t0 + 300000, now: t0 + dt, ...o});
    assert.deepEqual(at(0), {state: 'ask', say: true});
    assert.equal(at(1000).say, false);
    assert.equal(at(REPEAT_S * 1000).say, true);
    const ask = p.press(t0 + 40000);
    assert.deepEqual(ask, {do: 'pen', at: t0 + 40000});
    assert.equal(p.press(t0 + 41000), null, 'once an entry');
    assert.equal(at(42000, {ga: {state: 'busy', setup: null}}).state, 'running');
    assert.equal(at(50000, {ga: {state: 'ready', setup: 'Card start', checked: {at: t0 + 45000}}}).state, 'running', 'the chain still runs');
    assert.equal(at(60000, {ga: {state: 'ready', setup: null, checked: {at: t0 + 45000}}}).state, 'done');
    // out of the pen and back in: asked again
    assert.equal(p.update({sg: 5, inPen: false, now: t0 + 70000}).state, null);
    assert.equal(at(80000).state, 'ask');
    // a stuck Attendant: done after RUN_MAX_S
    p.press(t0 + 90000);
    assert.equal(at(90000 + RUN_MAX_S * 1000 + 1, {ga: {state: 'busy'}}).state, 'done');
    // under PEN_MIN_S to the start, never pressed: no button
    const q = new PenSetup();
    assert.equal(q.update({sg: 6, inPen: true, work, startMs: t0 + (PEN_MIN_S - 1) * 1000, now: t0}).state, 'late');
    assert.equal(q.update({sg: 6, inPen: true, work: null, now: t0}).state, 'none');
});

test('the bike read: only this event, only a real read; its type sets the You tab (road / aero kept)', () => {
    const ga = {checked: {sg: 5, bike: 'Canyon Speedmax CFR TT', type: 'TT', result: 'checked', at: 9}};
    assert.deepEqual(checkedBike(ga, 5), {bike: 'Canyon Speedmax CFR TT', type: 'TT'});
    assert.equal(checkedBike(ga, 6), null);
    assert.equal(checkedBike({checked: {sg: 5, bike: null, result: 'failed'}}, 5), null);
    assert.equal(checkedBike({checked: 'junk'}, 5), null);
    assert.equal(bikeTypeOf('TT', 'road'), 'tt');
    assert.equal(bikeTypeOf('Road', 'tt'), 'road', 'the 12-25 case: a TT setting on a road frame');
    assert.equal(bikeTypeOf('Road', 'aero'), 'aero');
    assert.equal(bikeTypeOf('Gravel', 'road'), 'gravel');
    assert.equal(bikeTypeOf(null, 'tt'), null, 'a halo has no type: unchanged');
});

test('the reminders ask only what was not checked; your own always', () => {
    const list = [{id: 'bike'}, {id: 'wheels'}, {id: 'card'}, {id: 'hr'}, {id: 'jersey'}, {id: 'own-0', own: 'bottles'}];
    const ids = ctx => penAsks(list, ctx).map(x => x.id);
    assert.deepEqual(ids({}), ['bike', 'wheels', 'card', 'hr', 'jersey', 'own-0'], 'nothing known: all asked');
    assert.deepEqual(ids({hr: 92, card: 'Crêpe Escape', checked: {bike: 'R4000'}, wheelKnown: true, kitOn: true}), ['own-0']);
    assert.deepEqual(ids({hr: 0, card: null, checked: {bike: 'R4000'}, wheelKnown: false, jerseyForced: true}), ['wheels', 'card', 'hr', 'own-0']);
});
