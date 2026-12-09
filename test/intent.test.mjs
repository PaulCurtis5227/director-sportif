import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Intent, modeOf, MARKS, MODES, PLANS, ACTIONS} from '../pages/src/intent.mjs';

test('the mode from the event: free ride, group ride, race, TT, TTT; practice race; waiting for the lookup', () => {
    assert.equal(modeOf({}), 'free');
    assert.equal(modeOf({inEvent: true, eventType: 'GROUP_RIDE'}), 'group');
    assert.equal(modeOf({inEvent: true, eventType: null}), 'group', 'a failed lookup: a group ride');
    assert.equal(modeOf({inEvent: true, eventType: 'RACE'}), 'race');
    assert.equal(modeOf({inEvent: true, eventType: 'TIME_TRIAL'}), 'tt');
    assert.equal(modeOf({inEvent: true, eventType: 'TEAM_TIME_TRIAL'}), 'ttt');
    assert.equal(modeOf({inEvent: true, eventType: 'pending'}), null);
    assert.equal(modeOf({practiceRace: true}), 'race');
});

test('a correction of the mode holds until the event changes', () => {
    const it = new Intent();
    assert.equal(it.event(null, 'free', 0).intent.mode, 'free');
    assert.equal(it.event(null, 'free', 1), null, 'nothing new: nothing recorded');
    assert.equal(it.pressMode(2).intent.mode, 'group');
    assert.equal(it.modeSet, 'group');
    for (let i = 0; i < 4; i++) it.pressMode(3);
    assert.equal(it.mode, 'free', 'round to the found one');
    assert.equal(it.modeSet, null);
    it.pressMode(4);
    const c = it.event(77, 'race', 5);
    assert.deepEqual(c, {intent: {why: 'event', mode: 'race', modeAuto: 'race', modeSet: null, plan: null, action: null}});
});

test('a plan stays until another or pressed again; an action is lit for its time', () => {
    const it = new Intent({plan: 'cover'});
    assert.equal(it.plan, 'cover', 'kept from the settings');
    assert.equal(new Intent({plan: 'nonsense'}).plan, null);
    it.pressPlan('front', 0);
    assert.equal(it.plan, 'front');
    it.pressPlan('front', 1);
    assert.equal(it.plan, null);
    assert.equal(it.pressPlan('nope', 1), null);
    assert.equal(it.pressAction('attack', 1000).intent.action, 'attack');
    assert.equal(it.update(60999), null);
    assert.deepEqual(it.update(61000).intent, {why: 'timeout', mode: null, modeAuto: null, modeSet: null, plan: null, action: null});
    it.pressAction('recover', 0);
    it.pressAction('let-go', 1);
    assert.equal(it.action.id, 'let-go', 'one action at a time');
    it.pressAction('let-go', 2);
    assert.equal(it.action, null, 'pressed again: off');
});

test('the lists: unique ids, every action timed; the window and settings carry the drawer', () => {
    for (const list of [MARKS, MODES, PLANS, ACTIONS]) assert.equal(new Set(list.map(x => x[0])).size, list.length);
    assert.ok(MARKS.some(([id]) => id === 'weird'), "'weird' kept: the old Mark's kind, older readers know it");
    for (const a of ACTIONS) assert.ok(a[3] > 0, a[0]);
    const html = fs.readFileSync(new URL('../pages/meters.html', import.meta.url), 'utf8');
    assert.match(html, /<div id="drawer" hidden>/);
    assert.doesNotMatch(html.slice(html.indexOf('id="content"'), html.indexOf('id="drawer"')), /class="(mark|bridge|swap)"/, 'the line keeps the text and Record');
    const settings = fs.readFileSync(new URL('../pages/meters-settings.html', import.meta.url), 'utf8');
    const exp = settings.slice(settings.indexOf('data-id="experimental"'));
    assert.match(exp, /name="markButtons"/);
    assert.match(exp, /name="intentButtons"/);
});

test('the Intent tile: mode, plan, action in one line; a plan from hours ago flagged', async () => {
    const {intentView, PLAN_STALE_H} = await import('../pages/src/intent.mjs');
    const {gridGroups, slotView} = await import('../pages/src/grid-fields.mjs');
    const t = Date.UTC(2026, 11, 8, 18);
    const i = new Intent({plan: 'save', planAt: t - (PLAN_STALE_H + 1) * 3600e3});
    i.event(42, 'race', t);
    assert.deepEqual(intentView(i.state(t), t), {text: 'Race · Save energy?', level: 'warn'});
    i.pressPlan('cover', t);
    i.pressAction('attack', t);
    assert.deepEqual(intentView(i.state(t + 18e3), t + 18e3), {text: 'Race · Cover moves · Attack 42 s', level: ''});
    i.pressMode(t);
    i.pressPlan('cover', t);
    assert.equal(intentView(i.state(t), t).text, 'TT (set) · no plan · Attack 60 s');
    assert.equal(intentView(new Intent({plan: 'front'}).state(t), t).level, 'warn', 'when picked unknown: check it');
    assert.deepEqual(intentView(null), {text: 'off', level: ''});
    // on the Grid
    const field = gridGroups().flatMap(g => g.fields).find(f => f.id === 'ds-intent');
    assert.ok(field);
    const v = slotView(field, {note: false}, {meters: {}, intent: i.state(t)});
    assert.equal(v.key, 'Intent');
    assert.equal(v.value, 'TT (set) · no plan · Attack 60 s');
});

test('the plan check: asked once per event once its mode is known; the lit plan pressed confirms it; yellow until then', async () => {
    const {intentView} = await import('../pages/src/intent.mjs');
    const t = Date.UTC(2026, 11, 8, 18);
    const i = new Intent({plan: 'save', planAt: t - 60e3});   // picked a minute ago, before the event
    i.event(null, 'free', t);
    assert.equal(i.ask(t), null, 'no event: nothing asked');
    i.event(42, null, t + 1e3);   // joined; the event's type still being looked up
    assert.equal(i.ask(t + 1e3), null);
    i.event(42, 'race', t + 2e3);
    const q = i.ask(t + 2e3);
    assert.equal(q.word, 'plan: save energy?');
    assert.equal(q.record.intent.why, 'ask');
    assert.equal(i.ask(t + 3e3), null, 'once per event');
    assert.deepEqual(intentView(i.state(t + 3e3), t + 3e3), {text: 'Race · Save energy?', level: 'warn'});
    assert.equal(i.pressPlan('save', t + 10e3).intent.why, 'confirm');
    assert.equal(i.plan, 'save', 'confirmed, not cleared');
    assert.deepEqual(intentView(i.state(t + 11e3), t + 11e3), {text: 'Race · Save energy', level: ''});
    i.pressPlan('save', t + 12e3);
    assert.equal(i.plan, null, 'pressed again once confirmed: none');
    // the next event: asked again; no plan = "pick your plan"
    i.event(43, 'group', t + 3600e3);
    assert.equal(i.ask(t + 3600e3).word, 'pick your plan');
    // a plan picked in the pen before the ask: nothing to ask
    const j = new Intent();
    j.event(50, null, t);
    j.pressPlan('cover', t + 5e3);
    j.event(50, 'race', t + 6e3);
    assert.equal(j.ask(t + 6e3), null);
});

test('the plan check words are in the phrase table', async () => {
    const {inTable} = await import('../pages/src/i18n.mjs');
    for (const [id, label] of PLANS) assert.ok(inTable(`plan: ${label.toLowerCase()}?`), id);
    assert.ok(inTable('pick your plan'));
});
