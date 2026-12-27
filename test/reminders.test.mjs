/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Reminders, reminderList, reminderText, REPEAT_S} from '../pages/src/reminders.mjs';

const on = s => k => s[k];
const list = reminderList(on({reminderBike: true, reminderCard: true, reminderHr: false, reminderOwn: 'bottles\n\n  fan on  '}));

test('the list: switched-on reminders in order, then your own lines', () => {
    assert.deepEqual(list.map(x => x.id), ['bike', 'card', 'own-0', 'own-1']);
    assert.equal(list[3].own, 'fan on');
});

test('the words name what the director knows', () => {
    assert.equal(reminderText({id: 'bike'}, {bike: 'Halo'}), 'bike: Halo?');
    assert.equal(reminderText({id: 'card'}, {card: 'Spinfinity'}), 'race card: Spinfinity?');
    assert.equal(reminderText({id: 'card'}), 'no race card?');
    assert.equal(reminderText({id: 'hr'}, {hr: 92.4}), 'heart rate: 92?');
    assert.equal(reminderText({id: 'hr'}, {hr: 0}), 'no heart rate?');
    assert.equal(reminderText({id: 'own-0', own: 'bottles?'}), 'bottles?');
});

test('in the pen: one at a time, said again every 30 s until Yes; gone at the start', () => {
    const r = new Reminders();
    assert.equal(r.update({sg: 1, inPen: false, list, now: 0}), null, 'not in a pen');
    let x = r.update({sg: 1, inPen: true, list, now: 0});
    assert.equal(x.item.id, 'bike');
    assert.equal(x.say, true);
    assert.equal(x.yesAll, false);
    assert.equal(r.update({sg: 1, inPen: true, list, now: 10_000}).say, false);
    assert.equal(r.update({sg: 1, inPen: true, list, now: REPEAT_S * 1000}).say, true, 'a little annoying');
    r.yes('bike');
    x = r.update({sg: 1, inPen: true, list, now: 31_000});
    assert.equal(x.item.id, 'card');
    assert.equal(x.say, true, 'the next one said at once');
    assert.equal(r.update({sg: 1, inPen: false, list, now: 40_000}), null, 'the start');
});

test('a second entry asks again, with Yes to all once everything was answered before', () => {
    const r = new Reminders();
    r.update({sg: 7, inPen: true, list, now: 0});
    for (const it of list) r.yes(it.id);
    assert.equal(r.update({sg: 7, inPen: true, list, now: 1000}), null, 'all answered');
    r.update({sg: null, inPen: false, list, now: 2000});   // out to warm up
    const x = r.update({sg: 7, inPen: true, list, now: 3000});
    assert.equal(x.item.id, 'bike');
    assert.equal(x.yesAll, true);
    r.yesAll();
    assert.equal(r.update({sg: 7, inPen: true, list, now: 4000}), null);
    assert.equal(r.update({sg: 8, inPen: true, list, now: 5000}).yesAll, false, 'a new event: no Yes to all');
    assert.ok(new Reminders({done: [7]}).update({sg: 7, inPen: true, list}).yesAll, 'kept across a reopen');
});

import {PenStartWatch, ZWIFT_AHEAD_S, JOIN_TICK_S, penCalls, RAMP_WORD} from '../pages/src/join-watch.mjs';

test('the pen: "start in 10 seconds" once, on Zwift\'s countdown; not outside the pen or once started', () => {
    const w = new PenStartWatch(), start = 100_000, lead = ZWIFT_AHEAD_S + 1 + JOIN_TICK_S;
    assert.equal(w.update({now: start - 30_000, sg: 5, inPen: true, startMs: start, leadS: 1}), null);
    const x = w.update({now: start - (10 + lead) * 1000, sg: 5, inPen: true, startMs: start, leadS: 1});
    assert.equal(x.word, 'start in 10 seconds');
    assert.equal(w.update({now: start - (10 + lead - 2) * 1000, sg: 5, inPen: true, startMs: start, leadS: 1}).word, 'start in 10 seconds', 'held');
    assert.equal(w.update({now: start - (5 + lead) * 1000, sg: 5, inPen: true, startMs: start, leadS: 1}).word, RAMP_WORD, 'then ramp up power at 5');
    assert.equal(w.update({now: start + 9000, sg: 5, inPen: true, startMs: start, leadS: 1}), null, 'once');
    assert.equal(new PenStartWatch().update({now: start - 12_000, sg: 5, inPen: false, startMs: start}), null, 'not in the pen');
    assert.equal(new PenStartWatch().update({now: start - 12_000, sg: 5, inPen: true, startMs: null}), null, 'start not known');
    assert.equal(new PenStartWatch().update({now: start + 5000, sg: 5, inPen: true, startMs: start}), null, 'opened after the start');
});

test('the pen calls from your settings: start at your seconds (0 = off), ramp up power at 5', () => {
    assert.deepEqual(penCalls().map(c => c.word), ['start in 10 seconds', 'ramp up power']);
    assert.deepEqual(penCalls({startS: 20, ramp: false}).map(c => c.word), ['start in 20 seconds']);
    assert.deepEqual(penCalls({startS: 0}).map(c => c.word), ['ramp up power']);
    assert.deepEqual(penCalls({startS: '', ramp: false}), []);
    assert.deepEqual(penCalls({startS: 5}).map(c => c.word), ['start in 5 seconds'], 'one call at 5 s, not two');
    assert.deepEqual(penCalls({startS: 999}).map(c => c.at), [60, 5]);
    const w = new PenStartWatch(), start = 100_000;
    const x = w.update({now: start - 3000, sg: 9, inPen: true, startMs: start, calls: penCalls({startS: 30})});
    assert.equal(x.word, RAMP_WORD, 'opened late: only the latest due, not both one after another');
    assert.equal(w.update({now: start - 2000, sg: 9, inPen: true, startMs: start, calls: penCalls({startS: 30})}).word, RAMP_WORD);
});

test('the bike and wheels reminders carry their setting to pick from; the others none', async () => {
    const {PICK_SETTING, PICK_WORDS} = await import('../pages/src/reminders.mjs');
    const {PHRASES} = await import('../pages/src/i18n.mjs');
    assert.equal(PICK_SETTING.bike, 'bike');
    assert.equal(PICK_SETTING.wheels, 'wheels');
    for (const id of ['card', 'hr', 'jersey', 'own-0']) assert.equal(PICK_SETTING[id], undefined, id);
    assert.ok(PHRASES.some(p => p.en === PICK_WORDS || p.text === PICK_WORDS || Object.values(p).includes(PICK_WORDS)), 'the words are a phrase');
});
