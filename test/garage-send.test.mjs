import {test} from 'node:test';
import assert from 'node:assert/strict';
import {garageOf, GarageSender, sumOf, GARAGE_SENT_KEY, GARAGE_STATUS_KEY} from '../pages/src/garage-send.mjs';
import {LINK_KEY} from '../pages/src/caffecter-link.mjs';

const memStorage = () => {
    const m = new Map();
    return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)};
};

const SETTINGS = {
    gaBikes: {v: 1, ts: 5, bikes: [
        {name: 'Concept Z1', stage: 3, paint: false, wheels: 'Road',
         progress: {stage: 3, stages: 5, max: false, need: 100, done: 40.5, left: 59.5, unit: 'mi', kind: 'Road', tier: 'Pro', next: 'Ride this frame for 62 miles', readAt: 'x'}},
        {name: 'Grizl', stage: null, paint: true, wheels: 'Gravel'},
        {name: ''}, null,
    ]},
    gaHidden: {v: 1, names: ['Grizl']},
    gaClothes: {v: 1, areas: {JERSEY: [{name: 'Dinos', row: 0, col: 0}, {name: 'Lightning', row: 0, col: 1}], 'bad area!': [{name: 'x'}]},
                wearing: {JERSEY: 'Dinos'}, result: 'learned', ts: 3},
    gaWheels: {v: 1, kinds: {Road: {bike: 'Concept Z1', wheels: ['Zipp 808', 'DT Swiss'], wearing: 'Zipp 808', result: 'learned', ts: 2}}},
    gaSetups: {v: 2, aggs: [{name: 'Crit', members: [{bike: 'Concept Z1'}, {wheel: 'Zipp 808', kind: 'Road'}, {area: 'JERSEY', name: 'Dinos', index: 0},
                                                  {agg: 'Kit'}, {keep: 'bike'}, {paint: 3}, {sockLength: 10}, {junk: 1}]}],
               wheels: {Road: 'Zipp 808', Gravel: null}, compiled: [{name: 'Crit', warnings: []}]},
};

test('garageOf: names, places and stages only; the panel words and the compiled results left out', () => {
    const g = garageOf(SETTINGS, {level: 42});
    assert.equal(g.level, 42);
    assert.equal(g.bikes.length, 2);
    assert.deepEqual(g.bikes[0], {name: 'Concept Z1', stage: 3, paint: false, wheels: 'Road',
        progress: {stage: 3, stages: 5, need: 100, done: 40.5, left: 59.5, max: false, unit: 'mi', kind: 'Road', tier: 'Pro'}});
    assert.deepEqual(g.hidden, ['Grizl']);
    assert.deepEqual(g.clothing, {JERSEY: {items: ['Dinos', 'Lightning'], wearing: 'Dinos'}});
    assert.deepEqual(g.wheels, {Road: {wheels: ['Zipp 808', 'DT Swiss'], wearing: 'Zipp 808'}});
    assert.equal(g.setups.setups[0].members.length, 7);
    assert.deepEqual(g.setups.wheels, {Road: 'Zipp 808', Gravel: null, MTB: null});
    assert.ok(!JSON.stringify(g).includes('Ride this frame'));
    assert.ok(!JSON.stringify(g).includes('compiled'));
});

test('garageOf: nothing learned = nothing to send; junk is no garage', () => {
    assert.equal(garageOf({}), null);
    assert.equal(garageOf({gaBikes: 'junk', gaClothes: 5}), null);
    assert.equal(garageOf({gaBikes: {bikes: [{name: 'A'}]}, gaSetups: {aggs: 'x'}}, {level: -3}).level, null);
});

const linked = st => st.setItem(LINK_KEY, JSON.stringify({site: 'staging', token: 'tok'}));

function rig({status = 200, enabled = true} = {}) {
    const storage = memStorage();
    const calls = [], timers = [];
    const fetch = async (url, init) => { calls.push({url, ...init}); return {status, json: async () => (status === 200 ? {ok: true} : {error: 'nope'})}; };
    const s = new GarageSender({fetch, storage, getSetting: async k => SETTINGS[k], level: () => 42, enabled: () => enabled,
        setTimeout: (f, ms) => { timers.push({f, ms}); return timers.length; }, clearTimeout: () => {}, now: () => 1000});
    return {s, storage, calls, timers};
}

test('the sender: sends once quiet, with the token; the same garage again is not sent', async () => {
    const {s, storage, calls, timers} = rig();
    linked(storage);
    s.changed();
    assert.equal(timers.at(-1).ms, 60000);
    assert.equal((await s.send()).state, 'sent');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://staging.caffecter.com/api/mod/garage');
    assert.equal(calls[0].method, 'PUT');
    assert.equal(calls[0].headers['x-caffecter-mod'], 'tok');
    assert.equal(JSON.parse(calls[0].body).garage.bikes.length, 2);
    assert.equal(JSON.parse(storage.getItem(GARAGE_SENT_KEY)).sum, sumOf(garageOf(SETTINGS, {level: 42})));
    assert.equal((await s.send()).state, 'same');
    assert.equal(calls.length, 1);
    assert.match(JSON.parse(storage.getItem(GARAGE_STATUS_KEY)).text, /Garage sent: 2 bikes, 1 setup/);
});

test('the sender: off or unlinked sends nothing; a failure tries again later; untick deletes it', async () => {
    let r = rig({enabled: false});
    linked(r.storage);
    r.s.changed();
    assert.equal(r.timers.length, 0);
    assert.equal((await r.s.send()).state, 'off');
    r = rig();
    assert.equal((await r.s.send()).state, 'unlinked');
    assert.equal(r.calls.length, 0);
    r = rig({status: 503});
    linked(r.storage);
    assert.equal((await r.s.send()).state, 'failed');
    assert.equal(r.timers.at(-1).ms, 600000);
    assert.equal(r.storage.getItem(GARAGE_SENT_KEY), null);
    r = rig();
    linked(r.storage);
    await r.s.send();
    assert.equal((await r.s.optOut()).state, 'deleted');
    assert.equal(r.calls.at(-1).method, 'DELETE');
    assert.equal(r.storage.getItem(GARAGE_SENT_KEY), null);
});
