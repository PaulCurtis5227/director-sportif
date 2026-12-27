/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The data object the Director Sportif publishes (docs/DS-DATA.md, v1): one per tick, the only thing a display
 * reads. Values are numbers (metric), states are short codes, words come from VOCAB; no sentences, numbers or names
 * in a word. Pure (no Sauce imports), so it is tested headless.
 *
 *   {v, ts, self, meters: {<key>: {value, state, level, ...extra}}, basics: {...}, call: {...} | null}
 */

import {teamHrWord} from './team-hr.mjs';
import {flyerWord} from './flyer.mjs';
import {rangeLevel, DEFAULT_RANGES} from './tiles.mjs';

export const DATA_VERSION = 1;
export const CHANNEL = 'director-sportif/v1';
/*
 * The same object through Sauce (v0.103.0; the user, 2026-12-19: the Grid on a phone, from Sauce's web server, got no
 * data: a BroadcastChannel only reaches pages in the same browser). The DS also puts it on your own athlete data
 * (rpc.updateAthleteData self {dsData}), so it rides Sauce's 'athlete/self' (and your nearby entry) to any device;
 * ~1.5 KB a tick. Recordings leave it out (capture.mjs). A display uses it only while the channel is silent.
 */
export const DS_ATHLETE_KEY = 'dsData';
export const SAUCE_STALE_MS = 5000;   // its ts unchanged this long: the DS window is gone (Sauce keeps the last object)

/* The data object on a Sauce athlete entry, or null (none, cleared, another version). */
export const dataFromAthlete = ad => {
    const d = ad && ad[DS_ATHLETE_KEY];
    return d && typeof d === 'object' && d.v === DATA_VERSION && d.meters ? d : null;
};

/* Sauce's copy for a display: the object while its ts keeps moving. ts is the DS PC's clock, so on another device only
   its change counts, measured on the display's own clock. */
export class SauceFeed {
    constructor() {
        this.lastTs = null;
        this.movedAt = -Infinity;
    }

    update(ad, now = Date.now()) {
        const d = dataFromAthlete(ad);
        if (!d) return null;
        if (d.ts !== this.lastTs) {
            this.lastTs = d.ts;
            this.movedAt = now;
        }
        return now - this.movedAt < SAUCE_STALE_MS ? d : null;
    }
}

/*
 * Gap is shown wheel to wheel, as riders think of it (the user, 2026-10-30: "6 inches in a tight pack"); the engine's
 * gaps stay center to center. Zwift's draft knows the bike's length (research/2026-10-30/draft-overlap.mjs): a
 * follower keeps all of it down to 1.5 m center to center, 88% at 1–1.25 m, 31% at 0–0.25 m. Below 0: overlapping.
 */
export const BIKE_LENGTH_M = 1.5;

/* The bridge call's words by state (bridge.mjs BridgeCoach); "later" takes its seconds as the call's in */
export const BRIDGE_WORDS = {
    now: () => 'bridge now',
    last: () => 'last chance to bridge',
    later: b => (b.climb ? 'bridge on the climb' : 'bridge'),
    far: () => 'too far to bridge',
    attack: () => 'attack',
    hold: b => (b.powerW ? `hold ${b.powerW}` : null),
    made: () => 'made it',
};
/*
 * In the finish a bridge you're making outranks the finish's advice ("top ten", "get a wheel", "jump in N": 85–90, which
 * would bury "hold 350"), but not "dig in", "keep going", "ease off" or firing a power-up (91+). Only go / going
 * states: "too far" and "bridge in N" stay low, or they would hold the finish calls back while nothing is happening.
 */
export const BRIDGE_FINISH_PRIORITY = 90.5;
const BRIDGE_GOING = new Set(['now', 'last', 'attack', 'hold', 'made']);
export const wheelGap = centerM => (Number.isFinite(centerM) ? centerM - BIKE_LENGTH_M : null);

/*
 * The Wheel gap tile's color (v0.57.0, the user: "move the ease off into the wheel gap meter with color coding"):
 * 'alarm' while you push into the wheel (the Blocked meter's blocked / step states: watts vanishing into it), 'good'
 * in the good seat (GAP_GOOD_M, wheel to wheel: one-gap-wheel-gap), 'warn' too close (under GAP_CLOSE_M) or drifting
 * off it (over GAP_FAR_M, the draft fading), else none. No wheel: none.
 * v0.68.0 (docs/FINDINGS.md 2026-11-16 "THE BOX IS A DRAFT CUT"): the box fades out to 3.75 m wheel gap, so the good
 * seat is 3–4 m (was 2–3.5), too close is under 2 m (the box still takes a third or more of the draft there; was 1 m),
 * drifting off over 6 m (was 5). The last wheel's "close up" (dangle.mjs) stays at 4 m: being gapped, not watts.
 */
export const GAP_GOOD_M = [3, 4];
export const GAP_CLOSE_M = 2;
export const GAP_FAR_M = 6;
export function gapLevel(wheelM, blockedState, positionState = null) {
    if (!Number.isFinite(wheelM)) return null;
    if (positionState === 'off-back') return 'alarm';   // off the back or dangling: the gap red (the user, 2026-11-09)
    if (blockedState === 'blocked') return 'alarm';   // v0.88.0: with room beside ('room') no longer red: nothing to do
    if (wheelM >= GAP_GOOD_M[0] && wheelM <= GAP_GOOD_M[1]) return 'good';
    if (wheelM < GAP_CLOSE_M || wheelM > GAP_FAR_M) return 'warn';
    return null;
}

/*
 * Every meter's states: the word a display shows (active words for advice; '' = nothing to show) and a one-line
 * help for tooltips (the long explanation, no numbers). The common states (alone, settling, coasting, warming, draftless, none)
 * show no word.
 */
