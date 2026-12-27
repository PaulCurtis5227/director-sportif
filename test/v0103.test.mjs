/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * v0.103.0: the data object also goes through Sauce (your athlete data), so a Grid in another browser (a phone on
 * Sauce's web server) gets it; recordings leave it out.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildData, dataFromAthlete, SauceFeed, DS_ATHLETE_KEY, SAUCE_STALE_MS, DATA_VERSION} from '../pages/src/ds-data.mjs';
import {CaptureRecorder, DS_DATA_KEY} from '../pages/src/capture.mjs';

const data = ts => ({...buildData({me: {self: true, state: {}}, ds: {groupSize: 6, positionW: 22}}, {now: ts})});

test('the key is the same in the publisher and the recorder', () => {
    assert.equal(DS_DATA_KEY, DS_ATHLETE_KEY);
});

test('dataFromAthlete: only our object, this version', () => {
    const d = data(1000);
    assert.equal(d.v, DATA_VERSION);
    assert.equal(dataFromAthlete({[DS_ATHLETE_KEY]: d}), d);
    assert.equal(dataFromAthlete({[DS_ATHLETE_KEY]: null}), null, 'cleared when the DS window closed');
    assert.equal(dataFromAthlete({[DS_ATHLETE_KEY]: {...d, v: DATA_VERSION + 1}}), null, 'another version');
    assert.equal(dataFromAthlete({[DS_ATHLETE_KEY]: 'junk'}), null);
    assert.equal(dataFromAthlete({}), null);
    assert.equal(dataFromAthlete(null), null);
});

test('SauceFeed: shown while its ts moves, on the display\'s own clock (the PC\'s clock may differ)', () => {
    const feed = new SauceFeed();
    const pcClock = 5_000_000;   // hours apart from the phone's
    assert.ok(feed.update({[DS_ATHLETE_KEY]: data(pcClock)}, 100));
    assert.ok(feed.update({[DS_ATHLETE_KEY]: data(pcClock + 1000)}, 1100));
    // the DS window closed without clearing: Sauce repeats the last object
    assert.ok(feed.update({[DS_ATHLETE_KEY]: data(pcClock + 1000)}, 1100 + SAUCE_STALE_MS - 1));
    assert.equal(feed.update({[DS_ATHLETE_KEY]: data(pcClock + 1000)}, 1100 + SAUCE_STALE_MS), null, 'stale');
    assert.ok(feed.update({[DS_ATHLETE_KEY]: data(pcClock + 9000)}, 1100 + SAUCE_STALE_MS + 1), 'back when it moves');
});

test('recordings leave the object out, and the entry Sauce gave is not changed', () => {
    const rec = new CaptureRecorder({now: 0});
    const me = {self: true, athleteId: 1, state: {speed: 30}, dsSwap: 0, [DS_ATHLETE_KEY]: data(0)};
    rec.tickValues(1000, me, []);
    const line = rec._lines.map(l => (typeof l === 'string' ? JSON.parse(l) : l)).find(l => l && l.me);
    assert.ok(line, 'a tick line');
    assert.equal(line.me[DS_ATHLETE_KEY], undefined, 'not recorded');
    assert.equal(line.me.dsSwap, 0, 'the rest of your entry is');
    assert.ok(me[DS_ATHLETE_KEY], 'Sauce\'s own object untouched');
});
