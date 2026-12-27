/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The race card for the route you're racing (engine/race-card.mjs, the Data Tap's, synced with its cards in
 * engine/race-cards/): picked by itself from the event's route name (a card only speaks on its own route), with your
 * plan for it from the settings window (kept on this computer: the cards hold only course facts). Besides the cards
 * that ship with the mod, the rider can import cards (a file from caffecter.com's race card maker, or written by hand):
 * kept in the settings, used exactly like the shipped ones. Pure apart from the injected loaders.
 *
 *   new RaceCards({fetchJSON, routeName: routeId -> Promise of the route's name, planFor: cardId -> plan,
 *                  imported: () -> [card…]})
 *   .call(state, {held, v}) -> the card's call now (race-card.mjs cardCall, with what it's about) or null
 *   .sprintLine(state) -> the contested intermediate sprint line within 1 km: {toLineM, key} or null
 *   .refresh() -> look again (after an import)
 */

import {loadIndex, loadCard, readyCard, cardForRoute, cardCall, sprintLineAhead, nextArchM, itemKey, usableItem, hasNewerExtras, validateCard} from './engine/race-card.mjs';

/* The cards to pick from: the shipped index's entries and the imported cards (entries carrying the card itself). */
export function cardEntries(shipped = [], imported = []) {
    return [...shipped, ...(imported || []).map(card => ({id: card.id, name: card.name, route: card.route, routeId: card.routeId ?? null, date: card.date,
                                                          imported: true, card}))];
}

/* An entry's card: an imported one is checked like a shipped one (race-card.mjs loadCard). */
export async function loadEntry(fetchJSON, entry) {
    if (!entry.card) return loadCard(fetchJSON, entry);
    return readyCard(structuredClone(entry.card), entry.id);
}

/*
 * A card file's text, imported: [the new list, message]. The card must pass the mod's own check and name its route
 * (cards only speak on their route); one with the same id replaces the old one (a card re-made for the same race).
 * The whole card is kept, items this version can't call too: updating the mod brings them back (race-card.mjs).
 */
export function importCard(text, list = []) {
    let card;
    try {
        card = JSON.parse(text);
    } catch {
        throw new Error('not a race card file (not JSON)');
    }
    const errors = validateCard(card);
    if (!card || !card.route) errors.push('no route');
    if (errors.length) throw new Error(`not a usable race card: ${errors.join(', ')}`);
    const kept = (list || []).filter(c => c.id !== card.id);
    const skipped = card.items.filter(it => !usableItem(it)).length;
    return [[...kept, card], `${kept.length < (list || []).length ? 'replaced' : 'imported'} ${card.name || card.id} (${card.route})` +
                             (skipped ? `, ${skipped} item${skipped > 1 ? 's' : ''} skipped: needs a newer Director Sportif` :
                              hasNewerExtras(card) ? ', some extras may go unused: a newer Director Sportif uses them' : '')];
}

/*
 * The route's name from Sauce's common.mjs getRoute, for RaceCards' routeName. getRoute hands back a promise until the
 * route arrives, then the route itself: once anything else in the window has looked the route up (the status panel, the
 * route ahead), a .then on it throws. That threw in the 2026-12-01 Gentil 8 race (ZRL R2): the imported card was there,
 * the lookup died, "no race card" all race. Promise.resolve takes either.
 */
export const sauceRouteName = getRoute => routeId => Promise.resolve(getRoute(routeId, {prelude: 'leadin'})).then(r => (r && r.name) || null);