const COMMON = {
    alone: {word: '', help: 'Not in a group.'},
    settling: {word: '', help: 'You just teleported: power and speed don\'t match for a few seconds.'},
    coasting: {word: '', help: 'Coasting: the draft only adds speed, it saves no pedaling watts.'},
    warming: {word: '', help: 'Filling the averaging window.'},
    draftless: {word: '', help: 'You get no draft (a TT bike in a group, or a time trial): the pack meters and their calls are off.'},
    'no-map': {word: 'no map', help: 'Sauce has no map for this road yet (a new road): gaps are unknown until you have ridden a few seconds on it, then measured from where Zwift puts you along the road.'},
    none: {word: '', help: ''},
};

export const VOCAB = {
    position: {
        ...COMMON,
        good: {word: 'stay', help: 'Good spot: within a few watts of the best spot at your speed.'},
        'sit-in': {word: 'sit in', help: 'You are on the front: sitting in behind a wheel saves this much.'},
        // v0.75.0 (PLAN §34): two meanings, two words: "split" the bunch leaving you, "gap" you and your wheel
        split: {word: 'split', help: 'In races: the bunch is leaving you: drawing away over the last 30 s while you ride under them, a hole opening in a surge with the riders beyond it going faster, or the group you rode with getting away. Go with them now, or you are dropped. No "back off" or "coast" meanwhile.'},
        shatter: {word: '', help: 'The riders ahead are splitting up. Shown, not said since v0.75.0: "split" says it when the bunch leaves you.'},
        leaving: {word: '', help: 'The riders ahead ride away from you. Shown, not said since v0.75.0: "split" says it when the bunch leaves you.'},
        bridging: {word: '', help: 'Bridging to the riders up the road: no advice about your gap to the wheel you caught meanwhile.'},
        dropping: {word: 'losing group', help: 'You are falling off the back of the group you rode with: the gap to them keeps growing. Close it now, while it is small, or you are dropped.'},
        gapping: {word: 'gap', help: 'Your gap to your wheel is past the best seat and growing: close it. (A hole in front of your wheel is a split since v0.75.0.)'},
        'too-close': {word: 'back off', help: 'Too close to the wheel: ease back to the best gap (or drift to the back of the bunch).'},
        boxed: {word: 'drift back', help: 'Boxed in close to the wheel: drift to the back, where there is room.'},
        'close-up': {word: 'close up', help: 'Too far off the wheel: close up to the best gap.'},
        'off-back': {word: 'close up', help: 'You are 10 m or more behind the wheel ahead, out of its draft, or the last of your group with the wheel 4 m+ away at race speed: close up now, or you are off the back (spoken, a gap call; the Wheel gap turns red).'},
        closing: {word: '', help: 'Off the wheel, but already closing on it: the Power level says hold or ease (v0.80.0). "Close up" comes back if it asks for more.'},
        'find-wheel': {word: 'find a wheel', help: 'Get on a wheel at the best gap.'},
        unsteady: {word: 'hold a wheel', help: 'Less draft than your gap should give: the wheel is moving about, or you are off its line. Hold one wheel, in line.'},
        'no-draft': {word: 'change wheel', help: 'This wheel gives no draft (a hand cycle or recumbent?): find another.'},
    },
    holding: {
        ...COMMON,
        hold: {word: 'hold', help: 'You spend what keeping your place needs.'},
        easy: {word: 'easy', help: 'You push more than keeping your place needs: ease off.'},
        blocked: {word: 'ease off', help: 'The extra watts go into the wheel in front: ease off.'},
        room: {word: '', help: 'The extra watts go into the wheel in front, with room beside: a few watts, nothing to say (v0.88.0).'},
        'moving-up': {word: 'moving up', help: 'Moving up through the group: the extra watts are the price of the move.'},
        drifting: {word: 'drifting', help: 'You spend less than keeping your place needs: you drift back.'},
    },
    pack: {
        ...COMMON,
        pair: {word: '', help: 'With one rider: no pack cost.'},
        front: {word: 'front', help: 'Front of the group.'},
        // v0.67.0 (docs/PLAN.md §26): Zwift's box + the draft near its cap, not the old table's tight / boxed / crowded
        room: {word: 'room', help: "Clear of the wheel's box with room ahead: the cheapest spot."},
        box: {word: 'box', help: "In the wheel's box: within about a bike length of it, in line, holding its speed. Zwift keeps back " +
             'most of the draft it shows you (about 60 W at 40 km/h). Drop back a meter, move half a lane over, or come by 3+ km/h faster.'},
        edge: {word: 'edge', help: "At the edge of the wheel's box: part of its cost."},
        group: {word: '', help: 'In the group.'},
    },
    // v0.69.0: the draft you really get, Zwift's draft less the box's cut; no words, it only reports
    net: {
        ...COMMON,
        ok: {word: '', help: ''},
    },
    // v0.90.0: steering into the rail or a rider (Zwift's red shield): the watts it costs, measured (bump.mjs); no words
    bump: {
        ...COMMON,
        none: {word: '', help: 'Not pushing into anything.'},
        contact: {word: '', help: "Steering into the rail or a rider (Zwift's red shield): it costs watts. Stop steering into it."},
    },
    // v0.96.0: altitude (Zwift's) and the climb's top (altitude.mjs); numbers only, no words
    alt: {
        ...COMMON,
        ok: {word: '', help: ''},
    },
    totop: {
        ...COMMON,
        none: {word: '', help: 'Not on a climb.'},
        climbing: {word: '', help: 'Meters of climbing left to the top of this climb; under it, the road to the top.'},
    },
    blocked: {
        ...COMMON,
        // v0.67.0 (docs/PLAN.md §26): from where the riders are (pack-box.mjs), said before you reach the box; the value is
        // the box's watts now (5 s), not spikes
        clear: {word: '', help: "Not in a wheel's box."},
        blocked: {word: 'ease off', help: "Closing on the wheel's box, or pushing into it: right behind their wheel, " +
                 'in line, Zwift keeps back most of the draft it shows you (about 60 W at 40 km/h on the wheel). No room to move over here: ease off. Coming by 3+ km/h faster skips it.'},
        // v0.68.1: already moving out of the wheel's line toward the free side: nothing to say
        stepping: {word: '', help: "Moving out of the wheel's line already: keep going."},
        // v0.88.0 (the user, 2026-12-07: "There are better ways to save .1% of watts"): with room beside, no word. "step
        // left / right" saved ~4 W for 6 s a call (11-13), ~0.7 kJ a race, about 0.1% of its work
        room: {word: '', help: "Closing on the wheel's box, with room beside: stepping out would save only a few watts, so nothing is said."},
        'blocked-left': {word: 'drop back', help: 'Stuck alongside a rider on your left: drop back, pass where there is room.'},
        'blocked-right': {word: 'drop back', help: 'Stuck alongside a rider on your right: drop back, pass where there is room.'},
    },
    passing: {
        ...COMMON,
        'too-slow': {word: 'go harder', help: 'Closing on a rider too slowly gets you held: go with 3+ km/h more, or wait.'},
        'go-wide': {word: 'go wide', help: 'In line with the rider you are closing on: go wide (1.5 m+) or with 3+ km/h more.'},
        'drop-back': {word: 'drop back', help: 'Glued to their wheel: pulling out here gets you held. Drop back to 1.5–3.5 m between wheels, pull out to the edge, come by fast.'},
        'rider-left': {word: 'block left', help: 'In a race, a rider creeping up behind you on your left: ease over into their way while they are still behind. Being held costs them far more than you.'},
        'rider-right': {word: 'block right', help: 'In a race, a rider creeping up behind you on your right: ease over into their way while they are still behind. Being held costs them far more than you.'},
    },
    gap: {
        ...COMMON,
        wheel: {word: '', help: 'From your front wheel to the back wheel in line in front of you (below 0: overlapping).'},
        beside: {word: 'beside', help: 'No rider in line: the nearest is beside you.'},
        'no-wheel': {word: '', help: 'No wheel within 25 m.'},
        'no-draft': {word: 'no draft', help: 'This wheel gives no draft (a hand cycle or recumbent?).'},
    },
    side: {
        ...COMMON,
        inline: {word: '', help: 'Left or right of the wheel in front.'},
        beside: {word: 'beside', help: 'Left or right of the nearest rider beside you (none in line).'},
        'no-wheel': {word: '', help: 'No wheel within 25 m.'},
    },
    tuck: {
        ...COMMON,
        build: {word: '', help: 'Speed still needed to supertuck (58 km/h on −3% or steeper, out of the draft).'},
        soon: {word: 'supertuck', help: 'You reach supertuck speed in that many seconds at the speed you are gaining: ' +
               'keep pedaling until then, then coast.'},
        stop: {word: 'coast', help: 'Fast enough to supertuck: stop pedaling. In a race the tuck is about as aero as the AERO power-up.'},
        rest: {word: '', help: 'Fast enough to supertuck, but not in a race (or not known yet): no call, coast if you like.'},
        tuck: {word: 'tuck', help: 'In the supertuck.'},
        draft: {word: 'in draft', help: 'No supertuck in the draft.'},
        frame: {word: 'no tuck', help: 'No supertuck on a TT or MTB frame.'},
    },
    group: {...COMMON},
    surface: {
        ...COMMON,
        pavement: {word: '', help: 'Pavement.'},
        wood: {word: 'wood', help: 'Wood: it rolls slower than pavement on road tyres.'},
        brick: {word: 'brick', help: 'Brick: it rolls slower than pavement on road tyres.'},
        cobbles: {word: 'cobbles', help: 'Cobbles: they roll slower than pavement on road tyres.'},
        dirt: {word: 'dirt', help: 'Dirt: road tyres pay a lot here; a gravel bike is faster.'},
        gravel: {word: 'gravel', help: 'Gravel: road tyres pay a lot here; a gravel bike is faster.'},
        grass: {word: 'grass', help: 'Grass: the slowest surface.'},
        sand: {word: 'sand', help: 'Sand (rolls like pavement in Zwift).'},
        snow: {word: 'ice', help: 'Ice / snow.'},
    },
    burrito: {
        ...COMMON,
        ahead: {word: '', help: 'Riders ahead of you in your race who have not fired their burrito yet (everyone got one): ' +
                'each can take your draft for 20 s. Near the front, fewer are ahead of you.'},
        cone: {word: 'move over', help: 'A burrito fired just ahead of you: no draft for 20 s in a short wedge behind it ' +
               '(up to 7 m behind their wheel, a quarter of that either side). Move a lane over, or sit 7.5 m+ back.'},
        done: {word: 'done', help: 'Nearly everyone has fired their burrito: safe to slide back into the bunch.'},
        clear: {word: '', help: 'No burrito active near you.'},
    },
    frc: {
        ...COMMON,
        ok: {word: '', help: 'Your reserve above FTP (FRC), from your power: it drains above FTP, refills below.'},
        low: {word: 'low', help: 'Under 30% of your reserve left: save it for what matters.'},
        empty: {word: 'empty', help: 'Under 10% left: above FTP you have only seconds.'},
    },
    demand: {
        ...COMMON,
        ok: {word: '', help: 'The power the ideal spot needs to stay with your group over 30 s: what the pack asks of anyone.'},
    },
    // the two levels (PLAN §31, levels.mjs): silent tiles, no calls
    level: {
        ...COMMON,
        inner: {word: '', help: 'On the best seat behind your wheel: wheel gap 2–4 m, in its line.'},
        outer: {word: '', help: 'Still drafting, off the best seat: steer to the dot.'},
        outside: {word: '', help: 'Out of the useful draft: too far back, too far aside, or past the danger line.'},
        free: {word: '', help: 'No wheel, so no draft to keep: the best line is the cheapest, the inside of a bend ahead.'},
        'no-wheel': {word: '', help: 'No wheel to sit behind.'},
    },
    draftBar: {
        ...COMMON,
        ok: {word: '', help: 'Zwift’s draft as a share of the most you can get at your size and speed: blue = what you really get, red at both ends = what the box takes.'},
        settling: {word: '', help: 'Just teleported or joined: the draft settles in a few seconds.'},
        none: {word: '', help: 'No draft to show: too slow, or your height and weight are not known yet.'},
    },
    powerLevel: {
        ...COMMON,
        ok: {word: '', help: 'The power that brings you to the best seat behind your wheel, against yours: the number is what to add or take off.'},
        jump: {word: 'jump', help: 'The gap is growing past the danger line: more than you can ride steadily brings it back.'},
        coast: {word: 'coast', help: 'Stop pedaling: drifting back slowly costs you least.'},
        'no-wheel': {word: '', help: 'No wheel to sit behind.'},
    },
    cda: {
        ...COMMON,
        model: {word: '', help: 'Your bike type × your size from the Zwift profile.'},
        yours: {word: '', help: 'The CdA you entered in settings.'},
        kept: {word: '', help: 'Measured on your rides on the bike you ride, kept by the Garage Attendant.'},
        guessed: {word: '', help: 'Your bike type × a guessed size (height or weight hidden in your profile).'},
    },
};

