/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Pen test (v0.94.0; the user, 2026-12-11: "The DS needs a setup button that makes it look like we are in the pen.
 * This would allow me to test the reminder list, obs start, ..."; "2 minutes is good. Yes to starting OBS and DS").
 * From a free ride: your own state is made to look like an event's pen, so everything the pen and the start do runs
 * through its real path, unchanged: the pen reminders, "start in 10 seconds", the plan check, the auto-record and OBS
 * with the race (the event is due at once: it starts in PEN_TEST_START_S, inside AUTO_LEAD_S). At the start your
 * eventDistance counts from where you were, PEN_TEST_RIDE_S as a race, then you leave the event: the recording and OBS
 * stop after the usual tail (AUTO_TAIL_S), as after a real race.
 * The fake event: a negative subgroup id (Zwift's are positive), new every test, so nothing remembered for one test
 * (reminders answered, events recorded) carries to the next; Sauce's event lookups for it are answered here
 * (wrapRpc: getEventSubgroup, getEvent, getEventSubgroupResults = no results). Your progress reads 0 (no finish).
 * Joining a real event ends it at once. Nothing is sent anywhere for it (the caller keeps it off caffecter.com).
 * Pure: no DOM, no Sauce.
 *
 *   const pt = new PenTest(); pt.begin(now); me = pt.apply(me, now); rpc = pt.wrapRpc(Common.rpc); pt.cancel(now)
 */

export const PEN_TEST_START_S = 120;   // the start, this long after the press
export const PEN_TEST_RIDE_S = 30;     // raced this long after the start, then you leave the event
export const PEN_TEST_NAME = 'Pen test';

export const isPenTestSg = sg => typeof sg === 'number' && sg < 0;

export class PenTest {
    constructor() {
        this.sg = null;        // the fake subgroup id while a test runs
        this.startMs = null;
        this.endMs = null;
        this.dist0 = null;     // your distance at the start
        this.ended = null;     // why the last test ended: 'done' | 'cancelled' | 'event'
    }

    active(now = Date.now()) {
        return this.sg != null && now < this.endMs;
    }

    begin(now = Date.now()) {
        this.sg = -(1 + (now % 1e9));
        this.startMs = now + PEN_TEST_START_S * 1000;
        this.endMs = this.startMs + PEN_TEST_RIDE_S * 1000;
        this.dist0 = null;
        this.ended = null;
        return this.sg;
    }

    cancel(why = 'cancelled') {
        if (this.sg == null) return false;
        this.sg = null;
        this.ended = why;
        return true;
    }

    phase(now = Date.now()) {
        if (this.sg == null) return null;
        return now < this.startMs ? 'pen' : now < this.endMs ? 'race' : 'over';
    }

    /* Your nearby entry (self) in, the same with the fake event while a test runs. */
    apply(me, now = Date.now()) {
        const s = me && me.state;
        if (this.sg == null || !s || !me.self) return me;
        if (now >= this.endMs) {
            this.cancel('done');
            return me;
        }
        if (s.eventSubgroupId) {   // a real event joined: that one wins
            this.cancel('event');
            return me;
        }
        let eventDistance = 0;
        if (now >= this.startMs && Number.isFinite(s.distance)) {
            if (this.dist0 == null) this.dist0 = s.distance;
            eventDistance = Math.max(0, s.distance - this.dist0);
        }
        return {...me, state: {...s, eventSubgroupId: this.sg, eventDistance, progress: 0}};
    }

    subgroup(id) {
        if (id == null || id !== this.sg) return undefined;
        return {id, eventId: id, ts: this.startMs, eventSubgroupStart: new Date(this.startMs).toISOString(),
                subgroupLabel: 'A', rulesSet: [], allTags: [], laps: 1, durationInSeconds: 0, distanceInMeters: 0};
    }

    event(id) {
        if (id == null || id !== this.sg) return undefined;
        return {id, name: PEN_TEST_NAME, eventType: 'RACE', tags: []};
    }

    /* Sauce's rpc with the fake event's lookups answered here (a test's id only; every other call goes through). */
    wrapRpc(rpc) {
        const own = {
            getEventSubgroup: id => this.subgroup(id),
            getEvent: id => this.event(id),
            getEventSubgroupResults: id => (isPenTestSg(id) ? [] : undefined),
        };
        return new Proxy({}, {
            get: (_, prop) => (...args) => {
                if (own[prop] && isPenTestSg(args[0])) {
                    const v = own[prop](args[0]);
                    return Promise.resolve(v === undefined ? null : v);
                }
                return rpc[prop](...args);
            },
        });
    }

    /* A line for the settings page and the window's status. */
    statusText(now = Date.now()) {
        const p = this.phase(now);
        if (p === 'pen') return `pen test: in the pen, start in ${Math.ceil((this.startMs - now) / 1000)} s`;
        if (p === 'race') return `pen test: racing, leaving the event in ${Math.ceil((this.endMs - now) / 1000)} s`;
        if (this.ended === 'done') return 'pen test over: you left the event (the recording and OBS stop 2 minutes later, as after a race)';
        if (this.ended === 'event') return 'pen test ended: you joined a real event';
        if (this.ended === 'cancelled') return 'pen test cancelled: you left the event';
        return '';
    }
}
