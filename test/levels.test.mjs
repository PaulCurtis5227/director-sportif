/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * PLAN §31 step 3: the position level and the power level (levels.mjs), and their meters in the data object.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {positionLevel, freeLevel, PowerLevel, gradeAlong, LEVEL} from '../pages/src/levels.mjs';
import {MeterEngine} from '../pages/src/meter-engine.mjs';
import {buildData, VOCAB} from '../pages/src/ds-data.mjs';

const at = (wheelGapM, sideM = 0) => ({gap: wheelGapM + LEVEL.bikeM, sideM});

test('position level: you against the seat (wheel gap 3 m in line), the rings, the box', () => {
    assert.deepEqual(positionLevel(at(3)), {sideM: 0, alongM: 0, ring: 'inner', boxed: false});
    const close = positionLevel(at(1), {boxShare: 0.9});
    assert.equal(close.alongM, 2, 'forward = closer than the seat');
    assert.equal(close.ring, 'outer');
    assert.equal(close.boxed, true);
    assert.equal(positionLevel(at(3, 0.5)).ring, 'inner');
    assert.equal(positionLevel(at(3, 1.2)).ring, 'outer', 'level with the seat the outer ring is wide');
    assert.equal(positionLevel(at(6, 1.2)).ring, 'outside', 'further back it is not');
    assert.equal(positionLevel(at(8)).ring, 'outer');
    assert.equal(positionLevel(at(9)).ring, 'outside', 'past the danger line');
    assert.equal(positionLevel(at(9)).alongM, -6);
    assert.equal(positionLevel(null), null);
    assert.equal(positionLevel({gap: NaN}), null);
});

// one tick: you at 40 km/h (unless v), the wheel `gapM` ahead (wheel gap) going `dv` m/s faster than you
const V = 40 / 3.6;
function tick(pl, k, {gapM = 3, dv = 0, power = 200, v = V, wheelId = 2, others = [], lat = 0, gradeAt = null}) {
    return pl.update({wt: 100000 + k * 1000, v, power, massKg: 85, lat, wheelId, gradeAt, ftpW: 234, pMaxW: null, frcLeftJ: 16000,
                      riders: [{id: 2, x: gapM + 1.5, v: v + dv, lat: 0}, ...others]});
}

test('power level: on the seat at the wheel\'s speed, nothing to change', () => {
    const pl = new PowerLevel();
    let r;
    for (let k = 0; k < 4; k++) r = tick(pl, k, {});
    assert.equal(r.diffW, 0);
    assert.equal(r.word, null);
    assert.equal(r.danger, false);
    assert.ok(Math.abs(r.targetW - 200) < 20);
});

test('power level: crowding asks for a slow drift back; under it, coast', () => {
    const pl = new PowerLevel();
    let r;
    for (let k = 0; k < 4; k++) r = tick(pl, k, {gapM: 1});
    assert.ok(r.diffW <= -50 && r.diffW >= -90, `drift back 0.75 km/h: ${r.diffW}`);
    assert.equal(r.word, null);
    const easy = new PowerLevel();
    for (let k = 0; k < 4; k++) r = tick(easy, k, {gapM: 1, power: 40});
    assert.equal(r.targetW, 0);
    assert.equal(r.word, 'coast');
});

test('power level: a gap growing past the danger line asks for a jump; low FRC never above FTP', () => {
    const pl = new PowerLevel();
    let r;
    for (let k = 0; k < 4; k++) r = tick(pl, k, {gapM: 7 + k * 0.5, dv: 1});
    assert.equal(r.danger, true);
    assert.equal(r.word, 'jump');
    assert.ok(r.targetW > 0.5 * 4.5 * 234, `over the jump line: ${r.targetW}`);
    const full = r.targetW;
    const low = new PowerLevel();
    for (let k = 0; k < 4; k++) {
        r = low.update({wt: 100000 + k * 1000, v: V, power: 200, massKg: 85, wheelId: 2, ftpW: 234, frcLeftJ: 2000,
                        riders: [{id: 2, x: 7 + k * 0.5 + 1.5, v: V + 1, lat: 0}]});
    }
    // the FRC brake: no more than holding the wheel's speed (above FTP while it pulls away), no jump
    const holdW = 200 + 85 * V * (1 / 3);
    assert.ok(r.targetW <= holdW + 5 && r.targetW < full, `the FRC brake: ${r.targetW} (hold ${holdW.toFixed(0)}, full FRC ${full})`);
    // the jump line: the higher of a % of Pmax and FTP
    // the wheel 0.3 m/s faster on the seat: ~290 W asked, over FTP
    const ask = pMaxW => {
        const pl2 = new PowerLevel();
        let x;
        for (let k = 0; k < 4; k++) {
            x = pl2.update({wt: 100000 + k * 1000, v: V, power: 200, massKg: 85, wheelId: 2, ftpW: 234, pMaxW, frcLeftJ: 16000,
                            riders: [{id: 2, x: 4.5, v: V + 0.3, lat: 0}]});
        }
        return x;
    };
    assert.equal(ask(null).word, null, 'Pmax 4.5 × FTP: the line is ~527 W');
    assert.equal(ask(350).word, 'jump', 'Pmax 350 W: half is under FTP, so the line is FTP');
});