/*
 * The director's calls (from the Data Tap, docs/DS-DISPLAY.md step 4): their words per state. Seconds ride beside
 * the word (`in`) only where the time is the point ("climb in 90"); "move up" means now, not in 60 s.
 */
export const CALL_WORDS = {
    moveUp: {prep: 'climb', move: 'move up', hold: 'hold spot', late: 'stay in line'},
    sprint: {position: 'top ten', good: 'good spot', 'heads-up': 'sprint', 'window-prep': 'jump', windup: 'get a wheel', last: 'last wheel, be ready', 'last-go': 'jump now',
             'keep-going': 'keep going', ease: 'ease off', clear: 'safe, coast', 'ease-ftp': 'ease to FTP', window: 'you can go', 'window-aero': 'go, AERO', 'take-wheel': 'wheel, jump', 'take-wheel-light': 'wheel, jump light', 'take-wheel-medium': 'wheel, jump medium', 'take-wheel-hard': 'wheel, jump hard', 'shake-left': 'drift left', 'shake-right': 'drift right', closer: 'dig in', 'front-going': 'front going'},
    nudge: {wheel: 'ease off', front: 'sit in', line: 'get in line', crowd: 'give room'},
};

/*
 * Power-ups by the names Zwift shows (Sauce's ids -> the word), and when each is best fired at the finish
 * (engine/director.mjs SprintCoach: AERO on your jump or 15 s to go, the van 40 s, the burrito 20 s from the front,
 * the ghost just before 400 m, the arrows and the feather on your jump). Advice only: never fired for you.
 * PROVISIONAL (the user, 2026-10-16): "after I jump my hands are busy": a call on your jump comes too late (the
 * recorded presses came 1–10 s into the sprint). To come: "AERO, go go go" your reaction + press time BEFORE the
 * launch, the launch from the pack getting jumpy, the race card or your learned launch distance (docs/PLAN.md §6).
 */
