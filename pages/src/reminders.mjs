/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Pen reminders (v0.92.0; the user, 2026-12-09: "a reminder list for things to check at the beginning of an event ...
 * when entering the pen (either the first or subsequent times) you get asked if you have done XXX"; "Answer is click a
 * button. The button is visible in the pen. Goes away at the start"; "an option to press yes for all if they were
 * answered in a previous entry to the pen"; "This is meant to be a little annoying").
 *
 * Every time you enter an event's pen, each reminder you switched on (settings, Reminders tab) is asked in turn, the
 * current one on screen with a Yes button and said again every REPEAT_S until you press it. Named where the director
 * knows the answer you should be checking against: your bike and wheels as set in the You tab (Zwift doesn't tell Sauce
 * what you ride), the race card it loaded for this route (the right card, not just a card), your heart rate now. A
 * second entry into the same event's pen asks again, with "Yes to all" once everything was answered in an earlier one.
 * Gone at the start. Pure: the DS window (meters.mjs reminderChecker) draws it and keeps what was answered.
 */

export const REMINDER_ITEMS = [
    {id: 'bike', key: 'reminderBike', label: 'Correct bike', hint: 'the bike you set in the You tab: is it the one in Zwift? Not it: pick yours from its list'},
    {id: 'wheels', key: 'reminderWheels', label: 'Correct wheels', hint: 'the wheels you set in the You tab: are they the ones in Zwift? Not them: pick yours from its list'},
    {id: 'card', key: 'reminderCard', label: 'Race card', hint: 'the race card the director loaded for this route, by name: the right one?'},
    {id: 'hr', key: 'reminderHr', label: 'Heart rate', hint: 'your heart rate now: is the strap on and paired?'},
    {id: 'jersey', key: 'reminderJersey', label: 'Correct jersey', hint: 'your team kit, if the race asks for it'},
];
// the bike and wheels reminders carry their setting's list (2026-12-25, the user: "the pen reminder said tt, but what
// was I supposed to do about it"; "if you don't think you are on a tt bike go fix it. And maybe here is a way to do so"):
// a pick sets it and answers the reminder. The spoken words stay the question; the screen adds PICK_WORDS
export const PICK_SETTING = {bike: 'bike', wheels: 'wheels'};
export const PICK_WORDS = 'not it? pick yours';
export const REMINDER_OWN_KEY = 'reminderOwn';   // your own reminders, one per line
export const REPEAT_S = 30;
// Yes waits this long after each reminder appears (the user, 2026-12-09: fixed order "with the delay": the order is the
// ritual, the wait stops a thumb clicking through without looking)
export const READ_S = 2;
export const OWN_MAX = 8;

/* The reminders switched on, in order: [{id, own?}]; own lines become 'own-<n>' with their text. */
export function reminderList(get) {
    const out = REMINDER_ITEMS.filter(it => get(it.key)).map(it => ({id: it.id}));
    const own = String(get(REMINDER_OWN_KEY) || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, OWN_MAX);
    own.forEach((text, i) => out.push({id: `own-${i}`, own: text}));
    return out;
}

/*
 * The words for one reminder (English: i18n.mjs translates them). ctx: {bike, wheels, card, hr}: the names (null =
 * not set / none). -> the question shown and said.
 */
export function reminderText(item, {bike = null, wheels = null, card = null, hr = null} = {}) {
    switch (item.id) {
        case 'bike': return bike ? `bike: ${bike}?` : 'bike?';
        case 'wheels': return wheels ? `wheels: ${wheels}?` : 'wheels?';
        case 'card': return card ? `race card: ${card}?` : 'no race card?';
        case 'hr': return Number.isFinite(hr) && hr > 0 ? `heart rate: ${Math.round(hr)}?` : 'no heart rate?';
        case 'jersey': return 'jersey?';
        default: return item.own ? `${item.own}?`.replace(/\?\?$/, '?') : '';
    }
}

export class Reminders {
    /* done: the events (subgroup ids) where every reminder was answered in a pen entry (kept by the window). */
    constructor({done = []} = {}) {
        this.done = new Set(done);
        this.sg = null;
        this.pending = null;   // this pen entry's reminders still to answer (ids), null = not in a pen
        this.saidAt = null;
        this.saidId = null;
    }

    /*
     * sg: your event subgroup (null outside an event); inPen: in it and not started; list: reminderList(); now: ms.
     * -> null (nothing to ask) or {item, left (count still to answer), yesAll (all answered in an earlier entry), say}
     */
    update({sg = null, inPen = false, list = [], now = Date.now()} = {}) {
        if (sg !== this.sg) {
            this.sg = sg;
            this.pending = null;
        }
        if (!sg || !inPen) {   // out of the pen (warming up, or the start): the next entry asks again
            this.pending = null;
            return null;
        }
        if (!list.length) return null;
        if (this.pending == null) {   // a new entry into the pen: everything again
            this.pending = list.map(x => x.id);
            this.saidAt = null;
            this.saidId = null;
        }
        // a reminder switched off mid-pen goes; one switched on joins at the end
        const ids = new Set(list.map(x => x.id));
        this.pending = this.pending.filter(id => ids.has(id));
        if (!this.pending.length) return null;
        const item = list.find(x => x.id === this.pending[0]);
        const say = item.id !== this.saidId || this.saidAt == null || now - this.saidAt >= REPEAT_S * 1000;
        if (say) {
            this.saidAt = now;
            this.saidId = item.id;
        }
        return {item, left: this.pending.length, yesAll: this.done.has(sg), say};
    }

    /* Yes to the one shown. -> true when that was the last (the event's reminders all answered) */
    yes(id) {
        if (!this.pending) return false;
        this.pending = this.pending.filter(x => x !== id);
        this.saidId = null;
        return this.finish();
    }

    /* Yes to all (offered once they were all answered in an earlier entry). */
    yesAll() {
        if (!this.pending) return false;
        this.pending = [];
        return this.finish();
    }

    finish() {
        if (this.pending.length || !this.sg) return false;
        this.done.add(this.sg);
        return true;
    }
}
