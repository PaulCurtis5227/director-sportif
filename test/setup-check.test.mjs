/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {missingSetup, guessesOf, setupText, setupTab} from '../pages/src/setup-check.mjs';

test('FRC and max power unset are named with what we guess (the user, 2026-12-13: "I had no idea it was missing")', () => {
    const m = missingSetup({myFtpW: null, myFrcKJ: null, myPmaxW: null}, {zwiftFtpW: 244});
    assert.deepEqual(m.map(x => x.key), ['myFrcKJ', 'myPmaxW'], 'FTP comes from Zwift');
    assert.match(setupText(m), /guess 15 kJ/);
    assert.match(setupText(m), /4\.5 × FTP/);
});

test('set values, empty strings and no Zwift FTP', () => {
    assert.deepEqual(missingSetup({myFtpW: 236, myFrcKJ: 16, myPmaxW: 1050}), []);
    assert.deepEqual(guessesOf({myFtpW: '', myFrcKJ: '', myPmaxW: 1050}, {zwiftFtpW: null}), ['ftp', 'frc']);
    assert.equal(setupText([]), '');
});

test('swap bike: missing while the Swap button is on, or once a Stream Deck swap came in (12-12: there and back traded nothing)', () => {
    const fit = {myFtpW: 240, myFrcKJ: 16, myPmaxW: 1050};
    assert.deepEqual(missingSetup({...fit, swapBike: ''}), [], 'no Swap button, no deck signal: nothing to say');
    const deck = missingSetup({...fit, swapBike: ''}, {deckSwap: true});
    assert.deepEqual(deck.map(m => [m.key, m.tab]), [['swapBike', 'calls']]);
    assert.match(setupText(deck), /^Set in the Calls tab: .*Stream Deck/);
    assert.equal(setupTab(deck), 'calls');
    assert.equal(missingSetup({...fit, swapButton: true}).length, 1);
    assert.equal(missingSetup({...fit, swapButton: true, swapBike: 'gone'}, {bikeIds: ['p74']}).length, 1, 'a bike no longer in the list');
    assert.deepEqual(missingSetup({...fit, swapButton: true, swapBike: 'p74'}, {bikeIds: ['p74'], deckSwap: true}), []);
    const both = missingSetup({myFtpW: 240, myPmaxW: 1050, swapButton: true});
    assert.match(setupText(both), /^Set in the You tab: FRC.*\. Set in the Calls tab: Swap to/);
    assert.equal(setupTab(both), 'you');
    assert.deepEqual(guessesOf({...fit, swapButton: true}), ['swapBike']);
});
