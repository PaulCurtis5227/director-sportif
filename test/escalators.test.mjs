import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findEscalators, escalatorsAsRidden, NEW_YORK_COURSE} from '../pages/src/engine/model/escalators.mjs';
import {pacingCue} from '../pages/src/engine/pacing-cue.mjs';
import {featherCue} from '../pages/src/engine/powerup-cue.mjs';
import {withSpeeds} from '../pages/src/route-ahead.mjs';

// flat, then a Spinfinity escalator (2026-12-08 race, 5 m trace: 6713–6786 m, +14.7 m), then flat again
function road({escalator = true} = {}) {
    const pts = [];
    for (let d = 0; d <= 1500; d += 5) {
        const on = Math.min(Math.max(d - 400, 0), 75);
        pts.push({d, alt: 50 + (escalator ? on * 0.196 : 0)});
    }
    return pts;
}
const opts = {vFlat: 11, power: 250, massKg: 86, cda: 0.28, crr: 0.004, bodyKg: 78, vNow: 11};

test('a New York escalator is found and rides as a 3% rise; the road after it keeps its own shape', () => {
    const pts = road();
    const [e] = findEscalators(pts, NEW_YORK_COURSE);
    assert.equal(e.fromM, 400);
    assert.equal(e.toM, 475);
    assert.ok(Math.abs(e.gainM - 14.7) < 0.1);
    const r = escalatorsAsRidden(pts, NEW_YORK_COURSE);
    const at = d => r.find(p => p.d === d).alt;
    assert.ok(Math.abs(at(475) - at(400) - 0.03 * 75) < 0.01);
    assert.ok(Math.abs(at(1500) - at(475)) < 1e-9, 'flat after it stays flat');
    assert.equal(escalatorsAsRidden(pts, 6), pts, 'only in New York (another course: untouched)');
    assert.deepEqual(findEscalators(road({escalator: false}), NEW_YORK_COURSE), []);
});

test('2026-12-08 Spinfinity: no "steep" countdown and no feather for an escalator', () => {
    const raw = withSpeeds(road(), opts), ridden = withSpeeds(escalatorsAsRidden(road(), NEW_YORK_COURSE), opts);
    assert.equal(pacingCue({profile: raw, v: 11, grade: 0}).state, 'ready', 'the bug: the raw profile looks like a wall');
    assert.notEqual(pacingCue({profile: ridden, v: 11, grade: 0}).state, 'ready');
    const f = p => featherCue({held: 'LIGHTNESS', profile: p, v: 11, grade: 0});
    assert.ok(f(raw) && f(raw).state, 'the raw profile draws a feather');
    assert.ok(!f(ridden) || !f(ridden).state || f(ridden).state === 'none', JSON.stringify(f(ridden)));
});
