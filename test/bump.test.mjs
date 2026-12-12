import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BumpWatch, UNIT_PER_M, BUMP_SHOW_W} from '../pages/src/bump.mjs';

// one second at 40 km/h on the flat: steadyW is what it needs; extra = watts beyond it; lateral m/s across the road
function ride(b, secs, {steer = false, extra = 0, lateral = 0, startWt = 0, rp0 = 10_000_000} = {}) {
    let r = null;
    for (let i = 0; i < secs; i++) {
        r = b.update({wt: startWt + i * 1000, roadId: 1, roadPosition: rp0 + lateral * i * UNIT_PER_M, steer, power: 250 + extra,
                      v: 40 / 3.6, height: 10, massKg: 86, steadyW: 250});
    }
    return r;
}

test('2026-12-08 red shield: steering without moving across the road, the extra watts are bumping', () => {
    const b = new BumpWatch();
    ride(b, 90);                                            // your usual balance: 0
    const r = ride(b, 10, {steer: true, extra: 120, startWt: 90_000});
    assert.ok(Math.abs(r.w - 120) < 1, String(r.w));
    assert.equal(r.state, 'contact');
    assert.ok(Math.abs(r.kj - 1.2) < 0.15, String(r.kj));  // ~10 s × 120 W
});

test('steering with nothing to push against (after minute 12 that day): 0', () => {
    const b = new BumpWatch();
    ride(b, 90);
    const r = ride(b, 20, {steer: true, startWt: 90_000});
    assert.equal(r.state, 'none');
    assert.ok(r.w < 1);
    assert.equal(r.kj, 0);
});

test('moving across the road while steering, or not steering: never bumping, whatever the balance', () => {
    const b = new BumpWatch();
    ride(b, 90);
    assert.equal(ride(b, 10, {steer: true, extra: 150, lateral: 0.5, startWt: 90_000}).state, 'none', 'changing lanes');
    const b2 = new BumpWatch();
    ride(b2, 90);
    assert.equal(ride(b2, 10, {extra: 150, startWt: 90_000}).state, 'none', 'a surge, not steering');
});

test('your usual balance is the zero: a CdA guess 30 W off does not read as bumping', () => {
    const b = new BumpWatch();
    ride(b, 120, {extra: 30});                              // the model's need 30 W short every second
    const r = ride(b, 10, {steer: true, extra: 30, startWt: 120_000});
    assert.ok(r.w < BUMP_SHOW_W, String(r.w));
    assert.ok(ride(b, 10, {steer: true, extra: 130, startWt: 130_000}).w > 90);
});

test('2026-12-08 14:17: a shield while coasting reads against your coasting, not your pedaling', () => {
    const b = new BumpWatch();
    ride(b, 90);                                            // pedaling: usual 0
    // coasting down a descent: 0 W, and the balance runs 60 W under (the tuck): steadyW 60 W more than you put out
    let r = null;
    const coast = (secs, startWt, {steer = false, extra = 0} = {}) => {
        for (let i = 0; i < secs; i++) r = b.update({wt: startWt + i * 1000, roadId: 1, roadPosition: 10_000_000, steer, power: 0,
                                                     v: 45 / 3.6, height: 10, massKg: 86, steadyW: 60 - extra});
        return r;
    };
    assert.equal(coast(60, 90_000).state, 'none', 'coasting alone is not bumping');
    r = coast(6, 150_000, {steer: true, extra: 80});
    assert.ok(Math.abs(r.w - 80) < 1, String(r.w));
    // back to pedaling: the coasting balance never moved the pedaling one
    assert.ok(ride(b, 10, {steer: true, startWt: 160_000}).w < 1);
});

test('0.93.2 hold: one noisy second does not show; two in a row do', () => {
    const b = new BumpWatch();
    ride(b, 90);
    let r = ride(b, 1, {steer: true, extra: 240, startWt: 90_000});
    assert.ok(r.w >= BUMP_SHOW_W, String(r.w));
    assert.equal(r.state, 'none', 'the first second over');
    r = ride(b, 1, {steer: true, extra: 240, startWt: 91_000});
    assert.equal(r.state, 'contact', 'held a second');
    const b2 = new BumpWatch();
    ride(b2, 90);
    ride(b2, 1, {steer: true, extra: 240, startWt: 90_000});
    assert.equal(ride(b2, 1, {startWt: 91_000}).state, 'none', 'a blip then back to normal');
});

test('0.93.2 a gap in the data (new activity, bike swap) restarts your usual balance: 20 s before it measures', () => {
    const b = new BumpWatch();
    ride(b, 90);                                            // the Hanzo: usual 0
    // 66 s with no data, then the P74 needs 30 W more than the model every second
    let r = ride(b, 15, {extra: 30, startWt: 156_000});
    r = ride(b, 4, {steer: true, extra: 30, startWt: 171_000});
    assert.equal(r.state, 'none', 'no reading before the new baseline has 20 s');
    assert.ok(r.w < 1, String(r.w));
    ride(b, 30, {extra: 30, startWt: 175_000});
    r = ride(b, 4, {steer: true, extra: 30, startWt: 205_000});
    assert.ok(r.w < BUMP_SHOW_W, `against the new bike's baseline: ${r.w}`);
    r = ride(b, 4, {steer: true, extra: 150, startWt: 209_000});
    assert.equal(r.state, 'contact', 'a real push still shows');
});
