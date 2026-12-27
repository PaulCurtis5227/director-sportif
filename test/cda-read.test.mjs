/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The live CdA read (pages/src/cda-read.mjs): the draft ceiling, the power balance, their ± and the merge.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {CdaRead, DRAFT_MIN_N, POWER_MIN_WINDOWS, WINDOW_S} from '../pages/src/cda-read.mjs';
import {RHO, G, DRAFT_MAX, AERO_SOCKS_FACTOR} from '../pages/src/engine/model/index.mjs';

const air = v => 0.5 * RHO * v ** 3;
// a seeded wobble, so the tests don't depend on Math.random
const noise = (i, w) => w * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);

function drafting(r, {cda = 0.28, n = 600, full = 0.7, wt0 = 0} = {}) {
    for (let i = 0; i < n; i++) {
        const v = 11 + (i % 7) * 0.1;
        const share = i % 10 < full * 10 ? DRAFT_MAX : DRAFT_MAX * (0.3 + 0.6 * ((i * 0.618034) % 1));   // partial: anywhere
        r.update({wt: wt0 + i * 1000, v, power: 200, draftW: Math.round(share * cda * air(v)), height: 0, massKg: 80, crr: 0.004});
    }
}

// riding alone over rolling roads: speed and grade swing, power exactly what the model needs (+ offset + noise)
function alone(r, {cda = 0.25, s = 1800, offsetW = 0, noiseW = 8, crr = 0.004, m = 85, wt0 = 0} = {}) {
    let h = 0;
    for (let i = 0; i < s; i++) {
        const v = 11 + 2 * Math.sin(i / 90), vNext = 11 + 2 * Math.sin((i + 1) / 90);
        const grade = 0.01 * Math.cos(i / 90);
        const p = air(v) * cda + crr * m * G * v + m * G * grade * v + m * (vNext - v) * v + offsetW + noise(i, noiseW);
        assert.ok(p > 60, 'pedaling all along');
        r.update({wt: wt0 + i * 1000, v, power: p, draftW: 0, height: h, massKg: m, crr});
        h += grade * v;
    }
}

test('draft: the 90th percentile of the draft share over the ceiling gives CdA, ±0.5% or so', () => {
    const r = new CdaRead();
    drafting(r, {cda: 0.28});
    const d = r.draftRead();
    assert.ok(Math.abs(d.cda - 0.28) / 0.28 < 0.01, d.cda);
    assert.ok(d.sd / d.cda >= 0.005 && d.sd / d.cda < 0.01, d.sd);
});

test('draft: never at the ceiling (partial draft only) or too few states: no read', () => {
    const r = new CdaRead();
    drafting(r, {full: 0});
    assert.equal(r.draftRead(), null);
    const r2 = new CdaRead();
    drafting(r2, {n: DRAFT_MIN_N - 1});
    assert.equal(r2.draftRead(), null);
});

test('power: alone on rolling roads the balance finds CdA within its ±, and the offset', () => {
    const r = new CdaRead();
    alone(r, {cda: 0.25, offsetW: 4});
    const p = r.powerRead();
    assert.ok(p, 'a read');
    assert.ok(p.n >= POWER_MIN_WINDOWS);
    assert.ok(Math.abs(p.cda - 0.25) < 2 * p.sd, `${p.cda} ±${p.sd}`);
    assert.ok(p.sd / p.cda < 0.04, p.sd);
    assert.ok(Math.abs(p.offsetW - 4) < 3, p.offsetW);
});

test('power: drafting, a power-up, pushing into a rider or coasting are left out', () => {
    for (const k of ['draftW', 'powerUp', 'pushing', 'coast']) {
        const r = new CdaRead();
        for (let i = 0; i < 600; i++) {
            const v = 11;
            r.update({wt: i * 1000, v, power: k === 'coast' ? 0 : 250, draftW: k === 'draftW' ? 40 : 0, powerUp: k === 'powerUp',
                      pushing: k === 'pushing', height: 0, massKg: 80, crr: 0.004});
        }
        assert.equal(r.windows.length, 0, k);
    }
});

test('power: too little time alone, no read; a hole in the states ends a window', () => {
    const r = new CdaRead();
    alone(r, {s: WINDOW_S * (POWER_MIN_WINDOWS - 1)});
    assert.equal(r.powerRead(), null);
    const r2 = new CdaRead();
    r2.update({wt: 0, v: 10, power: 200, height: 0, massKg: 80, crr: 0.004});
    r2.update({wt: 10000, v: 10, power: 200, height: 0, massKg: 80, crr: 0.004});
    assert.equal(r2.win, null);
});

test('both: merged by inverse variance, the ± below either; socks taken out for the bare CdA; reset starts over', () => {
    const r = new CdaRead();
    drafting(r, {cda: 0.28});
    alone(r, {cda: 0.28, wt0: 1e6});
    const x = r.read({socks: true});
    assert.equal(x.source, 'both');
    assert.ok(x.sd < Math.min(x.draft.sd, x.power.sd));
    const w1 = 1 / x.draft.sd ** 2, w2 = 1 / x.power.sd ** 2;
    assert.ok(Math.abs(x.cda - (x.draft.cda * w1 + x.power.cda * w2) / (w1 + w2)) < 1e-12);
    assert.ok(Math.abs(x.bare.cda - x.cda / AERO_SOCKS_FACTOR) < 1e-12);
    assert.equal(r.read().bare.cda, r.read().cda);
    r.reset();
    assert.equal(r.read(), null);
});

test('junk states never throw and never read', () => {
    const r = new CdaRead();
    for (const j of [undefined, {}, {wt: 'x'}, {wt: 1, v: NaN}, {wt: 2, v: 10, power: 'a'}, {wt: 3, v: -5, draftW: Infinity},
                     {wt: 4, v: 1e9, power: 1e9, draftW: 1e9, height: 0, massKg: 80, crr: 0.004}]) r.update(j);
    assert.equal(r.read(), null);
});

test('power: braking / bumps (one window in ten losing 40 W more) barely move the read', () => {
    const clean = new CdaRead(), braked = new CdaRead();
    alone(clean, {cda: 0.25});
    alone(braked, {cda: 0.25});
    braked.windows = braked.windows.map((w, i) => (i % 10 === 3 ? {...w, y: w.y + 40} : w));
    const a = clean.powerRead(), b = braked.powerRead();
    assert.ok(Math.abs(b.cda - a.cda) / a.cda < 0.01, `${a.cda} -> ${b.cda}`);
    assert.ok(b.tail > 0.05, b.tail);
});

test('the recording\'s event: rounded, with the bike and why; none without a read', async () => {
    const {cdaRecordOf} = await import('../pages/src/cda-read.mjs');
    assert.equal(cdaRecordOf(null), null);
    const r = new CdaRead();
    drafting(r, {cda: 0.28});
    const e = cdaRecordOf(r.read({socks: true}), {bike: 'halo', wheels: 'deep', why: 'swap'}).cdaRead;
    assert.equal(e.why, 'swap'); assert.equal(e.bike, 'halo'); assert.equal(e.wheels, 'deep'); assert.equal(e.source, 'draft');
    assert.equal(e.cda, Math.round(e.cda * 1e4) / 1e4);
    assert.ok(e.bare > e.cda);
    assert.equal(e.power, null);
    assert.ok(e.draft.n >= DRAFT_MIN_N);
    assert.ok(JSON.stringify(e).length < 300);
});