test('power level: your own wheel change (you came past the old wheel) is no gap to chase', () => {
    const run = mine => {
        const pl = new PowerLevel();
        tick(pl, 0, {gapM: 0.8, others: [{id: 3, x: 10.5, v: V, lat: 0}]});
        tick(pl, 1, {gapM: 0.5, others: [{id: 3, x: 10.5, v: V, lat: 0}]});
        // the old wheel (2) now beside you: the new wheel is 3, 9 m up (wheel gap: past the danger line)
        return pl.update({wt: 102000, v: V, power: 200, massKg: 85, wheelId: 3, ftpW: 234, frcLeftJ: 16000,
                          riders: [{id: 2, x: mine ? 0.2 : 2, v: V, lat: mine ? 0 : 1.2}, {id: 3, x: 10.5, v: V, lat: 0}]});
    };
    const passed = run(true);
    assert.equal(passed.danger, false, 'your move: the new gap is no danger');
    assert.notEqual(passed.word, 'jump');
    assert.ok(passed.targetW <= 234 + 1, 'the gentle zone: never above FTP');
    assert.equal(run(false).danger, true, 'the wheel moving off your line: a real gap');
});

test('power level: a climb ahead is seen coming', () => {
    const flat = new PowerLevel(), hill = new PowerLevel();
    const climb = d => (d > 20 ? 0.06 : 0);
    let a, b;
    for (let k = 0; k < 4; k++) {
        a = tick(flat, k, {power: 150});
        b = tick(hill, k, {power: 150, gradeAt: climb});
    }
    // on the seat the gentle zone's cap holds it to FTP (or what holding the wheel takes)
    assert.ok(b.targetW > a.targetW + 50 && b.targetW <= 234 + 1, `${b.targetW} vs ${a.targetW}`);
    const g = gradeAlong([{d: 0, alt: 100}, {d: 100, alt: 100}, {d: 200, alt: 110}]);
    assert.ok(Math.abs(g(50)) < 1e-9);
    assert.ok(Math.abs(g(150) - 0.1) < 1e-9);
    assert.equal(gradeAlong([{d: 0}, {d: 10}]), null, 'no altitudes, no grade');
});

// a steady group on the flat (meters.test.mjs groupRide): you behind the wheel at wheel gap gapM - 1.5
function groupRide(engine, {seconds, n = 5, gapM = 4.5, kmh = 40, meIndex = 2, t0 = 100000, sg = undefined, myDraft = 60}) {
    let r;
    for (let k = 0; k < seconds; k++) {
        const wt = t0 + k * 1000, all = [];
        for (let i = 0; i < n; i++) {
            const ahead = (meIndex - i) * gapM;
            all.push({athleteId: i + 1, self: i === meIndex, watching: i === meIndex, gapDistance: -ahead, athlete: {height: 183, weight: 75},
                      state: {worldTime: wt, speed: kmh, courseId: 6, roadId: 5, roadTime: 505000, reverse: false, roadPosition: 0,
                              power: 220, altitude: 100, grade: 0, draft: i === 0 ? 0 : i === meIndex ? myDraft : 60, x: kmh / 3.6 * wt / 10 + ahead * 100, y: 0,
                              ...(sg ? {eventSubgroupId: sg} : {})}});
        }
        r = engine.update(all);
    }
    return r;
}

test('the engine and the data object: level and powerLevel on a wheel, blank alone', () => {
    const e = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000})});
    const r = groupRide(e, {seconds: 5});
    assert.equal(r.ds.level.ring, 'inner');
    assert.ok(Math.abs(r.ds.level.alongM) < 0.05);
    assert.ok(r.ds.powerLevel && Number.isFinite(r.ds.powerLevel.diffW));
    const d = buildData(r);
    assert.equal(d.meters.level.state, 'inner');
    assert.equal(d.meters.level.level, 'good');
    assert.equal(d.meters.powerLevel.state, 'ok');
    assert.ok('targetW' in d.meters.powerLevel);
    const alone = buildData({me: {self: true, state: {}}, ds: {groupSize: 1}});
    assert.equal(alone.meters.level.value, null);
    assert.equal(alone.meters.level.state, 'alone');
    assert.equal(alone.meters.powerLevel.state, 'alone');
    for (const k of ['level', 'powerLevel']) assert.ok(VOCAB[k], `${k} has words`);
});