export const POWERUP_NAMES = {AERO: 'AERO', DRAFTBOOST: 'VAN', NINJA: 'GHOST', UNDRAFTABLE: 'BURRITO', BOOST: 'ARROWS',
                              LIGHTNESS: 'FEATHER', ANVIL: 'ANVIL'};
const FIRE_AT_S = {AERO: 15, DRAFTBOOST: 45, UNDRAFTABLE: 20};   // the van called at 45 s (engine/director.mjs VAN_S)
const GHOST_AT_M = 400;

export const SURFACE_CALL_S = 45;
export const FEATHER_FIRE_PRIORITY = 86.5;   // over the finish's "jump in N" (86), under "you can go" (87): your jump fires it anyway
// v0.60.0: "FEATHER in 10" (the user, 2026-11-07: "FEATHER in 115" said once, then "jump in 45", "last wheel" and "you can go"
// held the line for the last minute and the feather was never heard again): a short spoken reminder over every finish call,
// FEATHER_SOON_S from the steep part, gone after FEATHER_SOON_FOR_S so it doesn't hold the line
export const FEATHER_SOON_PRIORITY = 87.5;
export const FEATHER_SOON_S = 12;
export const FEATHER_SOON_FOR_S = 4;
export const ANVIL_CALL_S = 60;   // the anvil's countdown is called from this many seconds out (v0.72.0)
export const TT_END_SHOW_S = 8;   // a time trial's "1 minute to go" stays on the line this long (v0.91.0)
export const TT_END_PRIORITY = 88;   // over the power-up calls: said as you pass each mark
/* A time trial's countdown mark (engine TtEndCount: 120 / 60 / 30 s) -> its words. */
export const ttEndWord = mark => (mark >= 120 ? `${Math.round(mark / 60)} minutes to go` : mark === 60 ? '1 minute to go' : `${mark} seconds to go`);

/* Seconds for a call: to 5 s above 20 s, whole seconds below (docs/DS-DATA.md). */
export function roundIn(secs) {
    if (!Number.isFinite(secs) || secs < 0) return null;
    return secs > 20 ? Math.round(secs / 5) * 5 : Math.round(secs);
}

/* The director's call candidates from the engine's reading, in the data object's call form. */
// the finish calls about wheels: nothing to take or shake with no draft
const WHEEL_SPRINT = new Set(['windup', 'last', 'last-go', 'take-wheel', 'take-wheel-light', 'take-wheel-medium',
                              'take-wheel-hard', 'shake-left', 'shake-right', 'closer']);

