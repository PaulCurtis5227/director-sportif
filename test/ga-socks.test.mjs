/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Aero socks from the Garage Attendant's read of the socks you wear (pages/src/ga-socks.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {aeroSocksOf, aeroSocksNow} from '../pages/src/ga-socks.mjs';

test('Aero Lightning Socks are aero; the basic Lightning Socks (for show) and other socks are not', () => {
    assert.equal(aeroSocksOf({wearing: {SOCKS: 'Aero Lightning Socks'}}), true);
    assert.equal(aeroSocksOf({wearing: {SOCKS: 'Lightning Socks'}}), false);
    assert.equal(aeroSocksOf({wearing: {SOCKS: 'Confetti'}}), false);
    assert.equal(aeroSocksOf({wearing: {SOCKS: ''}}), false, 'none');
});

test('not read: your checkbox decides; read: the Garage Attendant does', () => {
    for (const j of [null, undefined, 'x', {}, {wearing: null}, {wearing: {JERSEY: 'X'}}, {wearing: {SOCKS: null}}, {wearing: {SOCKS: 5}}]) {
        assert.equal(aeroSocksOf(j), null);
        assert.equal(aeroSocksNow(j, true), true);
        assert.equal(aeroSocksNow(j, false), false);
    }
    assert.equal(aeroSocksNow({wearing: {SOCKS: 'Confetti'}}, true), false);
    assert.equal(aeroSocksNow({wearing: {SOCKS: 'Aero Lightning Socks'}}, false), true);
});
