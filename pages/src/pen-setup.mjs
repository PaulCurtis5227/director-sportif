/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The pen setup (2026-12-25; the user: "an I entered the pen button. When we enter the pen we get harrassed until we
 * press it. When we press it, it sets up the bike, the kit, looks at what ever it needs to"; "We should only be asking
 * for things we can't verify"; "It is more of should we run the pen work now").
 *
 * In an event's pen, with the Garage Attendant running, the DS window shows what the press will do ("pen setup: R4000
 * Roller Blade · Yellow Dino Race") and a Set up now button, said again every REPEAT_S until pressed. The press asks the
 * Attendant (Sauce setting gaAsk {do: 'pen'}) to read the bike you ride in Zwift's garage and run the card's start, the
 * event's forced bike / jersey left out. Nothing runs without the press (the Attendant does what it's told). Under
 * PEN_MIN_S to the start the button goes: there's no time for the garage.
 *
 * Then the pen reminders ask only what couldn't be checked (penAsks): no heart rate, no race card, a bike not read, its
 * wheels not known, a kit not put on; your own lines always. Pure: meters.mjs penSetupBox draws it.
 */

export const PEN_MIN_S = 30;          // under this to the start: no setup (the garage would be open at the gun)
export const REPEAT_S = 30;           // said again this often until pressed
export const RUN_MAX_S = 120;         // a setup not seen ending in this long: done (the asks show anyway)
export const PEN_ASK = 'pen';

const str = x => (typeof x === 'string' && x.trim() ? x.trim() : null);

/*
 * What the press runs. gaFresh: the Attendant's state is live; card: gaCardOf(...) {bikes: [{bike, wheel}], kit:
 * {setup}}; ev: the event's forced parts (eventBikeOf: {bikeHash, jerseyHash}). -> null (no Attendant) or {check,
 * bike, wheel, kit}: check = the bike gets read (not when the event forces it).
 */
export function penWork({gaFresh = false, card = null, ev = null} = {}) {
    if (!gaFresh) return null;
    const forcedBike = !!(ev && ev.bikeHash), forcedKit = !!(ev && ev.jerseyHash);
    const b = card && Array.isArray(card.bikes) && card.bikes[0] ? card.bikes[0] : null;
    const bike = forcedBike ? null : str(b && b.bike);
    const kit = forcedKit ? null : str(card && card.kit && card.kit.setup);
    const work = {check: !forcedBike, bike, wheel: bike ? str(b.wheel) : null, kit};
    return work.check || work.bike || work.kit ? work : null;
}

/* The box's words (English; i18n translates): what the press will do. */
export function penText(work) {
    if (!work) return null;
    const parts = [work.bike && (work.wheel ? `${work.bike} + ${work.wheel}` : work.bike), work.kit].filter(Boolean);
    return parts.length ? `pen setup: ${parts.join(' · ')}` : 'pen setup: check the bike';
}

/*
 * One pen entry at a time. update({sg, inPen, work, startMs, now, ga}) -> {state, say}:
 *   'ask'     the button is shown (say: time to say it again)
 *   'running' pressed, the Attendant at it
 *   'done'    pressed and finished (or RUN_MAX_S passed): the asks may show
 *   'late'    not pressed and under PEN_MIN_S to the start: no button
 *   'none'    nothing to run (no Attendant): the asks may show
 *   null      not in a pen
 * ga: the Attendant's live state ({state, setup, checked, ts}); a run ends once its check is in (checked.at after the
 * press) and no setup chain or job runs.
 */
export class PenSetup {
    constructor() {
        this.sg = null;
        this.entry = null;
    }

    update({sg = null, inPen = false, work = null, startMs = null, now = Date.now(), ga = null} = {}) {
        if (!sg || !inPen) {
            this.sg = sg;
            this.entry = null;
            return {state: null, say: false};
        }
        if (sg !== this.sg || !this.entry) {
            this.sg = sg;
            this.entry = {pressedAt: null, saidAt: null, ended: false};
        }
        const e = this.entry;
        if (e.pressedAt != null) {
            if (!e.ended) {
                const c = ga && ga.checked;
                const checkIn = !!(c && Number(c.at) >= e.pressedAt - 1000);
                const idle = !!(ga && ga.state !== 'busy' && !ga.setup);
                if ((checkIn && idle) || now - e.pressedAt > RUN_MAX_S * 1000) e.ended = true;
            }
            return {state: e.ended ? 'done' : 'running', say: false};
        }
        if (!work) return {state: 'none', say: false};
        if (Number.isFinite(startMs) && startMs - now < PEN_MIN_S * 1000) return {state: 'late', say: false};
        const say = e.saidAt == null || now - e.saidAt >= REPEAT_S * 1000;
        if (say) e.saidAt = now;
        return {state: 'ask', say};
    }

    /* Set up now: -> the request for the Attendant (null when not asking). */
    press(now = Date.now()) {
        if (!this.entry || this.entry.pressedAt != null) return null;
        this.entry.pressedAt = now;
        return {do: PEN_ASK, at: now};
    }

    get pressed() { return !!(this.entry && this.entry.pressedAt != null); }
}

/*
 * The bike you ride, as checked this pen entry: the Attendant's read for this event (checked {sg, bike, type}).
 * -> {bike, type} or null.
 */
export function checkedBike(ga, sg) {
    const c = ga && ga.checked;
    if (!c || !sg || Number(c.sg) !== Number(sg) || c.result !== 'checked') return null;
    const bike = str(c.bike);
    return bike ? {bike, type: str(c.type)} : null;
}

/*
 * The You tab's bike type for a frame type the Attendant reads from Zwift's list (Road, TT, Gravel, MTB; halo bikes
 * and the rest have none). Road keeps a road / aero setting (they can't be told apart by type); unknown = no change.
 */
export function bikeTypeOf(type, setting) {
    if (type === 'TT') return 'tt';
    if (type === 'Gravel' || type === 'MTB') return 'gravel';
    if (type === 'Road') return ['road', 'aero'].includes(setting) ? setting : 'road';
    return null;
}

/*
 * Which of the ticked reminders still ask (ids): only what couldn't be checked. ctx: {hr, card (its name or null),
 * checked (checkedBike), wheelKnown (the Attendant knows the wheels on it, or it has fixed ones), kitOn (the card's kit
 * was put on by the setup), jerseyForced}. Your own lines always ask.
 */
export function penAsks(list, {hr = null, card = null, checked = null, wheelKnown = false, kitOn = false, jerseyForced = false} = {}) {
    return list.filter(it => {
        switch (it.id) {
            case 'hr': return !(Number.isFinite(hr) && hr > 0);
            case 'card': return !card;
            case 'bike': return !checked;
            case 'wheels': return !(checked && wheelKnown);
            case 'jersey': return !(kitOn || jerseyForced);
            default: return true;
        }
    });
}