export function directorCalls(ds) {
    const out = [];
    // join the race you signed up for (v0.67.1, join-watch.mjs: set by the DS window from Sauce's event list)
    // a bike swap you started (the Swap button, v0.70.0; swap.mjs): over everything, it is what you are doing now
    if (ds && ds.swap && ds.swap.state && ds.swap.word) {
        out.push({id: 'swap', state: `${ds.swap.state}-${ds.swap.n}`, word: ds.swap.word, in: null, for: null, priority: 98});
    }
    if (ds && ds.join && ds.join.word) out.push({id: 'join', state: ds.join.state, word: ds.join.word, in: null, for: null, priority: 97});
    const draftless = !!(ds && ds.draftless);   // no draft at all: no move up, habits or wheel calls (v0.40.0)
    const m = !draftless && ds && ds.moveUp;
    if (m && CALL_WORDS.moveUp[m.state]) {
        out.push({id: 'moveUp', state: m.state, word: CALL_WORDS.moveUp[m.state],
                  in: m.state === 'prep' ? roundIn(m.secs) : null, for: null, priority: m.priority});
    }
    const c = ds && ds.card;
    // a segment card's pacing: its own type, so a jump isn't held back behind the card's other calls. The rider's own plan,
    // so in a finish it outranks the finish's advice, as a bridge does
    if (c && c.about === 'pace' && c.say) {
        out.push({id: 'pace', state: c.state, word: c.say, in: roundIn(c.inS), for: null,
                  priority: ds.finale || ds.sprint ? BRIDGE_FINISH_PRIORITY : c.priority});
    } else if (c && c.about) {
        let word = null, inS = c.inS;
        if (c.about === 'segment') {
            word = c.plan === 'skip' ? 'skip it' : c.plan === 'position' ? 'position' : c.kind === 'kom' ? 'KOM' : 'sprint';
        } else if (c.about === 'line') {
            word = c.kind === 'kom' ? 'KOM line' : 'sprint line';
            inS = c.endS;
        } else if (c.about === 'arch') {
            word = `${c.power === 'keep' ? 'keep' : 'use'} ${POWERUP_NAMES[c.held] || c.held || 'it'}`;
        } else if (c.about === 'note') {
            word = String(c.note || '').trim() || null;   // your own words, as you wrote them
        }
        if (word) out.push({id: 'card', state: c.state, word, in: roundIn(inS), for: null, priority: c.priority});
    }
    // a rough surface: called within SURFACE_CALL_S of it (600 m ahead was ~2 min at group-ride speed: "wood in 105
    // for 10" for a bridge, 2026-10-12 replay); the Surface meter shows its cost once you're on it
    const sa = ds && ds.surfaceAhead;
    if (sa && sa.inS != null && sa.inS <= SURFACE_CALL_S && VOCAB.surface[sa.surface] && VOCAB.surface[sa.surface].word) {
        out.push({id: 'surface', state: sa.surface, word: VOCAB.surface[sa.surface].word, in: roundIn(sa.inS),
                  for: roundIn(sa.forS), priority: 20});
    }
    // burritos (burrito.mjs): one fired just ahead of you, and once they're nearly all gone
    const bu = ds && ds.burrito;
    if (bu && bu.state === 'cone') {
        out.push({id: 'burrito', state: 'cone', word: 'burrito, move over', in: null, for: null, priority: 72});
    } else if (bu && bu.state === 'done') {
        out.push({id: 'burrito', state: 'done', word: 'burritos done', in: null, for: null, priority: 30});
    }
    // a flyer (flyer.mjs, v0.65.0): one or two riders riding away off the front of your group, said once per flyer
    const fl = ds && ds.flyer;
    if (fl && fl.say) {
        out.push({id: 'flyer', state: 'away', word: flyerWord(fl), in: null, for: null, priority: 74});
    }
    // a teammate with no heart rate (team-hr.mjs): said when it starts and every 2 min (some races DQ for it)
    const th = ds && ds.teamHr;
    if (th && th.say && th.names.length) {
        out.push({id: 'teamHr', state: th.state, word: teamHrWord(th), in: null, for: null, priority: th.state === 'missing' ? 74 : 30});
    }
    // the bridge you asked for (the Bridge button; bridge.mjs BridgeCoach): when to go, pacing on the way, made it
    const br = ds && ds.bridge;
    const brWord = br && BRIDGE_WORDS[br.state] ? BRIDGE_WORDS[br.state](br) : null;
    if (brWord) {
        const inFinish = !!(ds.finale || ds.sprint) && BRIDGE_GOING.has(br.state);
        out.push({id: 'bridge', state: br.state === 'hold' ? `hold-${br.powerW}` : br.state, word: brWord,
                  in: br.state === 'later' ? roundIn(br.inS) : null, for: null,
                  priority: inFinish ? BRIDGE_FINISH_PRIORITY : br.state === 'later' ? 50 : 68});
    }
    const pc = ds && ds.pacing;
    if (pc && (pc.state === 'steep' || pc.state === 'top')) {
        out.push({id: 'pacing', state: pc.state, word: pc.state === 'steep' ? 'steep' : 'over top', in: roundIn(pc.inS),
                  for: pc.state === 'steep' ? roundIn(pc.forS) : null, priority: 35});
    }
    // a bend: the inside open (move over: it gains ground): "left / right in N" (v0.67.3; "move left / right" from v0.58.0, was "inside left / right"; the user,
    // 2026-11-06: say what to do). On the outside with no way in ('outside', was "stay close": a hold-the-wheel call, not a
    // steering one, the user) or already on the inside ('inside'): nothing to steer, no call (ds.bend keeps the state)
    // ("cut the S / the bend", v0.51.0, went in v0.74.2: geometry only, it never weighed the draft lost; the user: "I was so
    // annoyed with it I had to turn off the call")
    const b = ds && ds.bend;
    if (b && b.state === 'open') {
        // "right in 10" (v0.67.3, was "move right in 10"; the user, 2026-11-16: it read as start turning in 10, when the
        // count is to the bend: be over by then). Done (v0.67.2: moved over or the inside closed) counts on in the same
        // words and state: not said again
        // key (v0.74.2): each bend its own call, so the next bend the same way is said too (the bend lane's same-words
        // wait, 10 s, held "right" back for a second right bend)
        out.push({id: 'bend', state: `open-${b.side}`, word: b.side, in: roundIn(b.inS), for: null, priority: 45,
                  ...(b.at ? {key: `bend|open-${b.side}|${b.at}`} : {})});
    }
    // the feather you hold, for the steepest 30 s ahead. The name and the seconds, no "hold" (v0.46.1; the user,
    // 2026-10-26: "hold feather in 25 is hard to parse. Maybe just feather in 25"). "FEATHER now" outranks "jump in N"
    // (Spiral Summit 2026-10-27: the Volcano's 9% kick came 320 m out, inside the jump countdown)
    const f = ds && ds.feather;
    if (f && (f.state === 'ready' || f.state === 'fire')) {
        const soon = f.state === 'ready' && Number.isFinite(f.inS) && f.inS <= FEATHER_SOON_S && f.inS > FEATHER_SOON_S - FEATHER_SOON_FOR_S;
        out.push({id: 'powerup', state: soon ? 'feather-soon' : `feather-${f.state}`, word: f.state === 'fire' ? 'FEATHER now' : 'FEATHER',
                  in: f.state === 'ready' ? (soon ? 10 : roundIn(f.inS)) : null, for: null,
                  priority: f.state === 'fire' ? FEATHER_FIRE_PRIORITY : soon ? FEATHER_SOON_PRIORITY : 50});
    }
    // the anvil you hold (v0.72.0): the 15 s ahead that drops the most; the feather's words and priorities ("ANVIL in 20",
    // "ANVIL in 10" over the finish's calls for a moment, "ANVIL now")
    // the countdown only inside ANVIL_CALL_S (the 2026-11-22 replay counted "ANVIL in 120" up the whole Jarvis climb)
    const an = ds && ds.anvil;
    if (an && (an.state === 'fire' || (an.state === 'ready' && Number.isFinite(an.inS) && an.inS <= ANVIL_CALL_S))) {
        const soon = an.state === 'ready' && Number.isFinite(an.inS) && an.inS <= FEATHER_SOON_S && an.inS > FEATHER_SOON_S - FEATHER_SOON_FOR_S;
        out.push({id: 'powerup', state: soon ? 'anvil-soon' : `anvil-${an.state}`, word: an.state === 'fire' ? 'ANVIL now' : 'ANVIL',
                  in: an.state === 'ready' ? (soon ? 10 : roundIn(an.inS)) : null, for: null,
                  priority: an.state === 'fire' ? FEATHER_FIRE_PRIORITY : soon ? FEATHER_SOON_PRIORITY : 50});
    }
    // AERO in a time trial (v0.91.0): the fastest 15 s before the next arch or the line; the anvil's words and priorities
    const ae = ds && ds.aero;
    if (ae && (ae.state === 'fire' || (ae.state === 'ready' && Number.isFinite(ae.inS) && ae.inS <= ANVIL_CALL_S))) {
        const soon = ae.state === 'ready' && Number.isFinite(ae.inS) && ae.inS <= FEATHER_SOON_S && ae.inS > FEATHER_SOON_S - FEATHER_SOON_FOR_S;
        out.push({id: 'powerup', state: soon ? 'aero-soon' : `aero-${ae.state}`, word: ae.state === 'fire' ? 'AERO now' : 'AERO',
                  in: ae.state === 'ready' ? (soon ? 10 : roundIn(ae.inS)) : null, for: null,
                  priority: ae.state === 'fire' ? FEATHER_FIRE_PRIORITY : soon ? FEATHER_SOON_PRIORITY : 50});
    }
    // a time trial's end (v0.91.0; the user: "a count down to the end. 120, 60, 30 seconds. The rider will know what to
    // do"): each mark said once as you pass it, on the line TT_END_SHOW_S
    const te = ds && ds.ttEnd;
    if (te && Number.isFinite(te.mark) && te.ageS < TT_END_SHOW_S) {
        out.push({id: 'sprint', state: `end-${te.mark}`, word: ttEndWord(te.mark), in: null, for: null, priority: TT_END_PRIORITY});
    }
    const n = !draftless && ds && ds.nudge;
    if (n && CALL_WORDS.nudge[n.state]) {
        out.push({id: 'nudge', state: n.state, word: CALL_WORDS.nudge[n.state], in: null, for: null, priority: n.priority});
    }
    const sp = ds && ds.sprint;
    if (sp) {
        const toLine = Number.isFinite(sp.toLineS) ? sp.toLineS : null;
        if (CALL_WORDS.sprint[sp.state] && !(draftless && WHEEL_SPRINT.has(sp.state))) {
            // the line's seconds only 1.5 km out: inside 1 km the bunch winds up and a cruising estimate runs long
            // (Urumaze 2026-10-06: +13 s median), and "get a wheel" means now anyway ("last wheel, be ready" is timed by the engine)
            const timed = ['position', 'good', 'heads-up'].includes(sp.state);
            // "take the wheel" is its own call type (v0.26.0: turned off without the rest of the finish); "jump in 20":
            // the seconds to the sprint window
            // v0.97.0: "front going 370": the watts to ride with them (front-go.mjs)
            const word = sp.state === 'front-going' && sp.powerW ? `front going ${sp.powerW}` : CALL_WORDS.sprint[sp.state];
            out.push({id: /^take-wheel/.test(sp.state) ? 'wheel' : 'sprint', state: sp.state, word,
                      in: sp.state === 'window-prep' || sp.state === 'window-aero' ? roundIn(sp.inS) : timed ? roundIn(toLine) : null, for: null, priority: sp.priority});
        } else if (/^fire-/.test(sp.state)) {
            const name = sp.state.slice(5);   // SprintCoach's own names: AERO, VAN, GHOST, BURRITO, ARROWS
            out.push({id: 'powerup', state: `fire-${name.toLowerCase()}`, word: `${name} now`, in: null, for: null,
                      priority: sp.priority});
        } else if (sp.state === 'prep' && sp.held && POWERUP_NAMES[sp.held] && sp.held !== 'ANVIL' && !(sp.held === 'LIGHTNESS' && f && f.state)) {
            // (not the anvil, v0.72.0: it does nothing on a flat finish; a descent ahead times it, above)
            // (a climb ahead times the feather, above: Spiral Summit 2026-10-27 said "FEATHER at jump" 1.2 km out on the
            // Volcano, and it went there; the 9% kick at 320 m was the place)
            // holding one for the finish: when to fire it (the arrows and the feather: on your jump, no seconds)
            const name = POWERUP_NAMES[sp.held];
            const at = FIRE_AT_S[sp.held];
            const inS = at != null && toLine != null ? toLine - at :
                sp.held === 'NINJA' && Number.isFinite(sp.remainingM) && toLine != null && sp.remainingM > 0 ?
                    toLine * (sp.remainingM - GHOST_AT_M) / sp.remainingM : null;
            // "AERO in 35"; with no seconds (the arrows, the feather) it goes with your jump: "FEATHER at jump"
            out.push({id: 'powerup', state: `hold-${name.toLowerCase()}`, word: roundIn(inS) != null ? name : `${name} at jump`,
                      in: roundIn(inS), for: null, priority: sp.priority});
        }
    }
    return out;
}