export class RaceCards {
    /* segments: segment-live.mjs SegmentCards, for a free ride; leads() -> {leadS, turnLeadS}, how early to say a call. */
    constructor({fetchJSON, routeName, planFor = () => ({}), imported = () => [], segments = null, leads = () => ({}), onCard = () => {},
                 eventRoute = () => null}) {
        this.onCard = onCard;
        // the event subgroup's route (Sauce's getEventSubgroup routeId), or null while unknown: Zwift's state keeps the
        // free ride's routeId for ~30 s after joining (2026-12-24 Crepe Escape pen: 32 s), the subgroup has it at once
        this.eventRoute = eventRoute;      // (card | null, routeId): the card for an event's route, once known (ga-card.mjs)
        this.fetchJSON = fetchJSON;
        this.routeName = routeName;
        this.planFor = planFor;
        this.imported = imported;
        this.segments = segments;
        this.leads = leads;
        this.index = null;         // the shipped cards' index (loaded once)
        this.routeId = null;       // the route the card below is for
        this.card = null;          // the card for it, or null
    }

    /* Look for the card again on the next tick (an import or a removal). */
    refresh() {
        this.routeId = null;
        if (this.segments) this.segments.refresh();
    }

    /* Load the index once and the card for this route (once per route). */
    ensure(routeId) {
        if (routeId == null || routeId === this.routeId) return;
        this.routeId = routeId;
        this.card = null;
        const idx = this.index ? Promise.resolve(this.index) : loadIndex(this.fetchJSON).then(x => (this.index = x));
        idx.then(entries => {
            // a card naming Zwift's route id (card 1.3+, every card made on caffecter.com) is found at once; only one
            // without it waits for Sauce's route name, a lookup that can take a while in the pen (2026-12-25: the Race
            // card buttons lit a minute after entering it)
            const byId = cardForRoute(cardEntries(entries, this.imported()), {id: routeId, name: null});
            if (byId) return byId;
            return Promise.resolve().then(() => this.routeName(routeId)).catch(() => null)
                .then(name => cardForRoute(cardEntries(entries, this.imported()), {id: routeId, name}));
        })
            .then(entry => (entry ? loadEntry(this.fetchJSON, entry) : null))
            .then(card => {
                if (this.routeId !== routeId) return;
                this.card = card;
                try { this.onCard(card, routeId); } catch (e) { console.warn('race card', e); }
            })
            .catch(e => console.warn('race card', e));
    }

    /* Look up the card as soon as you're in an event (the pen too), before any call is wanted (meter-engine). */
    watch(s) {
        const r = this.routeOf(s);
        if (r != null) this.ensure(r);
    }

    /* The route an event is on: its subgroup's, else Zwift's state; null outside an event. */
    routeOf(s) {
        if (!s || !s.eventSubgroupId) return null;
        let r = null;
        try { r = this.eventRoute(s.eventSubgroupId); } catch (e) { r = null; }
        return r != null ? r : s.routeId ?? null;
    }

    /* The card's call now, or null: by race distance in an event, by where the segment is on the road in a free ride. */
    call(s, {held = null, v = 0, tt = false, riders = []} = {}) {
        if (s && !s.eventSubgroupId && this.segments) return this.segments.call(s, {held, v, tt, riders, ...this.leads()});
        if (this.routeOf(s) == null) return null;
        this.ensure(this.routeOf(s));
        if (!this.card) return null;
        const c = cardCall({card: this.card, plan: this.planFor(this.card.id) || {}, edM: s.eventDistance, v, held, tt, leadS: this.leads().leadS});
        return c && c.state ? c : null;
    }

    /* Meters to the next arch that gives a power-up (the feather looks no further), or null. */
    nextArch(s, {tt = false} = {}) {
        if (this.routeOf(s) == null) return null;
        this.ensure(this.routeOf(s));
        if (!this.card) return null;
        return nextArchM({card: this.card, plan: this.planFor(this.card.id) || {}, edM: s.eventDistance, tt});
    }

    sprintLine(s) {
        if (this.routeOf(s) == null) return null;
        this.ensure(this.routeOf(s));
        if (!this.card) return null;
        const l = sprintLineAhead({card: this.card, plan: this.planFor(this.card.id) || {}, edM: s.eventDistance});
        return l ? {toLineM: l.toLineM, key: itemKey(l.item)} : null;
    }
}