test('position level with no wheel: nothing to lose, so where you are, or the inside of a bend', () => {
    assert.deepEqual(freeLevel(null), {sideM: 0, alongM: 0, ring: 'inner', boxed: false, free: true, bend: false});
    // a right bend's seat 2 m to your right: you are left of it, off the inner ring
    const right = freeLevel(-2);
    assert.equal(right.sideM, -2);
    assert.equal(right.ring, 'outer');
    assert.equal(freeLevel(-0.3).ring, 'inner', 'nearly on the line');
    assert.equal(positionLevel(at(3, -1.5), {bend: true}).bend, true);
    assert.equal('bend' in positionLevel(at(3)), false);
});

test('the engine alone: the level shows (free), the power level does not', () => {
    const e = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000})});
    const r = groupRide(e, {seconds: 40, n: 1, meIndex: 0});
    assert.ok(r.ds.level, 'shown alone');
    assert.equal(r.ds.level.free, true);
    assert.equal(r.ds.level.ring, 'inner');
    const d = buildData(r);
    assert.equal(d.meters.level.state, 'free');
    assert.equal(d.meters.level.level, 'good');
    assert.equal(d.meters.powerLevel.value, null);
});

// v0.77.1 (2026-12-03 free ride, riding easy on purpose: 36 "split" said in an hour): a split only in a race
test('split: the bunch leaving you is a split in a race, never on a free ride or a group ride', () => {
    const ride = raceFor => {
        const e = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000}), raceFor: () => raceFor});
        let splits = 0, x = 0;
        for (let k = 0; k < 60; k++) {
            const wt = 100000 + k * 1000, all = [];
            if (k >= 10) x += 1.2;   // the five ahead ride 4.3 km/h faster from 10 s on, you at 150 W
            for (let i = 0; i < 6; i++) {
                const ahead = i === 5 ? 0 : (5 - i) * 3 + x, kmh = i === 5 || k < 10 ? 36 : 36 + 4.3;
                all.push({athleteId: i + 1, self: i === 5, watching: i === 5, gapDistance: -ahead, athlete: {height: 183, weight: 75},
                          state: {worldTime: wt, speed: kmh, courseId: 6, roadId: 5, roadTime: 505000, reverse: false, roadPosition: 90 * 113513,
                                  power: i === 5 ? 150 : 330, altitude: 100, grade: 0, draft: 40, x: 36 / 3.6 * wt / 10 + ahead * 100, y: 0}});
            }
            if (e.update(all)?.ds?.split) splits++;
        }
        return splits;
    };
    assert.ok(ride(true) > 0, 'a race: the split is seen');
    assert.equal(ride(false), 0, 'not a race: none');
    assert.equal(ride(null), 0, 'not known yet: none');
});

// v0.77.1 (2026-12-03: "a position arrow point left when pinned left"): within 0.3 m of a rail the level never asks you
// further toward it, though your wheel rides closer to it
test('the level: on the rail, the seat is not further out than you', () => {
    const run = mePos => {
        const e = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000})});
        let r;
        for (let k = 0; k < 8; k++) {
            const wt = 100000 + k * 1000, all = [];
            for (let i = 0; i < 5; i++) {
                const ahead = (2 - i) * 4.5, pos = i === 2 ? mePos : i === 1 ? 88.05 : 90;   // your wheel (2) hugs the left rail
                all.push({athleteId: i + 1, self: i === 2, watching: i === 2, gapDistance: -ahead, athlete: {height: 183, weight: 75},
                          state: {worldTime: wt, speed: 40, courseId: 6, roadId: 5, roadTime: 505000, roadCompletion: 505000, reverse: false, roadPosition: pos * 113513,
                                  power: 220, altitude: 100, grade: 0, draft: i === 0 ? 0 : 60, x: 40 / 3.6 * wt / 10 + ahead * 100, y: 0}});
            }
            r = e.update(all);
        }
        return r.ds.level;
    };
    assert.equal(run(88.3).sideM, 0, '0.25 m off the rail: not "go left"');
    assert.ok(Math.abs(run(88.6).sideM - 0.55) < 0.01, 'further in: the wheel\'s line, as before');
});