/* The word / help for a meter's state ('' when unknown). */
export const wordOf = (key, state) => VOCAB[key]?.[state]?.word ?? '';
export const helpOf = (key, state) => VOCAB[key]?.[state]?.help ?? '';

const WATT_METERS = new Set(['position', 'holding', 'pack', 'net', 'blocked', 'surface']);
const fin = x => (Number.isFinite(x) ? x : null);

/* One meter entry: watt meters read 0 with nothing to read, the rest null (docs/DS-DATA.md). */
/* the position level's dot color from the Power level (PLAN §34): 'jump', 'more', 'ease' (coast too) or 'hold' */
export function toneOf(pl) {
    if (!pl) return 'hold';
    if (pl.word === 'jump') return 'jump';
    if (pl.word === 'coast') return 'ease';
    return pl.diffW > 0 ? 'more' : pl.diffW < 0 ? 'ease' : 'hold';
}

function meter(key, value, state, extra = {}) {
    const v = fin(value);
    const shown = v == null && WATT_METERS.has(key) ? 0 : v;
    const [warn, alarm] = DEFAULT_RANGES[`ds-${key}`] || [null, null];
    return {value: shown, state, level: v == null ? null : rangeLevel(v, warn, alarm) || null, ...extra};
}

const DEFEND_STATE = {'on your left': 'rider-left', 'on your right': 'rider-right'};   // straight behind: no call (v0.51.0)

