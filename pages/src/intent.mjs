/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Marks and intent from the hidden buttons (v0.82.0, PLAN §41; the user, 2026-12-07: "these buttons only show when the
 * mouse rolls over the DS window ... we can add more mark buttons. And we can add intent buttons"). Both are switched on
 * in the Experimental settings tab. For now intent is only RECORDED (what you meant, moment by moment: the ground truth
 * PLAN §21 needs); the director doesn't act on it (the user: "First step of just recording is fine. We don't really know
 * how this is going to work"). The bridge coach keeps its own Bridge button.
 *
 * Three layers:
 * - mode: the kind of ride, found from the event (free ride, group ride, race, TT, TTT); a press corrects it until the
 *   event changes.
 * - plan: race-long, one at a time, kept until you pick another (or press it again).
 * - action: short, one at a time, lit until pressed again or its time runs out.
 * Pure: presses and the event in, the state and what to record out.
 *
 * The Intent tile (v0.86.0; the user, 2026-12-07: "We need to have a meter for intent. If those buttons are hidden I
 * will just start rides and the state will be stale"): intentView() puts the state in one line for the Grid, and
 * flags a plan picked more than PLAN_STALE_H ago (likely from an earlier ride).
 * v0.87.0 (the user: "Ask at the start of each event"): ask() once per event, as soon as its mode is known: "plan: save
 * energy?" (or "pick your plan"); in an event the plan counts as yours only once picked or confirmed in it (pressing
 * the lit plan confirms it instead of clearing it), and the tile stays yellow until then.
 */

export const PLAN_STALE_H = 4;

export const MARKS = [
    ['wrong-call', 'Wrong call', 'The call just made was wrong'],
    ['missed-call', 'Missed call', 'A call should have come here and didn\'t'],
    ['good-call', 'Good call', 'That call was right, and on time'],
    ['bend', 'Bend starts', 'The road starts to bend here'],
    ['surface', 'Surface', 'The road surface changes here'],
    ['weird', 'Other', 'Something worth a look later'],
];

export const MODES = [
    ['free', 'Free ride'],
    ['group', 'Group ride'],
    ['race', 'Race'],
    ['tt', 'TT'],
    ['ttt', 'TTT'],
];

export const PLANS = [
    ['save', 'Save energy', 'Get to the finish with as much left as you can'],
    ['cover', 'Cover moves', 'Go with every attack'],
    ['front', 'Ride at the front', 'Stay in the first few riders'],
    ['make-group', 'Make the group', 'Don\'t get dropped: stay with the group'],
];

/* [id, label, tooltip, seconds lit (null = until pressed again or done)] */
export const ACTIONS = [
    ['attack', 'Attack', 'I\'m attacking now', 60],
    ['recover', 'Recover', 'I\'m recovering: sitting in', 120],
    ['bridge', 'Bridging', "I'm bridging to the riders up the road", 120],
    ['let-go', 'Let them go', 'I chose not to follow', 30],
];

/* The ride's mode from the event: no event = free ride; Zwift's eventType, else a group ride; practice race = race. */
export function modeOf({inEvent = false, eventType = null, practiceRace = false} = {}) {
    if (practiceRace) return 'race';
    if (!inEvent) return 'free';
    if (eventType === 'pending') return null;
    return {RACE: 'race', TIME_TRIAL: 'tt', TEAM_TIME_TRIAL: 'ttt'}[eventType] || 'group';
}

const labelOf = (list, id) => (list.find(([x]) => x === id) || [null, id])[1];

export class Intent {
    constructor({plan = null, planAt = null} = {}) {
        this.modeAuto = null;      // from the event (modeOf)
        this.modeSet = null;       // your correction, until the event changes
        this.plan = PLANS.some(([id]) => id === plan) ? plan : null;
        this.planAt = this.plan && Number.isFinite(planAt) ? planAt : null;   // when you picked it (null: not known)
        this.action = null;        // {id, at, until}
        this._event = undefined;
        this.eventAt = null;       // when you joined the event you're in (null: none)
        this._asked = null;        // the event already asked about
    }

    /* In an event and the plan not picked or confirmed since joining it. */
    get unconfirmed() {
        return this.eventAt != null && !!this.plan && !(this.planAt >= this.eventAt);
    }

    get mode() {
        return this.modeSet || this.modeAuto;
    }

    /* The event you're in (subgroup id or null) and its mode; a new event drops your correction. -> a change or null */
    event(sg, modeAuto, t) {
        let changed = false;
        if (sg !== this._event) {
            this._event = sg;
            this.eventAt = sg ? t : null;
            if (this.modeSet) changed = true;
            this.modeSet = null;
        }
        if (modeAuto !== this.modeAuto) {
            this.modeAuto = modeAuto;
            changed = true;
        }
        return changed ? this.record(t, 'event') : null;
    }

    /* A press on the mode: the next mode after the one shown; back round to the found one = your correction cleared. */
    pressMode(t) {
        const ids = MODES.map(([id]) => id);
        const next = ids[(ids.indexOf(this.mode) + 1) % ids.length];
        this.modeSet = next === this.modeAuto ? null : next;
        return this.record(t, 'mode');
    }

    /* A plan: picked, or the one lit pressed again = none (in a new event, before it's confirmed: confirmed). */
    pressPlan(id, t) {
        if (!PLANS.some(([p]) => p === id)) return null;
        if (this.plan === id && this.unconfirmed) {
            this.planAt = t;
            return this.record(t, 'confirm');
        }
        this.plan = this.plan === id ? null : id;
        this.planAt = this.plan ? t : null;
        return this.record(t, 'plan');
    }

    /* An action: lit (replacing another), or the lit one pressed again = off. */
    pressAction(id, t) {
        const a = ACTIONS.find(([x]) => x === id);
        if (!a) return null;
        if (this.action && this.action.id === id) {
            this.action = null;
        } else {
            this.action = {id, at: t, until: a[3] == null ? null : t + a[3] * 1000};
        }
        return this.record(t, 'action');
    }

    /* Time passing: an action whose time ran out goes off. -> a change or null */
    update(t) {
        if (this.action && this.action.until != null && t >= this.action.until) {
            this.action = null;
            return this.record(t, 'timeout');
        }
        return null;
    }

    /*
     * Once per event, when its mode is known and the plan isn't already picked in it: the question to say.
     * -> {word, record} or null. word: "plan: save energy?" / "pick your plan".
     */
    ask(t) {
        if (!this._event || this._asked === this._event || this.modeAuto == null) return null;
        this._asked = this._event;
        if (this.plan && !this.unconfirmed) return null;
        const word = this.plan ? `plan: ${labelOf(PLANS, this.plan).toLowerCase()}?` : 'pick your plan';
        return {word, record: this.record(t, 'ask')};
    }

    /* For the Grid's Intent tile (ds data .intent): the state, the action's seconds left. */
    state(t) {
        return {mode: this.mode, modeSet: !!this.modeSet, plan: this.plan, planAt: this.planAt,
                stale: this.eventAt != null ? this.unconfirmed : null,
                action: this.action ? this.action.id : null,
                actionLeftS: this.action && this.action.until != null ? Math.max(0, Math.ceil((this.action.until - t) / 1000)) : null};
    }

    /* What goes into the recording: {intent: {...}} for rec.event. */
    record(t, why) {
        return {intent: {why, mode: this.mode, modeAuto: this.modeAuto, modeSet: this.modeSet, plan: this.plan,
                         action: this.action ? this.action.id : null}};
    }
}


/*
 * The Intent tile's line: "Race · Save energy · Attack 42 s". s = Intent.state() or null (intent buttons off).
 * level 'warn' when the plan is stale (picked over PLAN_STALE_H ago, or when is unknown): check it's still yours.
 */
export function intentView(s, now = Date.now()) {
    if (!s) return {text: 'off', level: ''};
    const bits = [s.mode ? labelOf(MODES, s.mode) + (s.modeSet ? ' (set)' : '') : '…'];
    let level = '';
    if (s.plan) {
        // in an event: not picked or confirmed since joining it; else picked over PLAN_STALE_H ago (or when unknown)
        const stale = typeof s.stale === 'boolean' ? s.stale : !Number.isFinite(s.planAt) || now - s.planAt > PLAN_STALE_H * 3600e3;
        bits.push(labelOf(PLANS, s.plan) + (stale ? '?' : ''));
        if (stale) level = 'warn';
    } else {
        bits.push('no plan');
    }
    if (s.action) bits.push(labelOf(ACTIONS, s.action) + (Number.isFinite(s.actionLeftS) ? ` ${s.actionLeftS} s` : ''));
    return {text: bits.join(' · '), level};
}