test('still turning (v0.79.0): Zwift\'s heading falling = a right turn; a straight road or a slow drift is no turn', async () => {
    const {MeterEngine, TURN_NOW_DEG_S} = await import('../pages/src/meter-engine.mjs');
    const e = new MeterEngine();
    const at = (t, h) => e.turningNow({worldTime: 1e9 + t * 1000, heading: h});
    assert.equal(at(0, 100), null, 'one heading: no turn yet');
    at(1, 90);
    assert.equal(at(2, 80), 'right', 'heading falling 10°/s: turning right');
    const f = new MeterEngine();
    for (let t = 0; t <= 3; t++) f.turningNow({worldTime: 1e9 + t * 1000, heading: (355 + t * 10) % 360});
    assert.equal(f.turningNow({worldTime: 1e9 + 4000, heading: 35}), 'left', 'rising through 360: left');
    const g = new MeterEngine();
    for (let t = 0; t <= 3; t++) g.turningNow({worldTime: 1e9 + t * 1000, heading: 50 + t * (TURN_NOW_DEG_S / 2)});
    assert.equal(g.turningNow({worldTime: 1e9 + 4000, heading: 50 + 4 * TURN_NOW_DEG_S / 2}), null, 'a slow drift: straight');
});

test('a TT bike setting while you draft: not a time trial (2026-12-25 Crêpe Escape); with no draft it is', async () => {
    const {riderModel} = await import('../pages/src/engine/model/index.mjs');
    const ttModel = me => riderModel({athlete: me.athlete, bike: 'tt'});
    const drafting = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000}), raceFor: () => true, modelFor: ttModel});
    assert.equal(groupRide(drafting, {seconds: 20}).ds.timeTrial, false, 'drafting 60 W: a road race whatever the setting');
    const front = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000}), raceFor: () => true, modelFor: ttModel});
    assert.equal(groupRide(front, {seconds: 5, meIndex: 0}).ds.timeTrial, true, 'no draft seen: the TT bike counts');
    const road = new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000}), raceFor: () => true});
    assert.equal(groupRide(road, {seconds: 20}).ds.timeTrial, false);
});

test('a pen-read bike of no type (a halo): the TT setting waits; the start tells (draft = road, none = TT)', async () => {
    const {riderModel} = await import('../pages/src/engine/model/index.mjs');
    const ttModel = me => riderModel({athlete: me.athlete, bike: 'tt'});
    const mk = ({ttFor = () => null, noDraftFor = () => null} = {}) => new MeterEngine({fitnessFor: () => ({ftpW: 234, frcJ: 16000}), raceFor: () => true, modelFor: ttModel, ttFor, noDraftFor});
    // at the front, no draft yet: the TT setting would count, but the bike is unknown
    const front = mk();
    front.bikeUnknown = {sg: 7, bike: 'Halo: R4000'};
    assert.equal(groupRide(front, {seconds: 5, meIndex: 0, sg: 7}).ds.timeTrial, false, 'unknown: not a TT yet');
    assert.equal(front.bikeFound, undefined);
    // on a wheel with draft: it drafts, so road
    const halo = mk();
    halo.bikeUnknown = {sg: 7, bike: 'Halo: R4000'};
    groupRide(halo, {seconds: 3, sg: 7});
    assert.equal(halo.bikeFound.bike, 'road');
    assert.equal(halo.bikeUnknown, null);
    // on a wheel, no draft for 10 s+: a TT bike
    const tt = mk();
    tt.bikeUnknown = {sg: 7, bike: 'Halo: Espada'};
    const r = groupRide(tt, {seconds: 15, sg: 7, myDraft: 0});
    assert.equal(tt.bikeFound && tt.bikeFound.bike, 'tt');
    assert.equal(r.ds.timeTrial, true);
    // a TT event by type (or your mode) still tells: no draft on a wheel there = a TT bike
    const tte = mk({ttFor: () => true});
    tte.bikeUnknown = {sg: 7, bike: 'Halo: Espada'};
    groupRide(tte, {seconds: 15, sg: 7, myDraft: 0});
    assert.equal(tte.bikeFound && tte.bikeFound.bike, 'tt');
    // the no-drafting rule: no draft for anyone, so it tells nothing about the bike
    const nd = mk({ttFor: () => true, noDraftFor: () => true});
    nd.bikeUnknown = {sg: 7, bike: 'Halo: R4000'};
    groupRide(nd, {seconds: 15, sg: 7, myDraft: 0});
    assert.equal(nd.bikeFound, undefined);
    // another event: forgotten
    const other = mk();
    other.bikeUnknown = {sg: 7, bike: 'Halo: R4000'};
    groupRide(other, {seconds: 2, sg: 8, meIndex: 0});
    assert.equal(other.bikeUnknown, null);
});