/*
 * The data object from one engine tick (meter-engine.mjs update -> {me, ds}). The call is added by the caller
 * (calls.mjs dsCall(data)), so it reads the same states as the meters.
 */
export function buildData({me, ds}, {now = Date.now()} = {}) {
    const s = (me && me.state) || {};
    const settling = !!ds.settling;
    const alone = !(ds.groupSize >= 2);
    // no draft at all (a TT bike, a time trial): the pack meters have nothing to say (v0.40.0)
    const draftless = !settling && !alone && !!ds.draftless;
    // a road Sauce has no map for, before its scale is learned (road-gaps.mjs): no gaps, so no pack meters (v0.50.0)
    const noMap = !settling && ds.gapSource === 'none';
    const common = settling ? 'settling' : noMap ? 'no-map' : alone ? 'alone' : draftless ? 'draftless' : null;
    const pack = x => (draftless ? null : x);

    const blockedState = common || (!ds.blocked ? 'clear' : ds.blockedSide ? `blocked-${ds.blockedSide}` :
        ds.blockedStep ? (ds.blockedStepping ? 'stepping' : 'room') : 'blocked');
    let passState = 'none';
    if (ds.passKind === 'attack') passState = ds.passAtWheel ? 'drop-back' : ds.passWide ? 'too-slow' : 'go-wide';
    else if (ds.passKind === 'defend') passState = DEFEND_STATE[ds.passWhere] || 'none';
    if (draftless) passState = 'draftless';
    const gapState = noMap ? 'no-map' : ds.noDraftWheel ? 'no-draft' : Number.isFinite(ds.gapM) ? 'wheel' : ds.beside ? 'beside' : 'no-wheel';
    const sideState = noMap ? 'no-map' : !Number.isFinite(ds.sideM) ? 'no-wheel' : ds.beside ? 'beside' : 'inline';
    const t = ds.tuck;
    // words only in a race (the user, 2026-10-30: "if the rider wants to coast, he will coast"): outside one, or not
    // known yet, the meter still reads but says nothing
    const race = !!(t && t.race === true);
    const ready = race ? 'stop' : 'rest';
    const soonS = race && t.state === 'build' && Number.isFinite(t.inS) ? roundIn(t.inS) : null;
    const tuckState = !t ? 'none' : soonS != null ? 'soon' :
        {build: 'build', ready, tucked: 'tuck', draft: 'draft', frame: 'frame'}[t.state] || 'none';
    const tuckValue = !t ? null : t.state === 'build' ? t.needKmh : t.state === 'ready' || t.state === 'tucked' ? 0 : null;
    const drag = t && t.drag && t.drag.tucked ? {
        tuck: t.drag.tucked.cda, coast: t.drag.coast ? t.drag.coast.cda : null,
        tuckS: t.drag.tucked.s, coastS: t.drag.coast ? t.drag.coast.s : null,
    } : null;

    return {
        v: DATA_VERSION,
        ts: now,
        self: !!(me && me.self),
        // the finish (v0.72.2): 'run-in' (last 1.5 km), 'sprint' (after your jump), 'done' (past the line), else null
        finale: ds.finale || null,
        meters: {
            // losing the group (v0.58.0) is said once you're out of it too: alone is exactly where it happens
            // a split is said once you're out of it too: alone is exactly where it happens
            position: meter('position', pack(ds.positionW), (common === 'alone' && ['dropping', 'split'].includes(ds.positionState) && !ds.draftless ? null : common) || ds.positionState || 'none',
                            ds.split && ds.positionState === 'split' ? {split: {kind: ds.split.kind, startWt: ds.split.startWt, fresh: !!ds.split.fresh}} : {}),
            // as Blocked: pushing into the wheel with room beside = 'room', nothing to say (v0.88.0)
            holding: meter('holding', pack(ds.holdingW), common || (ds.holdingState === 'blocked' && ds.blockedStep ? 'room' : ds.holdingState) || 'warming'),
            pack: meter('pack', pack(ds.packW), draftless ? common : ds.packState || common || 'none'),
            net: meter('net', pack(ds.netDraftW), draftless ? common : settling ? 'settling' : 'ok'),
            alt: meter('alt', fin(ds.altM), 'ok'),
            totop: meter('totop', fin(ds.toTopM), Number.isFinite(ds.toTopM) ? 'climbing' : 'none', {inM: fin(ds.topInM)}),
            bump: meter('bump', pack(ds.bumpW), settling ? 'settling' : ds.bumpState || 'none', {kj: Number.isFinite(ds.bumpKj) ? +ds.bumpKj.toFixed(1) : null}),
            // v0.79.0: net draft as a share of the most you can get, 0..1 (the Draft bar tile: Zwift's blue bar, net); on a
            // TT bike too (the user, 2026-12-04: "it should show what the draft is. In a TTT it should show the draft")
            // v0.79.1: gross = Zwift's own draft on the same scale (the bar's whole length; gross − value = the box, in red)
            draftBar: Number.isFinite(ds.netDraftQ) ? {value: ds.netDraftQ, gross: Number.isFinite(ds.draftQ) ? ds.draftQ : ds.netDraftQ,
                                                       state: 'ok', level: null} :
                {value: null, state: settling ? 'settling' : 'none', level: null},
            blocked: meter('blocked', pack(ds.blockedW), blockedState),
            passing: meter('passing', pack(ds.passKmh) ?? (common ? null : 0), passState),
            // below 0 = overlapping wheels: no word of its own (Blocked says "ease off" when it costs; the user, 2026-10-30)
            gap: meter('gap', wheelGap(ds.gapM), gapState, {centerM: fin(ds.gapM), ...(ds.gapApprox ? {approx: true} : {}),
                                                             level: gapLevel(wheelGap(ds.gapM), blockedState, ds.positionState)}),
            side: meter('side', ds.sideM, sideState),
            // "supertuck in 6": the word carries the seconds (a display word, no chime: the "coast" chime stays the call)
            tuck: meter('tuck', tuckValue, tuckState, {...(drag ? {drag} : {}),
                        ...(soonS != null ? {inS: soonS, word: `supertuck in ${soonS}`} : {})}),
            group: meter('group', ds.groupSize, 'none'),
            cda: meter('cda', ds.cda, ds.cdaState || 'model'),
            surface: meter('surface', ds.surfaceW, ds.surfaceId || 'none'),
            // burritos still to come from riders ahead of you in your race (burrito.mjs); blank when none are in play
            burrito: ds.burrito ? meter('burrito', ds.burrito.unfiredAheadN, ds.burrito.state, {firedN: ds.burrito.firedN,
                                        unfiredN: ds.burrito.unfiredN, othersN: ds.burrito.othersN}) :
                meter('burrito', null, 'none'),
            // the pack's demand (30 s): no level, it only reports; pctFtp for the note
            demand: Number.isFinite(ds.demandW) ? {value: ds.demandW, state: 'ok', level: null,
                pctFtp: ds.demandFtpW > 0 ? Math.round(ds.demandW / ds.demandFtpW * 100) : null} :
                {value: null, state: common || 'none', level: null},
            // where to sit and the power that gets you there (PLAN §31): alongM + = closer than the seat, sideM + = right
            // with no wheel (free: alone, at the front, no draft) the line costs nothing: a bend's inside, else where you are
            level: ds.level ? {value: ds.level.alongM, state: ds.level.free ? 'free' : ds.level.ring,
                               level: ds.level.boxed ? 'alarm' : ds.level.ring === 'inner' ? 'good' : null,
                               sideM: ds.level.sideM, alongM: ds.level.alongM, ring: ds.level.ring, boxed: ds.level.boxed,
                               free: !!ds.level.free, ...(ds.level.split ? {split: ds.level.split} : {}),
                               // the dot's color: what to do with power (PLAN §34), from the Power level; and its number
                               // under the dot (v0.78.0: one tile, where to go and how hard to pedal)
                               tone: toneOf(ds.powerLevel),
                               ...(ds.powerLevel ? {diffW: ds.powerLevel.diffW, ...(ds.powerLevel.word ? {word: ds.powerLevel.word} : {})} : {})} :
                {value: null, state: common || 'no-wheel', level: null},
            powerLevel: ds.powerLevel && (!common || (ds.split && common === 'alone')) ? {value: ds.powerLevel.diffW, state: ds.powerLevel.word || 'ok', level: null,
                                                    diffW: ds.powerLevel.diffW, targetW: ds.powerLevel.targetW,
                                                    ...(ds.powerLevel.word ? {word: ds.powerLevel.word} : {})} :
                {value: null, state: common || 'no-wheel', level: null},
            // no "low" / "empty" in the finish (v0.72.2; the user, 2026-11-26: "The last thing I want to hear near the end
            // of a sprint is empty. It's not like I didn't know"): the number stays
            frc: ds.frc ? {value: Math.max(0, ds.frc.leftJ) / 1000,
                           state: ds.finale ? 'ok' : ds.frc.frac < 0.1 ? 'empty' : ds.frc.frac < 0.3 ? 'low' : 'ok',
                           level: ds.finale ? null : ds.frc.frac < 0.1 ? 'alarm' : ds.frc.frac < 0.3 ? 'warn' : null,
                           frac: ds.frc.frac, lowKJ: Math.max(0, ds.frc.lowJ) / 1000} :
                {value: null, state: 'none', level: null},
        },
        basics: {
            power: fin(s.power), speed: fin(s.speed), draft: fin(s.draft), cadence: fin(s.cadence),
            // health data: your own only, never a rider you watch
            heartrate: me && me.self ? fin(s.heartrate) : null,
            grade: fin(s.grade),
        },
        call: null,
    };
}
