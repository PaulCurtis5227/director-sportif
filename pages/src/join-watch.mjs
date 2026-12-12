/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Join reminders (v0.67.1; the user, 2026-11-14: "Events become visible on the screen 30 minutes before they start. This
 * is when you want to get into the pen. Then exit the ride (to get out of the pen). Then start a new ride somewhere. …
 * at about 5 minutes and 30 seconds before the event you get a pop up that says would you like to join … I click no. Then
 * I wait until about 1-2 minutes before the event to join. Sometimes I forget/almost forget to join. DS should give me 1
 * minute warnings starting at 3 minutes, with another one at 30 seconds.").
 *
 * The events you're signed up for come from Sauce (rpc.getCachedEvents(): Zwift's event feed, each category with its own
 * start, sg.ts, and signedUp for your account). Before the start of the one you're signed up for, while you're not in it
 * (your state's eventSubgroupId is none of that event's categories), a call at JOIN_AT_S seconds out: "join in 3
 * minutes", "join in 2 minutes", "join in 1 minute", "join now: 30 seconds". Each said once; once you're in, nothing.
 * Several signups (a 7:00 and an 8:00): each start in turn; the one you're in is skipped. Still in an event when the
 * next one starts (the user, 2026-11-14: "If you are in an event and the next one is starting give a call like next event
 * starting in xxx with the standard count downs"): "next event in 3 minutes" … "next event: 30 seconds".
 * Never joins for you (advice only). Pure: tested in Node.
 */
export const JOIN_AT_S = [180, 120, 60, 30];
export const JOIN_HOLD_S = 8;          // a reminder stays up this long (time for the voice to pick it up)
export const JOIN_LOOK_MS = 30 * 60 * 1000;   // events starting within this are looked at
/*
 * On Zwift's countdown, not the listed start (v0.71.1; the user, 2026-11-22: "the calls for the race start were 3 or 4
 * seconds later than the zwift count down"). Measured on the user's clip: the DS decided "join in 1 minute" at the
 * listed start (sg.ts) − 60.0 s by Zwift's clock (+0.37 s, the tick), the text on screen within ~1 s (Zwift's elapsed
 * timer 59:44 = your state's time a second after the decision), and Zwift's countdown read 56 then: it runs ~3–4 s
 * ahead of the listed start (one sample; part may be the window's own lag). So a reminder goes ZWIFT_AHEAD_S earlier,
 * plus update's leadS(word): the seconds from the call to its number reaching you (the chime's wait, the voice
 * starting, the words before the number, your Audio delay; meters.mjs), and on the tick nearest its moment
 * (JOIN_TICK_S, half the ~1 s nearby tick). NOT the cause of the 3–4 s: the text was late too.
 */
export const ZWIFT_AHEAD_S = 3.5;
export const JOIN_TICK_S = 0.5;
/* The words said before the number ("join in 2 minutes": 2; "join now: 30 seconds": 2). */
export function wordsBeforeNumber(word) {
    const w = String(word || '').trim().split(/\s+/).filter(Boolean);
    const i = w.findIndex(x => /\d/.test(x));
    return i < 0 ? w.length : i;
}

/*
 * Your signed-up starts from Sauce's cached events, soonest first: [{eventId, name, sgId, label, startMs, sgIds (all of
 * that event's categories)}]. A category start passed more than a minute ago is over; one more than 30 min out isn't yet.
 */
export function upcomingSignups(events, nowMs) {
    const out = [];
    for (const ev of Array.isArray(events) ? events : []) {
        if (!ev || !Array.isArray(ev.eventSubgroups)) continue;
        for (const sg of ev.eventSubgroups) {
            if (!sg || !sg.signedUp) continue;
            const startMs = Number.isFinite(sg.ts) ? sg.ts : Number.isFinite(ev.ts) ? ev.ts : NaN;
            if (!Number.isFinite(startMs) || startMs < nowMs - 60000 || startMs > nowMs + JOIN_LOOK_MS) continue;
            out.push({eventId: ev.id, name: ev.name || null, sgId: sg.id, label: sg.subgroupLabel || null, startMs,
                      sgIds: ev.eventSubgroups.map(x => x && x.id).filter(x => x != null)});
        }
    }
    return out.sort((a, b) => a.startMs - b.startMs);
}

/* The soonest of them (or null). */
export const nextSignup = (events, nowMs) => upcomingSignups(events, nowMs)[0] || null;

/* The words for a reminder S seconds out; inEvent: you're riding another event (the next one is starting). */
export function joinWord(S, inEvent = false) {
    const what = inEvent ? 'next event' : 'join';
    if (S >= 120) return `${what} in ${Math.round(S / 60)} minutes`;
    if (S >= 60) return `${what} in 1 minute`;
    return inEvent ? `next event: ${S} seconds` : `join now: ${S} seconds`;
}

/*
 * Zwift's clock from your own states (v0.67.2; 2026-11-15: the reminders went up on the second by the PC clock, which
 * time.gov put 1 s behind; Zwift's pen timer was right to ~0.1 s). A state's worldTime is Zwift server time (Sauce's
 * WorldTimer, epoch WORLD_EPOCH_MS) when it was made, so it arrives a little old: server minus PC is at least
 * worldTime + epoch − arrival; the largest over the last minute is the estimate (that ride: 0.9–1.0 s against the 1 s
 * time.gov saw). Sauce syncs its own clock by SNTP but offers no call for it. 0 until a state is seen.
 */
export const WORLD_EPOCH_MS = 1414016074400;
export const CLOCK_WINDOW_MS = 60000;
export const CLOCK_MAX_MS = 15 * 60000;   // further off than this: not a clock skew (bad data), ignored

export class ServerClock {
    constructor() {
        this.samples = [];   // [{at (PC ms), off (ms)}]
    }

    observe(worldTime, localMs = Date.now()) {
        if (!Number.isFinite(worldTime) || !Number.isFinite(localMs)) return;
        const off = worldTime + WORLD_EPOCH_MS - localMs;
        if (Math.abs(off) > CLOCK_MAX_MS) return;
        this.samples.push({at: localMs, off});
        while (this.samples.length && this.samples[0].at < localMs - CLOCK_WINDOW_MS) this.samples.shift();
    }

    /* Server minus PC (ms): add it to Date.now() for Zwift's time. */
    offsetMs() {
        return this.samples.length ? Math.max(...this.samples.map(x => x.off)) : 0;
    }

    now(localMs = Date.now()) {
        return localMs + this.offsetMs();
    }
}

export class JoinWatch {
    constructor() {
        this.said = new Map();   // eventId -> the thresholds said
        this.last = null;        // {state, word, at (s out), until (ms)}
    }

    /*
     * now (ms), next (upcomingSignups, or one of them), mySg (your state's eventSubgroupId, or null). The first start you're
     * not in and that hasn't started. Returns {state: 'join-<S>' | 'next-<S>', word, at (s), startMs} while a reminder is
     * up, else null.
     */
    update({now, next, mySg, leadS = 0}) {
        const list = Array.isArray(next) ? next : next ? [next] : [];
        next = list.find(x => !(mySg != null && x.sgIds.includes(mySg)) && now < x.startMs) || null;
        if (!next) {
            this.last = null;
            return null;
        }
        const left = (next.startMs - now) / 1000;
        const said = this.said.get(next.eventId) || this.said.set(next.eventId, new Set()).get(next.eventId);
        // the threshold just passed: the smallest JOIN_AT_S at or above the seconds left that hasn't been said
        const inEvent = mySg != null;   // riding another event: "next event in …"
        const leadOf = S => {
            const x = typeof leadS === 'function' ? leadS(joinWord(S, inEvent)) : leadS;
            return ZWIFT_AHEAD_S + Math.max(0, Number.isFinite(x) ? x : 0) + JOIN_TICK_S;
        };
        const due = JOIN_AT_S.filter(S => left <= S + leadOf(S) && !said.has(S));
        if (due.length) {
            const S = Math.min(...due);
            for (const x of due) said.add(x);   // passed ones (the DS opened late) aren't said one after another
            this.last = {state: `${inEvent ? 'next' : 'join'}-${S}`, word: joinWord(S, inEvent), at: S, startMs: next.startMs, until: now + JOIN_HOLD_S * 1000};
        }
        if (this.last && now > this.last.until) this.last = null;
        return this.last ? {state: this.last.state, word: this.last.word, at: this.last.at, startMs: this.last.startMs} : null;
    }
}

/*
 * The start, called in the pen (v0.92.0; the user, 2026-12-09: "a start in 10 seconds call in the pen. Sometimes you
 * get distracted"). In your event's pen (in it, not moving), the start known (your subgroup's start, Sauce's
 * getEventSubgroup): "start in 10 seconds" on Zwift's countdown, early by ZWIFT_AHEAD_S and the voice's lead like the
 * join reminders. Once per event. Pure: meters.mjs passes Zwift's time and the start.
 * v0.94.0 (the user, 2026-12-11: "A call at configurable seconds, and at about 5 seconds 'ramp up power'"): the start
 * call's seconds are yours (penStartS, Calls tab; 0 = off), and "ramp up power" at RAMP_AT_S (penRamp). Each once per
 * event; a call stays up 4 s (not JOIN_HOLD_S: the next one may come 5 s later).
 */
export const START_AT_S = 10;         // the default; your setting penStartS (0 = off)
export const RAMP_AT_S = 5;           // "ramp up power" (v0.94.0; the user, 2026-12-11: "at about 5 seconds")
export const START_S_RANGE = [0, 60];
export const startWord = S => `start in ${S} seconds`;
export const RAMP_WORD = 'ramp up power';

/* The pen's calls from your settings: [{at, word, state}], latest first. startS = penStartS (0 / blank = off). */
export function penCalls({startS = START_AT_S, ramp = true} = {}) {
    const S = Math.round(Number(startS));
    const out = [];
    if (Number.isFinite(S) && S > 0) out.push({at: Math.min(S, START_S_RANGE[1]), word: startWord(Math.min(S, START_S_RANGE[1])), state: `start-${Math.min(S, START_S_RANGE[1])}`});
    if (ramp && !out.some(c => c.at === RAMP_AT_S)) out.push({at: RAMP_AT_S, word: RAMP_WORD, state: 'ramp'});
    return out.sort((a, b) => b.at - a.at);
}

export class PenStartWatch {
    constructor() {
        this.said = new Set();   // sg|state
        this.last = null;
    }

    /* now (ms, Zwift's clock), sg (your subgroup), inPen, startMs (or null), leadS (s, or a function of the word),
       calls (penCalls(); default: "start in 10 seconds" and "ramp up power") */
    update({now, sg = null, inPen = false, startMs = null, leadS = 0, calls = penCalls()}) {
        if (this.last && (now > this.last.until || this.last.sg !== sg)) this.last = null;
        if (!sg || !inPen || !Number.isFinite(startMs)) return this.out();
        const left = (startMs - now) / 1000;
        if (left < -2) return this.out();   // the start has passed (the DS opened late): nothing
        const due = calls.filter(c => {
            const x = typeof leadS === 'function' ? leadS(c.word) : leadS;
            const lead = ZWIFT_AHEAD_S + Math.max(0, Number.isFinite(x) ? x : 0) + JOIN_TICK_S;
            return left <= c.at + lead && !this.said.has(`${sg}|${c.state}`);
        });
        if (due.length) {
            const c = due[due.length - 1];   // the latest due; passed ones aren't said one after another
            for (const x of due) this.said.add(`${sg}|${x.state}`);
            this.last = {sg, state: c.state, word: c.word, at: c.at, startMs, until: now + Math.min(JOIN_HOLD_S, 4) * 1000};
        }
        return this.out();
    }

    out() {
        return this.last ? {state: this.last.state, word: this.last.word, at: this.last.at, startMs: this.last.startMs} : null;
    }
}
