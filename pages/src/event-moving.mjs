/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Is your event under way? Your event distance past 0 AND moved since the first state of that event. v0.96.1 (2026-12-13,
 * Zwift Crit Club, Lightning Lap: "OBS started on my first entry into the pen"): joining from a free ride, Zwift's
 * states for the first 30 s held the free ride's numbers (event distance 14,849 m, frozen) under the new event's id, so
 * "event distance > 0" said the race was moving and OBS started 18 min before the start. A frozen first value never
 * counts; a reopened window mid-race counts again at the next meter.
 *
 *   const m = new EventMoving(); m.moving(state) -> true / false
 */
export class EventMoving {
    constructor() { this.sg = null; this.first = null; this.moved = false; }
    moving(s) {
        const sg = s && s.eventSubgroupId, ed = s && s.eventDistance;
        if (!sg || !Number.isFinite(ed)) return false;
        if (sg !== this.sg) { this.sg = sg; this.first = ed; this.moved = false; }
        if (ed !== this.first) this.moved = true;
        return this.moved && ed > 0;
    }
}
