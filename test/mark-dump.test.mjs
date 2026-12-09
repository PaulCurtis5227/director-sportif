import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MarkBuffer, dumpText, dumpName, safeSettings, logText, BEFORE_S, AFTER_S, PENDING_MAX} from '../pages/src/mark-dump.mjs';
import {readCapture} from '../pages/src/capture.mjs';

const T0 = Date.UTC(2026, 11, 7, 18, 0, 0);
const rider = (id, i, extra = {}) => ({athleteId: id, athlete: {weight: 70, height: 180, sanitizedFullname: `Rider ${id}`},
    gapDistance: 10 + id, state: {worldTime: 1000 + i, roadId: 5, reverse: false, roadCompletion: 500000 + i, roadPosition: 0,
                                  speed: 40, draft: 50, activePowerUp: 0, power: 250, x: 100 * i, y: 0, heartrate: 150, ...extra}});
const self = i => ({self: true, athleteId: 1, athlete: {sanitizedFullname: 'Me'}, state: {speed: 40 + i, power: 200 + i}});
const tickAt = (buf, s, list) => buf.tick(T0 + s * 1000, list ?? [self(s), rider(7, s), rider(8, s)], s % 10 === 0 ? {id: 'move-up', state: 'now', in: null} : null);

test('the buffer keeps the last minute, recording or not', () => {
    const buf = new MarkBuffer();
    for (let s = 0; s <= 100; s++) tickAt(buf, s);
    assert.equal(buf.ticks[0].t, T0 + (100 - BEFORE_S) * 1000);
    assert.equal(buf.ticks.length, BEFORE_S + 1);
});

test('a press: the minute before, 15 s after, the state; a capture file every reader opens', () => {
    const buf = new MarkBuffer();
    for (let s = 0; s <= 70; s++) tickAt(buf, s);
    buf.note(T0 + 65000, 'warn', 'route lookup slow');
    buf.note(T0 + 1000, 'error', 'too old: before the minute');
    const d = buf.press(T0 + 70000, 'wrong-call', {version: '0.83.0', settings: safeSettings({bike: 'tarmac', obsPassword: 'x'}),
                                                    intent: {mode: 'race', plan: 'save', action: null}});
    let done = [];
    for (let s = 71; s <= 90 && !done.length; s++) done = tickAt(buf, s);
    assert.equal(done.length, 1);
    assert.equal(done[0], d);
    assert.equal(buf.pending.length, 0);
    const cap = readCapture(dumpText(d));
    assert.equal(cap.meta.dump.kind, 'wrong-call');
    assert.equal(cap.meta.dump.beforeS, 60);
    assert.equal(cap.meta.dump.afterS, AFTER_S);
    assert.equal(cap.meta.dump.complete, true);
    assert.equal(cap.meta.version, '0.83.0');
    assert.deepEqual(cap.meta.dump.settings, {bike: 'tarmac'}, 'no password');
    assert.deepEqual(cap.meta.dump.intent, {mode: 'race', plan: 'save', action: null});
    assert.deepEqual(cap.meta.dump.log.map(x => x.text), ['route lookup slow']);
    assert.deepEqual(cap.marks, [{t: T0 + 70000, mark: 'wrong-call'}]);
    assert.equal(cap.ticks.length, 61 + AFTER_S);
    // read on its own: the first tick has every value (not "unchanged since a row this file doesn't have")
    const r0 = cap.ticks[0].riders;
    assert.equal(r0.length, 2);
    assert.equal(r0[0].roadCompletion, 500000 + 10);
    assert.equal(r0[0].weight, 70);
    assert.equal(cap.ticks.at(-1).riders[0].roadCompletion, 500000 + 85);
    assert.equal(cap.ticks[0].me.state.speed, 50, 'your own entry kept');
    assert.ok(cap.ticks.some(x => x.call), 'the calls');
    const text = dumpText(d);
    assert.doesNotMatch(text, /Rider 7|"athleteId":7|heartrate":150/, "others: no names, ids or heart rate");
});

test('a snapshot is a copy: Sauce changing its object later does not reach back', () => {
    const buf = new MarkBuffer();
    const me = self(0);
    buf.tick(T0, [me]);
    me.state.speed = 999;
    assert.equal(buf.ticks[0].me.state.speed, 40);
});

test('flush: what is still collecting, finished now and marked incomplete; too many at once are dropped', () => {
    const buf = new MarkBuffer();
    for (let s = 0; s <= 5; s++) tickAt(buf, s);
    for (let i = 0; i < PENDING_MAX; i++) assert.ok(buf.press(T0 + 5000 + i, 'other', {}));
    assert.equal(buf.press(T0 + 5100, 'other', {}), null);
    const out = buf.flush();
    assert.equal(out.length, PENDING_MAX);
    const cap = readCapture(dumpText(out[0]));
    assert.equal(cap.meta.dump.complete, true, 'finished by the flush');
    assert.equal(cap.meta.dump.afterS, 0);
    assert.equal(cap.marks.length, 1);
    const empty = new MarkBuffer().press(T0, 'weird', {});
    assert.equal(readCapture(dumpText(empty)).marks.length, 1, 'a press before any tick still writes a file');
});

test('settings: never a password, address or account; the file name; log text', () => {
    assert.deepEqual(safeSettings({bike: 'x', obsUrl: 'ws://1', obsPassword: 'p', caffecterSite: 's', linkName: 'n',
                                   apiToken: 't', myEmail: 'e', callLeadS: 1}), {bike: 'x', callLeadS: 1});
    assert.deepEqual(safeSettings(null), {});
    assert.match(dumpName({at: T0, kind: 'bend'}), /^ds-mark-bend-2026-12-0\d_\d\d-\d\d-\d\d$/);
    assert.equal(logText(['a', 1, {b: 2}]), 'a 1 {"b":2}');
    assert.match(logText([new Error('boom')]), /^Error: boom/);
    assert.equal(logText(['x'.repeat(600)]).length, 500);
});
