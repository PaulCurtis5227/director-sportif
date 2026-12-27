/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Your race card's setups handed to the Garage Attendant (EfficiencyMeter docs/PLAN.md §44; the user, 2026-12-24: "race
 * card bike setups should have a fixed name. That way race after race it won't change"). A card made on caffecter.com
 * (card 1.4) carries setups {bikes: [{bike, wheel}] (Zwift's garage names, the start's bike first), kit: {setup} | null};
 * the DS writes them to the Sauce setting gaCard once the card for your event's route is known, and the Garage
 * Attendant's Card bike 1-3 / Card kit / Card start buttons run them. The Garage Attendant stays a plain service: it
 * never reads cards. No card, or a card without setups, clears gaCard, so the last race's bikes don't linger.
 *
 * Your own changes (the user, 2026-12-25: "The DS race card should probably be able to edit the bike and the kit"): the
 * settings window's Race card tab edits a card's setups from your Garage Attendant garage; kept per card on this
 * computer (cardSetupsKey, like your plan), they replace the card's own (any card, a shipped one too). null = the card's.
 *
 *   cardSetupsKey(cardId) -> the settings key of your setups for that card
 *   setupsOf(card, mine) -> {bikes, kit}: yours when set, else the card's
 *   gaCardOf(card, mine) -> {v: 1, card (its name) | null, cardId | null, bikes: [{bike, wheel}] (0..3), kit: {setup} | null}
 *   new GaCardWriter({getSetting, setSetting}).use(card, mine) -> Promise: written (true) or already so (false)
 *   garageChoices({gaBikes, gaHidden, gaWheels, gaSetups}) -> {bikes: [{name, kind, hidden}], wheels: {kind: [names]},
 *                       setups: [names]}: what you pick from (the Garage Attendant's settings; hidden bikes marked)
 *   setupLines(card, mine) -> what the Garage Attendant's Race card buttons will put on, one line each (the settings
 *                       window's Race card tab), or [] for a card without setups
 */
export const GA_CARD_KEY = 'gaCard';
export const GA_CARD_BIKES = 3;
const NAME_MAX = 80;
const name = x => (typeof x === 'string' && x.trim() && x.length <= NAME_MAX ? x.trim() : null);
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);

export const cardSetupsKey = id => `raceCardSetups-${id}`;

export function setupsOf(card, mine = null) {
    return obj(mine) && Array.isArray(mine.bikes) ? mine : obj(obj(card)?.setups);
}

export function gaCardOf(card, mine = null) {
    const c = obj(card);
    const s = setupsOf(c, mine);
    const bikes = [];
    for (const b of Array.isArray(s?.bikes) ? s.bikes : []) {
        const bike = name(obj(b)?.bike);
        if (!bike) break;   // a gap ends the list: bike 2 before bike 3
        bikes.push({bike, wheel: name(b.wheel)});
        if (bikes.length === GA_CARD_BIKES) break;
    }
    const kit = name(obj(s?.kit)?.setup);
    return {v: 1, card: name(c?.name), cardId: name(c?.id), bikes, kit: kit ? {setup: kit} : null};
}

export function garageChoices({gaBikes, gaHidden, gaWheels, gaSetups} = {}) {
    const hidden = new Set((Array.isArray(obj(gaHidden)?.names) ? gaHidden.names : []).filter(n => typeof n === 'string').map(n => n.toLowerCase()));
    const bikes = (Array.isArray(obj(gaBikes)?.bikes) ? gaBikes.bikes : []).map(b => name(obj(b)?.name) &&
        {name: b.name.trim(), kind: name(b.wheels), hidden: hidden.has(b.name.trim().toLowerCase())}).filter(Boolean);
    const wheels = {};
    for (const [k, v] of Object.entries(obj(obj(gaWheels)?.kinds) || {})) {
        if (/^[A-Za-z]{2,12}$/.test(k)) wheels[k] = (Array.isArray(obj(v)?.wheels) ? v.wheels : []).map(name).filter(Boolean);
    }
    const setups = (Array.isArray(obj(gaSetups)?.aggs) ? gaSetups.aggs : []).map(a => name(obj(a)?.name)).filter(Boolean);
    return {bikes, wheels, setups};
}

export function setupLines(card, mine = null) {
    const g = gaCardOf(card, mine);
    if (!g.bikes.length) return [];
    const lines = g.bikes.map((b, i) => `Card bike ${i + 1}: ${b.bike}${b.wheel ? ` + ${b.wheel}` : ''}${i === 0 ? ' (you start on it)' : ' (swap to it)'}`);
    lines.push(g.kit ? `Card kit: the clothing of your setup ${g.kit.setup}` : 'Card kit: none (keep what you wear)');
    lines.push(`Card start: ${[...g.bikes].reverse().map(b => b.bike).join(', then ')}${g.kit ? `, then ${g.kit.setup}` : ''}`);
    return lines;
}

export class GaCardWriter {
    constructor({getSetting, setSetting} = {}) {
        this.getSetting = getSetting;
        this.setSetting = setSetting;
        this.last = null;   // what was last written or found there (its JSON)
    }
    async use(card, mine = null) {
        const want = gaCardOf(card, mine);
        const text = JSON.stringify(want);
        if (text === this.last) return false;
        let now = null;
        try { now = await this.getSetting(GA_CARD_KEY); } catch { /* written anyway */ }
        if (JSON.stringify(now ?? null) === text) { this.last = text; return false; }
        await this.setSetting(GA_CARD_KEY, want);
        this.last = text;
        return true;
    }
}
