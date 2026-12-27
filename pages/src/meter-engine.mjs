/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The meters from one `nearby` tick: the same reading of the pack as the Efficiency Meter Data Tap (tap.mjs onNearby,
 * renderGap / renderSide / renderPackCost / renderPosition / renderHolding), with the simple rider model
 * (rider-model.mjs) in place of the Data Tap's equipment table. Pure: no Sauce imports, so it runs headless in tests.
 *
 *   gapM          m to the wheel in line in front (aligned gaps, wheels.mjs); null with no wheel in line within GAP_MAX_M
 *   gapApprox     that gap came from positions, not Sauce's time gap (can be meters off)
 *   noDraftWheel  the wheel in line gives no draft and is the only rider within 20 m ahead (a hand cycle or recumbent
 *                 trike: riders-live.mjs DraftClassifier, learned from everyone's draft behind it). Position is
 *                 blank then: no gap off that wheel saves anything (group ride 2026-10-16: "too close: ease to
 *                 4.5–5.5 m, save ~54 W" for minutes behind a hand cycle, with 0 W of draft at any gap)
 *   sideM         you, to the right (+) or left (−) of the wheel in line, else of the nearest rider ahead beside you
 *                 (both within GAP_MAX_M)
 *   beside        sideM is measured to a rider beside you (no wheel in line)
 *   packW         watts your spot costs beyond Zwift's draft (pack-cost.mjs); null alone, in a pair or settling
 *   packNote      one line: what makes the spot cost that
 *   netDraftW     v0.69.0: the draft you really get (W): Zwift's draft (a van's boost in it) less the box's cut (packW
 *                 as computed, a pair too); null settling
 *   bumpW         v0.90.0: watts wasted bumping now (3 s): steering into the rail or a rider, measured (bump.mjs); bumpState
 *                 'none' | 'contact' (the Contact tile, named 2026-12-09), bumpKj this ride
 *   altM          v0.96.0: your altitude (m, Zwift's); toTopM the meters of climbing to the climb's top, topInM the road to
 *                 it (m), null off a climb (altitude.mjs climbTopAhead)
 *   timeTrial     2026-12-25: true when run as a time trial (a race with no draft for you, a TT bike you get no draft on,
 *                 or the event / your mode says so)
 *   cdaRead       2026-12-25, PLAN §44: your CdA read live on this bike, with its ± (cda-read.mjs): null | {cda, sd, source, bare
 *                 (socks taken out), draft, power}; worked out every CDA_EVERY_MS. Research only (no tile, no calls)
 *   packStake     v0.100.0: what the best wheel is worth now, as a share of your power: the most draft you can get at
 *                 your size and speed (predictedCap × ½ρv³) over your power (at least half your FTP, so coasting slowly
 *                 isn't "everything at stake"); null unknown. Pack calls wait under PACK_STAKE_MIN (calls.mjs)
 *   netDraftQ     v0.79.0: netDraftW as a share of the most draft you can get (predictedCap at your speed), 0..; null
 *                 settling, slow or without your height and weight (the Draft bar tile)
 *   draftQ        v0.79.1: Zwift's own draft (s.draft) on the same scale: the Draft bar's whole length, the box's cut in red
 *                 at both ends (the user, 2026-12-05: "extended by the penalty box in red at both ends")
 *   positionW     what your spot costs against the best-placed rider in your group (position.mjs), 10 s; null alone,
 *                 coasting or settling
 *   positionNote  the move that saves the most from where you sit
 *   holdingW      watts beyond what keeping your place needed, energy balance over 10 s (pair) / 20 s (3+)
 *                 (holding.mjs); null alone, settling or until the window is 80% full
 *   holdingBandW  ± band within which Holding reads as holding
 *   holdingNote   moving up / drifting back / holding place
 *   passWhere     the rider in the passing cue: 'ahead' | 'behind' | 'on your left' | 'on your right'
 *   passAtWheel   your pass starts glued to their wheel (attack)
 *   passWide      you are already 1.5 m+ out from them (attack)
 *   blockedSide   blocked alongside a rider on your 'left' | 'right', else null
 *   blockedStep   blocked on the wheel in line: the side to step to, 'left' | 'right'; null with no room (blocking.mjs stepSide)
 *   surface       the road surface under you from Zwift's map (engine/road-map.mjs), null until the map loads; dirt,
 *                 wood, brick… add their rolling resistance to every meter (2026-10-12 group ride: dirt and wooden
 *                 bridges on the front read +45 W Holding as if pavement)
 *   tuck          the supertuck (engine/supertuck.mjs): {state: 'tucked' | 'ready' | 'build' | 'draft' | 'frame', needKmh,
 *                 inS (build: seconds to tuck speed at the speed you are gaining, when within TUCK_SOON.soonS; else null),
 *                 race (raceFor: true / false / null),
 *                 drag: TuckDrag result (CdA in the tuck vs coasting, this session)} or null off a descent / settling
 *   moveUp        the climb ahead (engine/director.mjs MoveUpCoach, from the Data Tap): {state: 'prep' | 'move' |
 *                 'hold' | 'late', secs (to the foot), priority, source: 'route' | 'riders'} or null; in a group of
 *                 6+. The road ahead: your route (route-ahead.mjs, Sauce's route data: works alone, from the start,
 *                 2026-10-16 checks: the rise over the next km within ~0.7 m median) when you're on one, else the
 *                 road learned from where the riders around you rode (engine/bend-live.mjs BendMap)
 *   ahead         where the road ahead came from: 'route' | 'riders' | null
 *   sprint        the finish (engine/director.mjs SprintCoach, from the Data Tap; distance events, from 1.5 km out):
 *                 {state, priority, held (the power-up you hold), toLineS (seconds to the line along the road ahead),
 *                 remainingM, targetW (the power you can hold from here to the line leaving 3 kJ: sprintBudget)} or
 *                 null. States: position / good (1.5 km), windup (they're going), last / last-go (last wheel of a small
 *                 group), window (you can go from here), take-wheel (a rider coming past before the window), closer
 *                 (dig in), keep-going (after your jump, easing inside 200 m), shake-left / -right
 *                 (drift to shake a follower), fire-<NAME> / prep (your power-up). Advice only: never fired for you.
 *   draftQ        your draft as a share of the most you can get (engine/draft-live.mjs predictedCap), or null
 *   card          the race card's call (race-cards-live.mjs RaceCards; the card for this route, your plan): {about:
 *                 'segment' | 'line' | 'arch' | 'note', kind (sprint / kom / …), plan, power, held, note, inS (seconds to
 *                 the item), endS (to a segment's line), priority, state} or null
 *   surfaceW      watts the surface under you costs your tyres beyond pavement (0 on pavement), surfaceId
 *   surfaceAhead  the next non-pavement stretch within 600 m (along your route past junctions): {surface, inS, forS}
 *                 or null; forS null when its end isn't known (off a route, it runs past this road's end)
 *   bend          a bend ahead (engine/bend-live.mjs bendCue, from the Data Tap; v0.40.0): {state: 'open' (the inside
 *                 is open: moving over gains ground) | 'outside' (you're on the outside, no way in) | 'inside' (on the
 *                 inside already; v0.58.0, from your place on the road, so alone too), side ('left' |
 *                 'right', the bend's way), inS, moveM, gainM, lossM, at (the bend's start on the map, "x,y" cm:
 *                 each bend its own call, v0.74.2)} or null; the same state two ticks running. (v0.51.0's sCurve,
 *                 "cut the S / the bend" from geometry alone, went in v0.74.2: it never weighed the draft lost)
 *   anvil         the anvil you hold (v0.72.0), for the 15 s ahead that drops the most: {state ready / fire / wait, dropM, inS}
 *   feather       the feather power-up you hold, for the steepest 30 s ahead (engine/powerup-cue.mjs featherCue, from
 *                 the Data Tap; v0.41.0): {state: 'ready' | 'fire', inS (to the steepest part), grade} or null
 *   pacing        the climb ahead (engine/pacing-cue.mjs, from the Data Tap): {state: 'steep' (a steep part ahead:
 *                 inS to it, forS how long it lasts, grade) | 'top' (the crest close while climbing: inS)} or null
 *   frc           your anaerobic reserve (engine/frc-live.mjs, the Data Tap's model): {leftJ, frac, lowJ} or null
 *                 (needs your FTP: the settings', else your Zwift profile's)
 *   nudge         a habit worth changing (engine/director.mjs NudgeCoach, from the Data Tap): {state: 'wheel' (pushing
 *                 into the wheel for nothing, 30 s) | 'front' (on the
 *                 front of a group of 6+, 20 s) | 'line' (off the wheel in a small group, 15 s), priority} or null;
 *                 each kind then rests 5 min, all nudges 1 min; quiet before a climb, in the finish, under a power-up
 *   cda           the CdA in use; cdaSource says where it comes from
 *   groupSize     riders in your group (chained ≤ 1 s apart), you included
 *   draftless     you get no draft at all (draftless.mjs: 0 W on a wheel for 10 s at 25 km/h+; a TT bike, a time trial): the pack
 *                 meters read 'draftless' and their calls stop (ds-data.mjs)
 *   settling      you just teleported (group hop): power and speed don't match for ~15 s
 */

import {RHO, G} from './engine/model/constants.mjs';
import {heightOf} from './engine/model/physics.mjs';
import {escalatorsAsRidden} from './engine/model/escalators.mjs';
import {BumpWatch} from './bump.mjs';
import {CdaRead, cdaRecordOf} from './cda-read.mjs';
import {BikeKindWatch} from './bike-kind.mjs';
import {climbTopAhead} from './altitude.mjs';
import {freshEntries, DraftClassifier} from './engine/riders-live.mjs';
import {wheelsAhead, gapBehind} from './engine/wheels.mjs';
import {RoadGaps} from './engine/road-gaps.mjs';
import {GapCurve, groupLayout} from './engine/gap-curve.mjs';
import {packSituation, packCostW, packCostNote, packCostState, UNIT_PER_M} from './engine/pack-cost.mjs';
import {TeleportGuard} from './engine/teleport.mjs';
import {powerComponents} from './engine/physics.mjs';
import {spotCost, PositionSmoother, POSITION_TAU_S, positionAdvice, positionState, noDraftSpot, GapWatch, DemandMeter, packDemandW, COAST_W, NO_DRAFT_NOTE}
    from './engine/position.mjs';
export {NO_DRAFT_NOTE};
import {HoldingMeter, holdingW, GroupMotion, HOLD_PAIR_S, HOLD_PACK_S, MOTION_MS} from './engine/holding.mjs';
import {BlockWatch, blockedNote, besideRider, stepSide, passSituation, passNote, PassWatch, WIDE_M, GO_KMH} from './engine/blocking.mjs';
import {surfaceExtraCrr} from './engine/road-map.mjs';
import {tuckState, TuckDrag} from './engine/supertuck.mjs';

/*
 * "supertuck in N" (the user, 2026-10-30: "pedal on" 6–13 km/h short on a descent that never got there meant nothing):
 * seconds to tuck speed at the speed you gained over the last windowS, shown only when it's within soonS.
 */
export const TUCK_SOON = {windowS: 3, minGainKmhS: 0.2, soonS: 15};
export const TT_DRAFT_W = 5;          // a draft this big (draftless.mjs DRAFT_SOME_W): you're not on a TT bike
export const TT_DRAFT_MS = 120000;    // ... for two minutes after it
export const CDA_EVERY_MS = 10000;   // 2026-12-25, PLAN §44: the CdA read worked out every 10 s (it sorts up to an hour of states)

/*
 * v0.66.2 (2026-11-12 ToW stage 3, the user: "The super tuck messages were wrong. I was never going to hit the needed
 * speed."): the straight-line gain said "supertuck in 7–12" on a −5% descent at ~180 W and you topped out at 54 km/h
 * (twice), 49.8 the third time. Now the seconds come from riding the road ahead at your power: speed stepped every
 * REACH_STEP_S from P = (½ρ·CdA·v² + m·g·(Crr + grade))·v, the grade from the profile ahead (alt over ±20 m) or the
 * grade now off a profile. No speed within soonS = no countdown. Drafting doesn't count (no tuck in the draft).
 */
const REACH_STEP_S = 0.5;
export function tuckReachS({kmh, targetKmh, power, model, grade = 0, ahead = null, maxS = TUCK_SOON.soonS}) {
    if (!(model && model.massKg > 0 && model.cda > 0) || !Number.isFinite(kmh) || !Number.isFinite(targetKmh)) return null;
    const pts = Array.isArray(ahead) ? ahead.filter(p => Number.isFinite(p.d) && Number.isFinite(p.alt)) : [];
    const altAt = d => {
        if (!pts.length || d > pts.at(-1).d) return null;
        let i = 0;
        while (i + 1 < pts.length && pts[i + 1].d < d) i++;
        const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
        return b.d > a.d ? a.alt + (b.alt - a.alt) * (d - a.d) / (b.d - a.d) : a.alt;
    };
    const gradeAt = d => {
        const lo = altAt(Math.max(0, d - 20)), hi = altAt(d + 20);
        return lo != null && hi != null ? (hi - lo) / (d + 20 - Math.max(0, d - 20)) : grade;
    };
    const P = Math.max(0, power || 0), m = model.massKg, crr = model.crr || 0.004;
    let v = kmh / 3.6, d = 0;
    const target = targetKmh / 3.6;
    for (let t = 0; t <= maxS; t += REACH_STEP_S) {
        if (v >= target) return t;
        const f = P / Math.max(v, 1) - 0.5 * RHO * model.cda * v * v - m * G * (crr + gradeAt(d));
        v = Math.max(0.5, v + f / m * REACH_STEP_S);
        d += v * REACH_STEP_S;
    }
    return null;
}
import {BendMap, RoadRails, railLanes, lateralSituation, bendCue, bendsAlong, BEND_LOOK_M, BEND_LOOK_S, BEND_MIN_DEG} from './engine/bend-live.mjs';
import {SPRINT_PRIORITY, MoveUpCoach, SprintCoach, IntermediateCoach, NudgeCoach, decelAt, ftpKick, sprintWheels, fastCloser, sprintSettled, SETTLED, KEEP_GOING_M, lateralDepth}
    from './engine/director.mjs';
import {predictedCap, crowdingCue} from './engine/draft-live.mjs';
import {featherCue, FeatherPick, anvilCue, AnvilPick, ttAeroCue, AeroPick, TtEndCount} from './engine/powerup-cue.mjs';
import {withSpeeds, secsAlong} from './route-ahead.mjs';
import {pacingCue, climbAhead, ClimbClock} from './engine/pacing-cue.mjs';
import {DraftlessWatch} from './draftless.mjs';
import {WheelPick} from './wheel-pick.mjs';
import {DangleWatch} from './dangle.mjs';
import {RideAwayWatch} from './ride-away.mjs';
import {FlyerWatch} from './flyer.mjs';
import {leads} from './engine/wheels.mjs';
import {FrontGo, FRONT_GO} from './front-go.mjs';
import {BridgeWatch, BridgeCoach} from './bridge.mjs';
import {DropWatch} from './drop-watch.mjs';
import {planBridge} from './bridge-plan.mjs';
import {BIKE_LENGTH_M} from './ds-data.mjs';
import {BurritoWatch} from './burrito.mjs';
import {TeamHrWatch, isTeammate, teamTag} from './team-hr.mjs';
import {aroundYou} from './outcome.mjs';
import {positionLevel, freeLevel, PowerLevel, gradeAlong, splitPower} from './levels.mjs';
import {SplitWatch, WheelGapWatch, splitRiders} from './split-watch.mjs';

const STEP_KEEP_S = 10;   // the way out of a block stays the same side this long
const STEP_SWITCH_S = 2;  // ...and changes only when that side has been taken this long in a row (v0.66.0)
// v0.68.1 (the user, 2026-11-19 5:29: "a step left message when I was on the left rail"): you were already steering left at
// 0.7 m/s (road 119, 85.0 -> 88.0 in 6 s) when the call came, and heard it about a second later at the rail. Moving that
// way at this speed already (over the last LANE_V_S) = stepping: no call, the state 'stepping'
export const STEP_DOING_MS = 0.3;
// the levels' wheel (v0.75.0): yours while it gives half the best draft, until another has been the pick for 3 s
export const LEVEL_PICK = {stickyS: 3, stickyShare: 0.5};
export const LANE_V_S = 1.5;
import {FrcBalance, FRC_DEFAULT_KJ} from './engine/frc-live.mjs';
import {remainingOnSurface, profileAheadOnMap, RoadTraffic, roadPercent} from './engine/road-map.mjs';
import {SURFACES} from './engine/surfaces.mjs';
import {riderModel} from './rider-model.mjs';

const FEATHER_ROAD_M = 15000;
const BEND_MOVED_M = 0.5;   // moved this far toward the inside since a bend call: it has done its job (v0.67.0)
const BEND_MOVED_S = 10;    // ...or in this long before it
const BEND_SAME_CM = 1500;  // a bend starting within 15 m of one called before is that bend (v0.73.0)...
const BEND_SAME_S = 60;     // ...within this long
const BEND_MIN_WARN_S = 4;  // a bend call starts only with this much warning: less is too late to act on (v0.73.0)
const BEND_RUN_END_S = 0.5; // a called bend's countdown ends this close to its start (v0.67.2)

/*
 * How far along the road ahead (m) the point xy (world, cm) is: projected on the nearest stretch of pts
 * ([{d, xy}], road-map.mjs profileAheadOnMap), within maxCm of it; null when it isn't on the road ahead.
 */
export function distanceAlong(pts, xy, maxCm = BEND_SAME_CM) {
    if (!Array.isArray(pts) || !xy) return null;
    let best = null;
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (!a.xy || !b.xy) continue;
        const ux = b.xy[0] - a.xy[0], uy = b.xy[1] - a.xy[1], L2 = ux * ux + uy * uy;
        const f = L2 > 0 ? Math.max(0, Math.min(1, ((xy[0] - a.xy[0]) * ux + (xy[1] - a.xy[1]) * uy) / L2)) : 0;
        const off = Math.hypot(a.xy[0] + f * ux - xy[0], a.xy[1] + f * uy - xy[1]);
        if (off <= maxCm && (!best || off < best.off)) best = {off, d: a.d + f * (b.d - a.d)};
    }
    return best ? best.d : null;
}
/*
 * Off the back (v0.60.0; the user, 2026-11-07: "close up" read as "I'm drifting off the back", shown 30 s+ and never
 * spoken): Position's close-up with the wheel ahead OFF_BACK.minM+ away (out of its draft) for OFF_BACK.holdS is a
 * don't-get-dropped call, not an efficiency word. 2026-11-07 race: 15–22 m off a group of six for three minutes
 * (27:46–30:40) with no call: the gap yo-yoed, so "losing group" (it needs 6 m of growth in 30 s) never fired.
 */
export const SPLIT_SAY_S = 8;   // a split's word is a call only in its first seconds: said once, the level carries it after (PLAN §34)
/* v0.77.1 (2026-12-03 free ride, riding easy on purpose: 63 splits, 36 "split" said in an hour; "excessive"): a split only
   in a race (raceFor true: a race event, or Practice race), a hole (GapWatch) or a drop (DropWatch) only once it has lasted
   SPLIT_HOLD_S (most were 0–15 s; SplitWatch's slow / surge have their own holds). Races 14 -> 12 said in 1.7 h, the
   11-29 drop still called (research/2026-12-03/ride-check.mjs, 2026-11-29/split-replay.mjs). Not "once a minute": the
   11-29 drop came 47 s after a short split. */
export const SPLIT_HOLD_S = 5;
/* v0.79.0: you are still turning (a bend's next call waits) when Zwift's heading turns TURN_NOW_DEG_S+ over TURN_NOW_S */
export const TURN_NOW_S = 2, TURN_NOW_DEG_S = 6;
// a bend waits while a turn the other way this big comes first on the road (v0.102.0; 2026-12-17 37:57, "right in 6" on
// Makuri while a 29° left still came first, turned at ~4°/s: under TURN_NOW_DEG_S, under BEND_MIN_DEG; the right 9 s on)
export const BEND_AGAINST_FIRST_DEG = 20;
/* The rough stretch ahead worth a surface call, or null: not the surface you're on now (rough), its next stretch waits. */
export function surfaceToCall(rough, ahead) {
    return ahead && !(rough && ahead.surface === rough) ? ahead : null;
}
/* A turn the other way of BEND_AGAINST_FIRST_DEG+ starts before bend x and isn't behind you (along = bendsAlong). */
export function otherWayFirst(along, x) {
    return along.some(y => y !== x && y.startM < x.startM && y.endM > 0 && y.right !== x.right &&
                           Math.abs(y.angleDeg) >= BEND_AGAINST_FIRST_DEG);
}
// the feather's countdown: said once its target has held still this long and is this close (v0.79.0)
export const FEATHER_SETTLE_S = 3, FEATHER_SAY_S = 30;
/* The Position level's seat stays on the road (v0.77.1; the user, 2026-12-03: "a position arrow point left when pinned
   left"): a wheel's line or a bend's inside past the rails learned there (RoadRails) is drawn at the rail, and within
   RAIL_NEAR_M of a rail the level never asks you further toward it. */
export const RAIL_NEAR_M = 0.3;
export const OFF_BACK = {minM: 10, holdS: 3};   // the feather looks up the whole climb (or to the next arch): Alpe du Zwift is 12 km

/*
 * World z (cm) -> altitude (m), learned from your own state: Sauce's altitude is (z − seaLevel) / 100 × the world's
 * slope scale (Watopia 0.5, New York 0.75, London 1), so two of your ticks ALT_FIT_DZ apart in z give it exactly. For
 * the road's profile from Zwift's map (road-map.mjs profileAheadOnMap) when Sauce has no route: 2026-11-04 the map
 * matched the road ridden within 0.22 m of rise per km (research/2026-11-04/map-profile.mjs).
 */
export const ALT_FIT_DZ = 200;
export class AltitudeScale {
    constructor() {
        this.ref = null;
        this.fit = null;
    }

    update(s) {
        if (!s || !Number.isFinite(s.z) || !Number.isFinite(s.altitude) || s.portal) return;
        if (this.ref && this.ref.courseId !== s.courseId) this.ref = this.fit = null;
        if (!this.ref) {
            this.ref = {z: s.z, alt: s.altitude, courseId: s.courseId};
            return;
        }
        const dz = s.z - this.ref.z;
        if (Math.abs(dz) >= ALT_FIT_DZ) {
            const k = (s.altitude - this.ref.alt) / dz;
            this.fit = {k, a: s.altitude - k * s.z};
        }
    }

    /* z -> altitude, or null until you've climbed or descended a little on this course. */
    zToAlt() {
        const f = this.fit;
        return f ? z => f.a + f.k * z : null;
    }
}

export const SETTLING_NOTE = 'teleported: settling';
export const COASTING_NOTE = 'coasting: draft only adds speed';
export const DESCENT_NOTE = 'fast descent: the draft mostly adds speed, your gap closes by itself';
export const POSITION_DESCENT = {kmh: 45, grade: -0.02};   // Position quiet this fast on a descent this steep (v0.60.1)
export const ALONE_NOTE = 'not in a group';
// Beyond this there is no wheel to speak of (no draft left; pack-cost.mjs reads the wheel in line within 25 m too).
export const GAP_MAX_M = 25;
// the finish calls the front going (front-go.mjs) may replace: waiting ones only
const FRONT_GO_OVER = new Set(['none', 'position', 'good', 'heads-up', 'window-prep', 'prep', 'shake-left', 'shake-right']);
export const FINALE_M = 1500;   // the finish calls' stretch (SprintCoach's "top ten" starts 1.7 km out)

/* The rider the meters are for: you when Sauce knows you, else the rider being watched. */
export function meterRider(all) {
    return all.find(x => x && x.self) || all.find(x => x && x.watching) || null;
}

/*
 * Holding's state follows the cause (docs/DS-DATA.md, the user 2026-10-16): over the band because you're blocked ->
 * 'blocked' (never "easy": the fix is to steer out), while moving up -> 'moving-up' (the price of the move), else
 * 'easy'; within the band 'hold'; under it 'drifting'. null value -> 'warming'.
 */
export function holdingStateOf(w, bandW, blocked, rel) {
    if (w == null) return 'warming';
    if (w > bandW) return blocked ? 'blocked' : rel != null && rel > MOTION_MS ? 'moving-up' : 'easy';
    if (w < -bandW) return 'drifting';
    return 'hold';
}

export const THROUGH_S = 3;   // moving up through your group: your speed over theirs, averaged this long (calls.mjs THROUGH_KMH)

export class MeterEngine {
    /*
     * gapCurve: the draft-by-gap curve (gap-curve.mjs: crude steps, no learning).
     * modelFor(entry): the rider model for the meter rider (default: a road bike × their profile size).
     * roadMap: Zwift's road surfaces (engine/road-map.mjs RoadMap); none = everything is pavement.
     * routeAhead: your route's profile (route-ahead.mjs RouteAhead); none = the road learned from the riders only.
     * raceCards: the race card for your event's route (race-cards-live.mjs RaceCards); none = no card calls.
     * fitnessFor(me): {ftpW, frcJ, pMaxW (null: 4.5 × FTP)} for the FRC meter and the bridge (default: the Zwift profile's FTP, 15 kJ).
     * raceFor(me): true in a race event (Zwift's race physics), false outside one, null not known yet. The supertuck
     * pays only in races (Zwift Insider: about as aero as the AERO power-up there; outside races no drag cut, measured).
     */
    // the model's draft curve, not learning in the race (docs/PLAN.md §35 step 3; the Data Tap's learns)
    constructor({gapCurve = new GapCurve({learn: false}), modelFor = me => riderModel({athlete: me.athlete}), roadMap = null,
                 routeAhead = null, raceCards = null,
                 fitnessFor = me => ({ftpW: me.athlete && me.athlete.ftp, frcJ: FRC_DEFAULT_KJ * 1000}),
                 raceFor = () => null, ttFor = () => null, noDraftFor = () => null} = {}) {
        this.noDraftFor = noDraftFor;   // noDraftFor(me): true when the event's rule gives nobody a draft (the rule, not your bike)
        this.ttFor = ttFor;   // ttFor(me): true in a time trial / race of truth by the event (no drafting, TT type) or your mode
        this.aeroPick = new AeroPick();   // v0.91.0: AERO in a time trial, at the fastest 15 s before the next arch / the line
        this.ttEnd = new TtEndCount();    // v0.91.0: "2 minutes / 1 minute / 30 seconds to go" in a time trial
        this.interCoach = new IntermediateCoach();   // ease off / to FTP at a contested intermediate sprint (race card)
        this.fitnessFor = fitnessFor;
        this.raceFor = raceFor;
        this.frcBalance = new FrcBalance();   // yours (a camera change doesn't touch it: it reads your ticks only)
        this.raceCards = raceCards;
        this.gapCurve = gapCurve;
        this.modelFor = modelFor;
        this.roadMap = roadMap;
        this.routeAhead = routeAhead;
        this.athleteId = null;
        this.draftClass = new DraftClassifier();   // about the other riders: kept across camera changes
        this.tuckDrag = new TuckDrag();             // your tucks this session (a camera change doesn't matter: own ticks only)
        this.bendMap = new BendMap();               // the road, learned from where every rider rode: kept across camera changes
        this.rails = new RoadRails();               // where the rails are, spot by spot, from where every rider rode (v0.67.0)
        this.roadGaps = new RoadGaps();             // roads Sauce has no map for (its gaps all 0): kept across camera changes
        this.altScale = new AltitudeScale();        // your z -> altitude (the map's road profile off a route)
        this.roadTraffic = new RoadTraffic();       // where the riders went (the map's way at a junction off a route)
        this.gapSource = 'sauce';
        this.teamHrWatch = new TeamHrWatch();       // no heart rate in your race (team-hr.mjs): one for the window's life
        this.startRider();
    }

    /* Seconds until you reach tuck speed at the rate you're gaining it (your last TUCK_SOON.windowS), when within soonS; else null. */
    tuckIn(s, needKmh, reach = null) {
        const h = this.tuckSpeeds;
        if (Number.isFinite(s.worldTime) && Number.isFinite(s.speed) && (!h.length || s.worldTime > h.at(-1).wt)) {
            h.push({wt: s.worldTime, kmh: s.speed, power: s.power || 0});
        }
        while (h.length > 2 && h[1].wt <= s.worldTime - TUCK_SOON.windowS * 1000) h.shift();
        if (!(needKmh > 0) || h.length < 2) return null;
        const dt = (h.at(-1).wt - h[0].wt) / 1000;
        if (dt < TUCK_SOON.windowS - 1) return null;
        const gain = (h.at(-1).kmh - h[0].kmh) / dt;
        if (gain < TUCK_SOON.minGainKmhS) return null;
        // v0.66.2: reachable at your power on the road ahead (tuckReachS), not the gain drawn on in a straight line
        if (reach && reach.model) {
            const power = h.reduce((t, x) => t + x.power, 0) / h.length;
            return tuckReachS({kmh: s.speed, targetKmh: s.speed + needKmh, power, model: reach.model, grade: s.grade || 0, ahead: reach.ahead});
        }
        const inS = needKmh / gain;
        return inS <= TUCK_SOON.soonS ? inS : null;
    }

    /* A different rider (a camera change): their teleports, windows and smoothing start over. */
    startRider() {
        this.teleport = new TeleportGuard({newcomers: false});
        this.roadGaps.restart();
        this.position = new PositionSmoother();
        this.tuckSpeeds = [];
        this.posQuietWt = null;   // the last tick of a gap opening / shatter: Position gives no advice for POSITION_TAU_S after
        this.posGapOn = false;    // that was the last tick (the next one starts Position over)
        this.gapWatch = new GapWatch();   // a hole opening in front of your wheel (or the next): about to be gapped
        this.rideAway = new RideAwayWatch();   // the group ahead leaves or splits: no "ease off" / "back off" then
        this.flyerWatch = new FlyerWatch();    // one or two riders riding away off your group's front (v0.65.0): "flyer"
        this.bridge = new BridgeWatch();       // you're closing on riders up the road: no gap advice to the wheel you caught
        this.dropWatch = new DropWatch();      // you're losing the group you rode with (drop-watch.mjs): a split since v0.75.0
        this.splitWatch = new SplitWatch();    // PLAN §34: the bunch leaving you, slow (a climb's drift) or in a surge
        this.wheelGap = new WheelGapWatch();   // PLAN §34: "gap", you and your wheel only
        this.splitFrom = null;                 // when the split showing now began (wt): its word once, at the start
        this.splitSeen = null;                 // when the hole / drop now seen began (wt): SPLIT_HOLD_S
        this.headings = [];                    // your heading lately [{wt, h (deg)}]: turningNow
        this.bridgeCoach = new BridgeCoach();  // the bridge call, while bridgeArmed (the window's Bridge button)
        // a teammate (or you) in your race with no heart rate: made once (constructor), never here. v0.63.1: the window
        // keeps it for "I know", and this runs again on the first tick (a new rider), so a fresh one here left "I know"
        // acknowledging a watch nobody read: the banner couldn't be cleared (the user, 2026-11-09). It resets itself per event.
        this.burritoWatch = new BurritoWatch();   // burritos fired in your event: the cone ahead, how many are still to come
        this.accel = null;    // {wt, kmh, a}: your acceleration (km/h per s, ~2 s), to time-align the passing cue's speeds
        this.gapFor = null;               // whose (a camera change starts it fresh)
        this.throughPts = [];             // [{wt, d}]: you minus your group's speed (through())
        this.demand = new DemandMeter();  // the pack's demand: the ideal spot's power to hold your group, 30 s
        this.holding = new HoldingMeter();
        this.motion = new GroupMotion();
        this.block = new BlockWatch();
        this.pass = new PassWatch();
        this.wheelHist = [];   // [{wt, id, gap}]: the wheel in line, ~4 s, for how fast you're really closing on it
        this.moveUpCoach = new MoveUpCoach();
        this.featherPick = new FeatherPick();   // the feather's target held where it is on the road (spent once passed)
        this.anvilPick = new AnvilPick();       // the anvil's the same (v0.72.0)
        this.climbClock = new ClimbClock();   // how long you've been climbing ("over top" only after a real climb)
        this.wheelPick = new WheelPick();
        this.levelPick = new WheelPick(LEVEL_PICK);   // the levels' wheel: sticky (v0.75.0)
        this.powerLevel = new PowerLevel();   // PLAN §31: the power that gets you to the seat (levels.mjs)
        this.dangleWatch = new DangleWatch();   // last of your group, the wheel opening: "close up" earlier (v0.61.0)   // your wheel: in line, or up to 1 m aside (v0.60.1)
        this.draftlessWatch = new DraftlessWatch();   // you get no draft at all (a TT bike, a time trial): pack calls off
        this.bumpWatch = new BumpWatch();   // v0.90.0: steering into the rail or a rider
        this.bikeKind = new BikeKindWatch();   // v0.98.0: road or TT after a swap, from the balance BumpWatch measures
        this.cdaRead = new CdaRead();   // 2026-12-25, PLAN §44: your CdA read live with its ± (cda-read.mjs; PLAN §44); reset on a swap
        this.cdaKey = null; this.cdaShown = null; this.cdaAt = -Infinity;
        this.cdaNotes = [];   // the reads of bikes just left, for the recording (meters.mjs drains them)
        this.bendLast = null;                 // the bend cue's state last tick (called once it holds two ticks)
        this.sprintCoach = new SprintCoach();
        this.frontGo = new FrontGo();   // v0.97.0: the front of your group going (front-go.mjs)
        this.nudgeCoach = new NudgeCoach();
        this.pace = null;     // {wt, vFlat, power}: your flat speed and effort, smoothed, for the seconds ahead
        this.holdClass = 0;   // 1 = alone, 2 = with one rider, 3 = group of 3+: Holding restarts when it changes
        this.laneHist = []; this.laneKey = null;   // your sideways track (v0.68.1: stepping already)
    }

    /* One tick: the meter rider's entry and their meters, or null with nobody to read. */
    /*
     * The side to step to: once called it stays through the block while it is free (STEP_KEEP_S after the last time
     * asked), and through a moment it isn't: only taken for STEP_SWITCH_S in a row does it change (v0.66.0; the user,
     * 2026-11-11: "a lot of text going up that just couldn't make up its mind. left, right, ease off": 5:02–5:05 a
     * rider on the edge of the taken zone made it ease off, step right, step left in 3 s).
     */
    /* Which way you are turning now: 'right' | 'left' | null (Zwift's heading, degrees, falls turning right: 2026-12-04 tracks). */
    turningNow(s) {
        if (!Number.isFinite(s.heading) || !Number.isFinite(s.worldTime)) return null;
        const h = this.headings;
        if (h.length && s.worldTime < h.at(-1).wt) h.length = 0;   // time went back: a new ride or a replay
        h.push({wt: s.worldTime, h: s.heading});
        while (h.length && s.worldTime - h[0].wt > TURN_NOW_S * 1000) h.shift();
        const dt = (s.worldTime - h[0].wt) / 1000;
        if (dt < 1) return null;
        const d = ((h[0].h - s.heading + 540) % 360) - 180;   // + = turned right
        return Math.abs(d) / dt >= TURN_NOW_DEG_S ? (d > 0 ? 'right' : 'left') : null;
    }

    stepFor(entries, me) {
        const wt = me.state.worldTime, was = this.stepWas;
        const kept = was && wt - was.wt <= STEP_KEEP_S * 1000 ? was.side : null;
        const side = stepSide(entries, me, undefined, {keep: kept, edges: this.rails.edgesAt(me.state)});   // v0.77.1: the rails learned here
        if (kept && side !== kept) {   // the called side isn't free now (taken, or no room either way)
            this.stepAgainst ??= wt;
            if (wt - this.stepAgainst < STEP_SWITCH_S * 1000) {
                this.stepWas = {side: kept, wt};
                return kept;
            }
        }
        this.stepAgainst = null;
        this.stepWas = side ? {side, wt} : was;
        return side;
    }

    /* Your speed over your group's, km/h, averaged over THROUGH_S (null when there's nothing to compare: it starts over). */
    through(wt, d) {
        if (!Number.isFinite(d) || !Number.isFinite(wt)) {
            this.throughPts = [];
            return null;
        }
        this.throughPts.push({wt, d});
        while (this.throughPts.length && this.throughPts[0].wt < wt - THROUGH_S * 1000) this.throughPts.shift();
        return this.throughPts.reduce((a, x) => a + x.d, 0) / this.throughPts.length;
    }

    /* A swap or a new bike / wheels setting: the bike just left's read is kept for the recording, then the read starts over. */
    cdaSwap() {
        const [bike, wheels] = (this.cdaKey || '|').split('|');
        const note = cdaRecordOf(this.cdaRead.read({socks: !!this.cdaSocks}), {bike: bike || null, wheels: wheels || null, why: 'swap'});
        if (note) this.cdaNotes.push(note);
        this.cdaRead.reset();
        this.cdaShown = null;
    }

    update(all) {
        if (!Array.isArray(all)) return null;
        const me = meterRider(all);
        if (!me || !me.state) return null;
        if (me.athleteId !== this.athleteId) {
            this.athleteId = me.athleteId;
            this.startRider();
        }
        const s = me.state;
        const v = (s.speed || 0) / 3.6;
        const power = s.power || 0;
        // on a road Sauce has no map for, its gaps are all 0: measured from the road completion instead, or none (road-gaps.mjs)
        const fixed = this.roadGaps.update(all, me);
        if (fixed.source !== this.gapSource) {   // what the watches saw on the other side of the change means nothing now
            this.gapSource = fixed.source;
            this.gapWatch.reset();
            this.rideAway.reset();
            this.flyerWatch.reset();
            this.bridge.reset();
            this.dropWatch.reset();
            this.splitWatch.reset();
            this.wheelGap.reset();
            this.offBackFrom = null;
            this.dangleWatch.reset();
            this.wheelPick.reset();
            this.levelPick.reset();
            this.powerLevel.reset();
            this.position.reset();
            this.posQuietWt = null;
            this.posGapOn = false;
        }
        const entries = freshEntries(fixed.entries, me);   // frozen avatars stay in the list ~15 s: read current states only
        const aheadMap = wheelsAhead(entries);
        this.draftClass.update(entries, aheadMap);
        const ahead = aheadMap.get(me.athleteId) || null;
        const near = w => (w && w.gap <= GAP_MAX_M ? w : null);
        // your draft quality (share of your cap): the finish, bends, and which wheel gives it
        const cap = me.athlete && me.athlete.height > 0 && me.athlete.weight > 0 ?
            predictedCap({heightCm: me.athlete.height, weightKg: me.athlete.weight}) : null;
        const draftQ = cap && v > 3 ? (s.draft || 0) / (cap * 0.5 * RHO * v ** 3) : null;
        // v0.60.1: the wheel giving you draft, in line or a little aside (wheel-pick.mjs); wheels.mjs's in line is 0.44 m
        const inline = near(this.wheelPick.update(entries, me, {q: draftQ}));
        const levelWheel = near(this.levelPick.update(entries, me, {q: draftQ}));
        const layout = groupLayout(entries);
        this.gapCurve.ingest(entries, layout);
        const layoutL = layout.get(me.athleteId) || {size: 1, ahead: 0, vGroup: null, gapAhead: null};
        // Position's gap is the wheel in line when there is one, the one the Gap meter shows (2026-10-31: "back off" at a
        // shown 3.1 m because a rider half a lane over was 0.4 m ahead; 110 of 350 "back off" ticks were on another rider)
        const L = inline ? {...layoutL, gapAhead: inline.gap} : layoutL;
        const settling = this.teleport.settling(me.athleteId, {wt: s.worldTime, x: s.x, y: s.y, v});
        // the race card looked up at once in an event, the pen's teleport settling or not (only its calls wait)
        if (this.raceCards && me.self && this.raceCards.watch) this.raceCards.watch(s);
        // moving up through your group (calls.mjs THROUGH_KMH, v0.57.0): you minus your group's median speed, km/h, over
        // THROUGH_S; none alone, in a pair or while settling
        const throughKmh = this.through(s.worldTime, !settling && L.size >= 3 && Number.isFinite(L.vGroup) ? (v - L.vGroup) * 3.6 : null);
        this.bendMap.ingest(all);
        this.rails.ingest(all);

        const noDraft = noDraftSpot(this.draftClass, {ahead, L, layout, entries, me, maxGapM: GAP_MAX_M});
        const noDraftWheel = noDraft.wheel;
        // burritos fired in your event (burrito.mjs): their cones take everyone's draft, so no draftless read while one is
        // active; on roads Sauce has no map for the wheel is estimated, so it takes twice as long (v0.60.1: 10-27 and 11-07 races on road bikes, 0 W for 10–11 s on a wheel)
        const burrito = me.self && !settling ? this.burritoWatch.update(entries, me, s.worldTime) : null;
        const draftless = me.self && this.draftlessWatch.update({wt: s.worldTime, draft: s.draft, gapM: inline ? inline.gap : null, kmh: s.speed || 0,
                                                                 noDraftWheel: !!noDraftWheel || !!(burrito && burrito.activeN > 0),
                                                                 sure: this.gapSource === 'sauce'});   // estimated gaps: twice as long
        const wheel = inline || near(ahead);
        const sideM = wheel && Number.isFinite(wheel.lane) ?
            -wheel.lane / UNIT_PER_M * (s.reverse ? -1 : 1) : null;

        const sit = packSituation(entries, me);
        if (this.roadMap) this.roadMap.ensure(s.courseId);
        const here = this.roadMap ? this.roadMap.at(s) : null;
        const surface = here?.surface ?? null;
        const base = this.modelFor(me);
        // how the road really rolls, from your own power (v0.79.0, engine/surface-learn.mjs; Makuri's "dirt" rolled as
        // pavement): learned on the map's own surface, so a stretch once learned keeps being measured
        if (this.roadMap?.learned && me.self && here) {
            this.roadMap.tyre = base.tyre || 'road';
            this.roadMap.learned.update(s, {massKg: base.massKg, mapSurface: here.mapSurface, atM: here.atM, tyre: this.roadMap.tyre});
        }
        const model = {...base, crr: base.crr + (surface ? surfaceExtraCrr(surface, base.tyre || 'road') : 0)};
        // pack cost priced with your pavement Crr: riders pay the same pack extra on dirt as on pavement (2026-10-30, 6
        // recordings: +0.0022 vs +0.0027 in Crr); with the surface in, a tight spot read 96 W on dirt vs 22 W on pavement
        const packW = packCostW(sit, L, v, {massKg: model.massKg, cda: model.cda, crr: base.crr, draftless: !!draftless}, s.draft || 0);
        const c = powerComponents({v, grade: s.grade || 0, massKg: model.massKg, cda: model.cda, crr: model.crr,
                                   draftW: s.draft || 0});
        const spot = spotCost(this.gapCurve, L, c, s, v, me.athleteId, packW);   // the same pack cost as Holding
        if (this.gapFor !== me.athleteId) {
            this.gapFor = me.athleteId;
            this.gapWatch.reset();
            this.demand.reset();
            this.bumpWatch.reset();
        }
        // v0.90.0: bumping = steering into the rail or a rider (the red shield): steering, not moving across the road,
        // and the second's balance over your usual (bump.mjs)
        const bump = me.self ? this.bumpWatch.update({wt: s.worldTime, roadId: s.roadId, roadPosition: s.roadPosition, steer: s.activeSteer,
            power, v, height: heightOf(s), massKg: model.massKg, steadyW: c.aero + c.roll - (s.draft || 0) + packW,
            pause: settling || !!s.activePowerUp || !!s.coffeeStop}) : null;
        // 2026-12-25, PLAN §44: the live CdA read, on the bike set (a new bike or wheels starts it over; meters.mjs resets it on a swap)
        if (me.self && !settling) {
            const key = model.bike + '|' + model.wheels;
            if (key !== this.cdaKey) { this.cdaSwap(); this.cdaKey = key; }
            this.cdaSocks = !!model.socks;
            this.cdaRead.update({wt: s.worldTime, v, power, draftW: s.draft || 0, powerUp: !!s.activePowerUp || !!s.coffeeStop,
                                 height: heightOf(s), massKg: model.massKg, crr: model.crr, pushing: !!this.bumpWatch.pushing});
            if (s.worldTime - this.cdaAt >= CDA_EVERY_MS || s.worldTime < this.cdaAt) {
                this.cdaAt = s.worldTime;
                this.cdaShown = this.cdaRead.read({socks: !!model.socks});
            }
        }
        if (me.self && this.bumpWatch.left != null && !this.bumpWatch.pushing) {
            this.bikeKind.update({wt: s.worldTime, left: this.bumpWatch.left, airW: c.aero, cda: model.cda, draftW: s.draft || 0, power});
        }
        const demandW = this.demand.update(s.worldTime, !settling && L.size >= 2 ? packDemandW(c, spot) : null, {v, massKg: model.massKg});
        const gapping = settling ? null : this.gapWatch.update(entries, me, s.worldTime);
        // the riders ahead riding away or splitting (ride-away.mjs): "gap opening" / "group shattering", never "back off",
        // "ease off", "drop back" or "drift back"
        if (settling || L.size < 2) this.rideAway.reset();
        const away = settling || L.size < 2 ? null : this.rideAway.update(entries, me, s.worldTime);
        // a flyer (flyer.mjs, v0.66.0): one or two riders jumping off your bunch's front, in any event (the user's
        // 11-09 case was a Tour of Watopia stage, Zwift's GROUP_RIDE, raced): "flyer", and no "ease off" while it goes
        const flyer = settling || !me.self ? null : this.flyerWatch.update({entries, me, wt: s.worldTime, layout, lead: leads(entries),
                                                                             inEvent: !!s.eventSubgroupId});
        if (settling) this.bridge.reset();
        const upRoad = settling ? null : this.bridge.update(entries, me, s.worldTime);
        const bridging = upRoad && upRoad.closing ? upRoad : null;
        // losing the group you rode with (v0.58.0): watched on after you're out of it, unlike GapWatch and ride-away
        if (settling) this.dropWatch.reset();
        const drop = settling ? null : this.dropWatch.update(entries, me, s.worldTime);
        // PLAN §34 (v0.75.0; 2026-11-29: "gap opening" read as the wheel while the bunch drew away): two meanings.
        // split = the bunch leaving you: SplitWatch (slow / surge), the hole opening in front of your wheel or the next
        // (GapWatch), or losing the group you rode with (DropWatch). Not after your jump or past the line.
        const noSplit = settling || v < 5 || this.sprintCoach.jumped || this.raceFor(me) !== true ||
            (me.remainingType === 'event' && me.remainingMetric === 'distance' && Number.isFinite(me.remaining) && me.remaining <= 0);
        if (settling) this.splitWatch.reset();
        const sw = settling ? null : this.splitWatch.update({wt: s.worldTime, me: {v, wkg: power / (me.athlete?.weight || 75)},
                                                             riders: splitRiders(entries, me, leads(entries))});
        const split1 = noSplit ? null : sw ? {...sw} :
            gapping ? {kind: 'hole', n: gapping.beyond, backM: (inline ? inline.gap : 0) + gapping.holeM, rateMps: gapping.rateMs} :
            drop ? {kind: 'drop', n: drop.riders, backM: drop.gapM + BIKE_LENGTH_M, rateMps: drop.growM / 30} : null;
        // a hole or a drop counts once it has lasted SPLIT_HOLD_S (v0.77.1)
        if (!split1) this.splitSeen = null;
        else this.splitSeen ??= s.worldTime;
        const split0 = split1 && (sw || s.worldTime - this.splitSeen >= SPLIT_HOLD_S * 1000) ? split1 : null;
        if (!split0) this.splitFrom = null;
        else this.splitFrom ??= sw ? sw.startWt : s.worldTime;
        const split = split0 ? {...split0, startWt: this.splitFrom, fresh: s.worldTime - this.splitFrom < SPLIT_SAY_S * 1000} : null;
        // gap = you and your wheel: past the seat and growing (split-watch.mjs WheelGapWatch); a split beats it
        const wheelGap = settling ? (this.wheelGap.reset(), null) :
            this.wheelGap.update({wt: s.worldTime, wheelId: inline ? inline.id : null, gapM: inline ? inline.gap - BIKE_LENGTH_M : null});
        const pos = this.readPosition(s, spot, L, settling, power, noDraft.spot, split ? {which: 'split', ...split} :
            away && away.state === 'shatter' ? {which: 'shatter'} : wheelGap ? {which: 'wheel-gap', ...wheelGap} :
            (away && {which: 'group', mps: away.mps}) || (bridging && {which: 'bridge', ...bridging}));
        // off the back: close-up 10 m+ from the wheel ahead, held (OFF_BACK)
        const offNow = me.self && !settling && pos.state === 'close-up' && L.gapAhead != null && L.gapAhead >= OFF_BACK.minM;
        this.offBackFrom = offNow ? (this.offBackFrom ?? s.worldTime) : null;
        // or dangling: the last of your group with the wheel opening, at race speed (dangle.mjs)
        const dangling = me.self && this.dangleWatch.update({wt: s.worldTime, inEvent: !!s.eventSubgroupId, settling, draftless: !!draftless,
                                                             groupSize: L.size, groupAhead: L.ahead, gapM: L.gapAhead, kmh: s.speed || 0});
        const offBack = (offNow && s.worldTime - this.offBackFrom >= OFF_BACK.holdS * 1000) || dangling;
        if (settling) this.block.reset();
        const blkRead = this.block.update({wt: s.worldTime, v, massKg: model.massKg, draftW: s.draft || 0, airW: model.cda * 0.5 * RHO * v ** 3, box: sit ? sit.box : null,   // v0.67.0: the box
                                           powerUp: s.activePowerUp, coffee: s.coffeeStop});
        // the measured loss stays (blockedW); only the cue goes while they ride away
        const blk = (away || drop || bridging || flyer || split) && blkRead.blocked ? {...blkRead, blocked: false} : blkRead;
        const holdRead = this.readHolding(s, c, spot, L, v, packW, power, model, settling, blk);
        const hold = (away || drop || bridging || flyer || split) && holdRead.state === 'easy' ? {...holdRead, state: 'hold'} : holdRead;   // "easy": not now
        const ac = this.accel, dtAc = ac && Number.isFinite(s.worldTime) ? (s.worldTime - ac.wt) / 1000 : null;
        const accelKmhS = dtAc > 0 && dtAc < 5 ? ac.a + (1 - Math.exp(-dtAc / 2)) * (((s.speed || 0) - ac.kmh) / dtAc - ac.a) : ac ? ac.a : 0;
        if (!ac || dtAc !== 0) this.accel = {wt: s.worldTime, kmh: s.speed || 0, a: dtAc > 0 && dtAc < 5 ? accelKmhS : 0};
        // a rider creeping up on you: "block left / right" in a race (or practice race) only, never a teammate; straight
        // behind there is nothing to do (the user, 2026-10-30: "hold line" said don't do anything)
        const passSit = settling || L.size < 2 ? null : passSituation(entries, me, undefined, {accelKmhS});
        const d = passSit && passSit.defend;
        if (d && (this.raceFor(me) !== true || d.where === 'behind' || isTeammate(d.rider && d.rider.athlete, teamTag(me.athlete)))) {
            passSit.defend = null;
        }
        // closing on the wheel at GO_KMH+ by the gap over the last 2–4 s: you're coming through, whatever the speeds say
        // (2026-10-31 43:20: "drop back" at 0.8 m, +4.7 km/h by speed, 11.9 -> 0.8 m in 7 s = +5.7 as they took your
        // draft on the climb; you went straight past)
        if (inline && Number.isFinite(s.worldTime)) {
            if (this.wheelHist.length && this.wheelHist.at(-1).id !== inline.id) this.wheelHist = [];
            if (!this.wheelHist.length || s.worldTime > this.wheelHist.at(-1).wt) this.wheelHist.push({wt: s.worldTime, id: inline.id, gap: inline.gap});
            while (this.wheelHist.length > 1 && this.wheelHist[0].wt < s.worldTime - 4000) this.wheelHist.shift();
        } else {
            this.wheelHist = [];
        }
        const wh0 = this.wheelHist[0], whN = this.wheelHist.at(-1);
        const wheelCloseKmh = wh0 && whN.wt - wh0.wt >= 2000 ? (wh0.gap - whN.gap) / ((whN.wt - wh0.wt) / 1000) * 3.6 : null;
        if (passSit && passSit.attack && whN && passSit.attack.id === whN.id && wheelCloseKmh >= GO_KMH) passSit.attack = null;
        const passRead = this.pass.update(passSit);
        const pass = !away && !split ? passRead : {...passRead, attack: null, defend: split || away.state === 'shatter' ? null : passRead.defend};
        // the road ahead (yours only: the learned road follows your own track, the route is yours). Its seconds use
        // steady inputs: your flat speed (smoothed ~30 s while the road is within ±2%) and effort (power, ~60 s)
        const pc = this.pace;
        const dtA = pc && Number.isFinite(s.worldTime) ? (s.worldTime - pc.wt) / 1000 : null;
        const ok = dtA > 0 && dtA < 10;
        const flatNow = Math.abs(s.grade || 0) <= 0.02 && v > 2;
        this.pace = {
            wt: s.worldTime,
            vFlat: !pc || pc.vFlat == null ? (flatNow ? v : null) :
                ok && flatNow ? pc.vFlat + (1 - Math.exp(-dtA / 30)) * (v - pc.vFlat) : pc.vFlat,
            power: !ok ? (pc ? pc.power : power) : pc.power + (1 - Math.exp(-dtA / 60)) * (power - pc.power),
        };
        const vA = this.pace.vFlat ?? v;
        // the road ahead: your route (Sauce's), else Zwift's map along this road (or the route's sections), else the road
        // learned from the riders ahead. aheadOpen: the road past its end is unknown (the riders' road stops where they
        // are; the map's at a junction off a route), so its end is no climb's top (powerup-cue.mjs topUnseen)
        let roadAhead = null, aheadFrom = null, aheadOpen = false;
        // New York's escalators ride like a 3% rise, not a climb (model 1.4.0; 2026-12-08: "steep" and the feather on one)
        const speedsOf = pts => withSpeeds(escalatorsAsRidden(pts, s.courseId), {vFlat: vA, power: this.pace.power, massKg: model.massKg, cda: model.cda,
                                                 crr: model.crr, bodyKg: me.athlete?.weight, vNow: v});
        const sections = this.routeAhead ? this.routeAhead.sections(s) : null;
        const zToAlt = me.self ? (this.altScale.update(s), this.altScale.zToAlt()) : null;
        // off a route, at a junction the way most riders ahead went (your subgroup in an event)
        if (me.self) this.roadTraffic.update(entries, me);
        const traffic = this.roadTraffic.on(s.courseId);
        const onMap = maxM => (this.roadMap && zToAlt ? profileAheadOnMap(this.roadMap, s, maxM, zToAlt, {route: sections, traffic}) : null);
        if (me.self) {
            const route = this.routeAhead ? this.routeAhead.ahead(s, 3000) : null;
            const map = route && route.length >= 4 ? null : onMap(3000);
            if (route && route.length >= 4) {
                roadAhead = speedsOf(route);
                aheadFrom = 'route';
            } else if (map && map.pts.length >= 4) {
                roadAhead = speedsOf(map.pts);
                aheadFrom = 'map';
                aheadOpen = map.open;
            } else {
                const road = this.bendMap.roadAhead(s, 800, sections);
                if (road && road.pts && road.pts.length) {
                    roadAhead = road.pts;
                    aheadFrom = 'riders';
                    aheadOpen = true;
                }
            }
        }
        // the route's and the map's speeds are already yours (withSpeeds); the riders' are rescaled by the coaches
        const exactAhead = aheadFrom === 'route' || aheadFrom === 'map';
        // your FRC balance (the sprint coach plans the finish on it)
        let frc = null;
        const fit = me.self ? this.fitnessFor(me) || {} : {};
        if (me.self && fit.ftpW > 0 && fit.frcJ > 0) frc = this.frcBalance.update(s.worldTime, power, fit);
        // the bridge you asked for (the Bridge button): when and where it costs the least FRC, then pacing (bridge.mjs)
        // in the finish too (the user, 2026-10-31: "It should be very useful during the sprint"): on before the line
        const toLineM = me.remainingType === 'event' && me.remainingMetric === 'distance' && me.remaining > 0 ? me.remaining : null;
        const bridgeCall = me.self && !settling && fit.ftpW > 0 ? this.bridgeCoach.update({
            wt: s.worldTime, armed: !!this.bridgeArmed, up: upRoad, power, ftpW: fit.ftpW,
            plan: ({going}) => (upRoad && upRoad.vGroup > 1 ? planBridge({
                gapS: upRoad.aheadM / upRoad.vGroup, rateSps: upRoad.closeMps != null ? -upRoad.closeMps / upRoad.vGroup : 0,
                vGroup: upRoad.vGroup, grade: s.grade || 0, profile: roadAhead, model,
                ftpW: fit.ftpW, frcLeftJ: frc ? frc.leftJ : fit.frcJ, attack: !going, pMaxW: fit.pMaxW, frcCapJ: fit.frcJ,
                toLineM}) : null),
        }) : null;
        if (bridgeCall && bridgeCall.done) this.bridgeArmed = false;
        // the finish: your draft quality (draftQ above), then the sprint coach (distance events only)
        // settled while you ride FTP: you slow by what FTP leaves short of your drag (AERO: CdA × 0.75)
        const easeModel = {cda: model.cda * (s.activePowerUp === 'AERO' ? 0.75 : 1), crr: model.crr, massKg: model.massKg};
        const settledFtp = (toLineM, near) => near && fit.ftpW > 0 &&
            sprintSettled(entries, me, toLineM, {decelMs2: decelAt(fit.ftpW, v, easeModel), kickKmh: ftpKick});
        // practice race on a free ride (raceFor true with no event): your route's end is the finish line (Sauce: lead-in
        // + one lap, the route distance starts over each lap). A free ride otherwise has no line (v0.34.0)
        const finishType = me.remainingType === 'route' && !s.eventSubgroupId && this.raceFor(me) === true ? 'event' : me.remainingType;
        // seconds to the line along the road ahead (its climbs and descents): the last-wheel call is timed by it
        // the power-up you hold, on any bike (v0.46.1; the user, 2026-10-26: "if we have a power up yes the call should
        // come": AERO on the Hanzo cut the drag 0.25 -> 0.17). On a TT bike the next arch takes it (tt: race card calls)
        const held = me.gameState ? me.gameState.availablePowerUp || null : null;
        // the TT bike setting only while you get no draft (2026-12-25 Crêpe Escape: a Stream Deck test the night before
        // left the setting on TT, the event put everyone on the R4000, you drafted all race, and the DS ran it as a
        // time trial: no sprint coach, "30 seconds to go" while the wheel jumped). Zwift gives a TT bike no draft in a
        // pack (draftless.mjs), so real draft in the last TT_DRAFT_MS = not on one
        if (me.self && (s.draft || 0) >= TT_DRAFT_W) this.draftAt = s.worldTime;
        const drafting = me.self && this.draftAt != null && s.worldTime - this.draftAt >= 0 && s.worldTime - this.draftAt < TT_DRAFT_MS;
        // a bike read in the pen with no type (a halo: Zwift's list gives it none; meters.mjs sets bikeUnknown {sg}):
        // the setting is not trusted in that event; the start tells (the user, 2026-12-25: "Leave type as unknown at the
        // start. The first 10 seconds will tell you if it is draftable"): real draft = it drafts (road), the draftless
        // read (10 s on a wheel, no draft) = a TT bike, unless the event's rule gives nobody a draft (the user: "The rule will tell you if
        // it is a no draft event. Not that you are on a tt bike"): a TT / TTT by type or your mode still tells. bikeFound for meters.mjs
        const unknown = me.self && this.bikeUnknown && this.bikeUnknown.sg === s.eventSubgroupId ? this.bikeUnknown : null;
        if (unknown && unknown.wt == null) unknown.wt = s.worldTime;
        if (me.self && this.bikeUnknown && !unknown && s.eventSubgroupId) this.bikeUnknown = null;   // another event
        if (unknown) {
            const drafted = this.draftAt != null && this.draftAt >= unknown.wt && drafting;
            const noDraft = !!draftless && this.noDraftFor(me) !== true;
            if (drafted || noDraft) {
                this.bikeFound = {bike: drafted ? 'road' : 'tt', was: base.bike, sg: unknown.sg, draftW: s.draft || 0};
                this.bikeUnknown = null;
            }
        }
        const tt = base.bike === 'tt' && !drafting && !unknown;
        if (me.self && base.bike === 'tt' && drafting && !this.ttDraftNoted) { this.ttDraftNoted = true; this.ttDraftNote = {bike: 'tt', draftW: s.draft || 0}; }
        // a time trial (v0.91.0; the user, 2026-12-09: "We want to use the power ups we have to get to the end the
        // fastest. If we have enough to sprint we aren't doing it right"): a race event with no draft for you (a TT bike, a
        // race of truth) or the event / your mode says so. No sprint coach: power-ups by speed, a countdown to the line
        const ttRace = !!me.self && this.raceFor(me) === true && (draftless || tt || this.ttFor(me) === true);
        // and every arch counts (the cards' arches): an empty pocket gets a new power-up there, a TT bike's is taken
        const inEventFinish = finishType === 'event' && me.remainingMetric === 'distance' && me.remaining > 0 &&
            me.remaining < (ttRace ? 5000 : 3000);
        const toLineS = inEventFinish ? secsAlong(roadAhead, me.remaining, this.pace.vFlat ?? v) : null;
        let finish = settling || !me.self || ttRace ? null : this.sprintCoach.update({
            wt: s.worldTime, remaining: me.remaining, remainingMetric: me.remainingMetric, remainingType: finishType,
            v, power, held, bike: base.bike, toLineS,
            group: {size: L.size, ahead: L.ahead, vGroup: L.vGroup}, wheels: sprintWheels(entries, me),
            canSteer: !!s.canSteer, q: draftQ, closer: fastCloser(entries, me), frc, ftpW: fit.ftpW, model: easeModel,
            settled: me.remaining < SETTLED.fromM && this.gapSource !== 'none' && sprintSettled(entries, me, me.remaining),
            settledFtp: settledFtp(me.remaining, me.remainingMetric === 'distance' && me.remaining < KEEP_GOING_M * 2)});
        // v0.97.0 (front-go.mjs; 2026-12-13: the front went at 804 m, the countdown said "jump in 45 … 20" while they
        // rode 31 m clear): the front of your group going, by their power or the distance, over the waiting calls
        // ("top ten", "jump in N", the power-up note, drift); never over fire / dig in / keep going / the window / your jump
        let front = null;
        if (finish && me.self && finishType === 'event' && me.remainingMetric === 'distance' && me.remaining > 0) {
            const myL = layout.get(me.athleteId), lead = leads(entries);
            const grp = myL ? entries.filter(o => o !== me && o.state && layout.get(o.athleteId)?.gid === myL.gid)
                .sort((a, b) => layout.get(a.athleteId).ahead - layout.get(b.athleteId).ahead) : [];
            const fl = grp.length && layout.get(grp[0].athleteId).ahead === 0 ? lead.get(grp[0]) : null, ml = lead.get(me);
            front = this.frontGo.update({wt: s.worldTime, remainingM: me.remaining,
                front: grp.filter(o => layout.get(o.athleteId).ahead < FRONT_GO.n).map(o => ({power: o.state.power, kg: o.athlete && o.athlete.weight})),
                frontM: fl != null && ml != null ? fl - ml : null, frontId: fl != null ? grp[0].athleteId : null, youInFront: !myL || myL.ahead < FRONT_GO.n,
                groupSize: myL ? myL.size : 0, myKg: me.athlete && me.athlete.weight, ftpW: fit.ftpW});
        } else this.frontGo.reset();
        if (front && front.going && !this.sprintCoach.jumped && FRONT_GO_OVER.has(finish && finish.state ? finish.state : 'none')) {
            finish = {id: 'sprint', state: 'front-going', priority: SPRINT_PRIORITY.windowPrep + 0.8, powerW: front.powerW, why: front.why};
        }
        // an intermediate sprint on the race card: the same ease calls (the finish's own calls win)
        const line = settling || !me.self || !this.raceCards ? null : this.raceCards.sprintLine(s);
        const inter = settling || !me.self || ttRace ? null : this.interCoach.update({
            wt: s.worldTime, toLineM: line ? line.toLineM : null, lineKey: line ? line.key : null, v, power, ftpW: fit.ftpW,
            settled: !!line && line.toLineM < KEEP_GOING_M * 2 && sprintSettled(entries, me, line.toLineM),
            settledFtp: !!line && settledFtp(line.toLineM, line.toLineM < KEEP_GOING_M * 2)});
        const climb = settling || !me.self ? null :
            // the coach rescales the speeds ahead by v / (speed at the first point): right for the riders' speeds, but
            // the route's are already yours, so v = that first speed (scale 1). With your flat speed instead, a ramp
            // right ahead doubled the scale and halved the seconds (Urumaze 2026-10-06: 149 -> 72 s in 2 s).
            this.moveUpCoach.update({profile: roadAhead, v: exactAhead && roadAhead[0] ? roadAhead[0].v : vA,
                                     grade: s.grade || 0, group: L, exactFoot: exactAhead});
        // no draft at all on a wheel: a TT bike, whatever the settings say, and a TT frame can't supertuck (2026-10-30:
        // "pedal on" on the Hanzo, the bike setting not TT)
        const tuckIn = {kmh: s.speed, grade: s.grade, power, draft: s.draft || 0, bike: draftless ? 'tt' : base.bike,
                        powerUp: s.activePowerUp};
        const tuck0 = settling ? null : tuckState(tuckIn);
        const tuckSoonS = me.self ? this.tuckIn(s, tuck0 && tuck0.state === 'build' ? tuck0.needKmh : null, {model, ahead: roadAhead}) : null;
        const tuck = tuck0 && tuck0.state === 'build' ? {...tuck0, inS: tuckSoonS} : tuck0;
        if (me.self) {
            this.tuckDrag.update({wt: s.worldTime, v, alt: heightOf(s), dist: s.distance, power, massKg: model.massKg,
                                  crr: model.crr, kind: settling ? null : TuckDrag.kind(tuck, tuckIn), powerUp: s.activePowerUp});
        }

        // crowding the wheel (under 1 m at full draft: a habit, "give room"; draft-live.mjs crowdingCue)
        const crowding = !!(me.self && !settling && !draftless && ahead &&
            crowdingCue({q: draftQ, aheadGap: ahead.gap, aheadLane: ahead.lane, ahead20: ahead.counts[2],
                         powerUp: s.activePowerUp, behindGap: gapBehind(entries, me.athleteId)}).state === 'crowding');
        // habits (yours only): quiet before a climb, in the finish (2 km) and under a power-up, as in the Data Tap
        const finale = finishType === 'event' && me.remainingMetric === 'distance' && me.remaining > 0 && me.remaining < 2000;
        const nudge = settling || !me.self ? null : this.nudgeCoach.update({
            wt: s.worldTime, size: L.size, ahead: L.ahead, holdW: hold.w, relMs: Number.isFinite(L.vGroup) ? v - L.vGroup : 0,
            depthM: lateralDepth(entries, me), q: draftQ, gapAhead: layoutL.gapAhead ?? null, positionW: pos.w, crowding,
            quiet: !!(climb && climb.state) || finale || !!s.activePowerUp || !!split});
        // the race card for this route (yours only, in an event)
        const cardCall = settling || !me.self || !this.raceCards ? null :
            this.raceCards.call(s, {held, v, tt, riders: entries});
        // ride warnings (yours only): the surface here and ahead, the climb's pacing, your reserve
        const vAhead = this.pace.vFlat ?? v;
        const crrOf = id => {
            const x = SURFACES.find(y => y.id === id);
            return x ? x.crr[base.tyre || 'road'] ?? x.crr.road : null;
        };
        const pave = crrOf('pavement');
        const surfaceW = surface && surface !== 'pavement' && crrOf(surface) != null ?
            Math.max(0, (crrOf(surface) - pave) * model.massKg * G * Math.max(v, 1)) : 0;
        let surfaceAhead = null;
        // on a rough surface too: the next different one after it (v0.66.1: brick onto cobbles onto dirt got no "dirt in N")
        if (this.roadMap && me.self && !settling) {
            const rough = surface && surface !== 'pavement' && surface !== 'sand' ? surface : null;
            const ah = this.roadMap.ahead(s, 600, this.routeAhead ? this.routeAhead.sections(s) : null, {skip: rough});
            // ...but not the same surface again while you're still on it (v0.102.0; the user, 2026-12-17, a wrong-call mark
            // at 6:37: "the wood in XXX was talking about the wood I was already on": 250 m of wood on Makuri while "wood
            // in 40 … 20" counted down to the next, 485 m on): its countdown starts once you're off this one
            if (surfaceToCall(rough, ah)) {
                const inS = secsAlong(roadAhead, ah.inM, vAhead);
                const outS = secsAlong(roadAhead, ah.inM + ah.lengthM, vAhead);
                surfaceAhead = {surface: ah.surface, inS, forS: !ah.open && inS != null && outS != null ? outS - inS : null};
            }
        }
        let pacing = null;
        const climbedS = me.self ? this.climbClock.update(s.worldTime, s.grade || 0) : 0;
        if (me.self && !settling && roadAhead) {
            const pv = exactAhead && roadAhead[0] ? roadAhead[0].v : vAhead;   // no rescale on the route's / map's speeds
            const pc = pacingCue({profile: roadAhead, v: pv, grade: s.grade || 0, climbedS, climbGrade: this.climbClock.grade});
            if (pc.state === 'ready') {
                const st = (climbAhead(roadAhead, {vNow: pv, grade: s.grade || 0}) || {}).steep;
                const inS = secsAlong(roadAhead, pc.startM, vAhead);
                const endS = st ? secsAlong(roadAhead, st.endM, vAhead) : null;
                pacing = {state: 'steep', inS, forS: inS != null && endS != null ? endS - inS : null, grade: pc.grade};
            } else if (pc.state === 'top') {
                pacing = {state: 'top', inS: secsAlong(roadAhead, pc.crestM, vAhead)};
            }
        }
        // v0.96.0: the climb's top (altitude.mjs): meters of climbing left and the road to it, from your route or the map
        // (exact profiles only: the riders' road has no heights you can trust); on a route a long climb is looked up further
        const top = me.self && !settling && exactAhead ?
            climbTopAhead(roadAhead, aheadFrom === 'route' ? maxM => this.routeAhead.ahead(s, maxM) : null) : null;
        // a bend ahead (yours only): take the inside when it pays (bend-live.mjs bendCue)
        let bend = null;
        this.bendDebug = null;   // research: what the bend finder saw this tick (research/2026-11-13/bend-late.mjs)
        // the position level's seat in a bend (PLAN §31: the seat moves where it pays, slow hairpins and dirt included):
        // bendCue's move inward (road saved against the draft lost; alone nothing is lost), held through the bend
        const laneHere = (s.roadPosition ?? 0) / UNIT_PER_M * (s.reverse ? -1 : 1);
        if (this.levelBend && !(s.worldTime < this.levelBend.until && this.levelBend.roadKey === `${s.roadId}|${s.reverse ? 1 : 0}`)) this.levelBend = null;
        const self3 = this.bendMap.self;
        if (!(me.self && !settling && v > 5)) this.bendRun = null;   // no bend calls now: a called one's countdown ends too
        if (me.self && !settling && v > 5 && self3.length >= 3) {
            const [p0, p1, p2] = self3;
            const L0 = Math.hypot(p1.x - p0.x, p1.y - p0.y), L1 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            if (L0 > 100 && L1 > 100) {
                const dir = [(p2.x - p1.x) / L1, (p2.y - p1.y) / L1];
                let turn = Math.atan2(p2.y - p1.y, p2.x - p1.x) - Math.atan2(p1.y - p0.y, p1.x - p0.x);
                turn = Math.atan2(Math.sin(turn), Math.cos(turn));
                // the bends ahead: from Zwift's map where Sauce has the road (v0.73.0: the riders' road is pooled in ~100 m
                // stretches on long roads, so "in 9" was 2–3 s early on 2026-11-13, up to 11), looking BEND_LOOK_S ahead at
                // your speed; else the road learned from the riders (BendMap, 120 m)
                const lookM = Math.max(BEND_LOOK_M[1], v * BEND_LOOK_S);
                const onMapAhead = this.roadMap ? profileAheadOnMap(this.roadMap, s, lookM + 60, z => z, {route: sections, traffic, stepM: 5}) : null;
                const fromMap = onMapAhead && onMapAhead.pts.length >= 4;
                // v0.79.0 (the user, 2026-12-04: "I will be in a left bend here the call for a right bend and the position
                // meter want me to go right"): while you're still in a bend, the next one the other way waits until it ends,
                // its call and the level's seat both (replay 12-03 / 12-04: half the bend calls' seconds came while still
                // turning the other way; research/2026-12-04/bend-ahead-of-itself.mjs)
                // "still in a bend": the map's road at you turning, or you still turning (Zwift's heading over the last
                // TURN_NOW_S: the map's corner is sharp where your line rounds it, so the map looks straight first)
                const along = fromMap ? bendsAlong(onMapAhead.pts) : [];
                const inNow = along.find(x => x.startM < BEND_LOOK_M[0] && x.endM > 0 && Math.abs(x.angleDeg) >= BEND_MIN_DEG);
                const turningNow = this.turningNow(s);   // 'right' | 'left' | null
                const nowSide = inNow ? (inNow.right ? 'right' : 'left') : turningNow;
                const against = x => nowSide != null && (x.right ? 'right' : 'left') !== nowSide;
                if (nowSide && this.levelBend && (this.levelBend.right ? 'right' : 'left') !== nowSide) this.levelBend = null;   // into a bend the other way: that seat is done
                const candidates = fromMap ? along.filter(x => Math.abs(x.angleDeg) >= BEND_MIN_DEG && x.startM >= BEND_LOOK_M[0] && !against(x) && !otherWayFirst(along, x))
                    : [this.bendMap.nextBend(s, 200, undefined, sections)].filter(Boolean);
                const ctx = {v, q: draftQ ?? 0, cap: cap ?? 0.14, cda: model.cda, fRollN: model.crr * model.massKg * G,
                             lookM: fromMap ? lookM : undefined};
                const curv = turn / ((L0 + L1) / 200), edges = this.rails.edgesAt(s);
                // the first bend in reach that is worth a word: one not worth it doesn't hide the next (2026-11-13 20:18,
                // 28:48: a small bend near you held a hairpin / a 45° left out of view until 33–45 m)
                let b = null, lat = null, cue = bendCue(null, null, ctx);
                for (const x of candidates) {
                    const l = lateralSituation(entries, me, dir, Math.sign(x.angleDeg), curv, {right: x.right, edges});
                    const c = bendCue(x, l, ctx);
                    if (!b) { b = x; lat = l; cue = c; }
                    if (c.state) { b = x; lat = l; cue = c; break; }
                }
                // research: every bend ahead found (research/2026-11-28/s-curves.mjs counts the road's chances)
                this.bendsAhead = fromMap ? candidates.map(x => ({startM: x.startM, endM: x.endM, angleDeg: x.angleDeg, right: x.right,
                                                                   xy: (onMapAhead.pts.find(p => p.d >= x.startM) || {}).xy ?? null})) : null;
                this.bendDebug = {startM: b ? b.startM : null, deg: b ? b.angleDeg : null, cue: cue.state, toEdge: lat ? lat.toEdge : null, room: lat ? lat.room : null, gainM: cue.gainM,
                                  startXY: b && fromMap ? (onMapAhead.pts.find(p => p.d >= b.startM) || {}).xy ?? null : null, apexXY: b && fromMap ? (onMapAhead.pts.find(p => p.d >= (b.startM + b.endM) / 2) || {}).xy ?? null : null};
                const key = cue.state ? `${cue.state}-${b.right ? 'right' : 'left'}` : null;
                // the seat is set once per bend and stays put on the road (v0.75.0: re-set from where you were each tick, it
                // flipped between "2 m right" (open) and "here" (inside) every second, 2026-11-30 7:52–8:04, and never
                // centered as you moved over); kept to the end of the bend it was set for
                const held = this.levelBend && this.levelBend.right === !!b?.right;
                if (b && v > 0 && !held && cue.state === 'open' && cue.moveM > 0) {
                    this.levelBend = {right: !!b.right, seatLane: laneHere + (b.right ? 1 : -1) * cue.moveM,
                                      until: s.worldTime + Math.max(0, b.endM) / v * 1000, roadKey: `${s.roadId}|${s.reverse ? 1 : 0}`};
                }
                // how far toward the bend's inside you are (m): roadPosition + = your right on a road ridden forward
                const inward = b && Number.isFinite(s.roadPosition) ? s.roadPosition / UNIT_PER_M * (s.reverse ? -1 : 1) * (b.right ? 1 : -1) : null;
                // a new bend: the same call again, but the bend start jumped further away (the last one is behind you)
                const sameBend = b && this.bendMoved && this.bendMoved.key === key && b.startM <= this.bendMoved.startM + 30;
                if (!sameBend) this.bendMoved = key && cue.state === 'open' && inward != null ? {key, from: inward, startM: b.startM, done: false} : null;
                else this.bendMoved.startM = b.startM;
                // moved over since the call (v0.67.0; the user, 2026-11-13: "telling me to turn left/right when I already
                // had"; 9:55 that ride: 1.15 m right and still "move right" for 8 s): done for this bend
                if (this.bendMoved && inward != null && inward - this.bendMoved.from >= BEND_MOVED_M) this.bendMoved.done = true;
                // ...or before it: you started over in the last BEND_MOVED_S (that ride, 5 of the calls alone: 0.7–2.1 m in
                // before the call came): you're already taking it
                this.inwardHist = (this.inwardHist || []).filter(h => s.worldTime - h.wt <= BEND_MOVED_S * 1000 && h.right === b?.right);
                if (inward != null) this.inwardHist.push({wt: s.worldTime, inward, right: b.right});
                const movedBefore = inward != null && this.inwardHist.length ? inward - Math.min(...this.inwardHist.map(h => h.inward)) : 0;
                if (this.bendMoved && !this.bendMoved.done && movedBefore >= BEND_MOVED_M) this.bendMoved.done = true;
                // one call per bend (v0.73.0): a call that dropped for a moment came back as the same bend "in 2" (2026-11-13
                // replay with Zwift's map: 20:11 / 20:18, 23:31 / 23:39 …); the bend by where it starts on the map
                const startXY = b && fromMap ? (onMapAhead.pts.find(p => p.d >= b.startM) || {}).xy ?? null : null;
                const near = (a, c) => a && c && Math.hypot(a[0] - c[0], a[1] - c[1]) <= BEND_SAME_CM;
                this.bendsCalled = (this.bendsCalled || []).filter(x => s.worldTime - x.wt <= BEND_SAME_S * 1000);
                const calledBefore = startXY && this.bendsCalled.some(x => near(x.xy, startXY) && !x.live);
                // a new call needs BEND_MIN_WARN_S to act on; one already running counts down to 0 (v0.73.0)
                const enoughTime = this.bendShown || (v > 0 && b && b.startM / v >= BEND_MIN_WARN_S);
                if (key && key === this.bendLast && !calledBefore && enoughTime && !(this.bendMoved && this.bendMoved.done && cue.state === 'open')) {
                    bend = {state: cue.state, side: b.right ? 'right' : 'left', inS: b.startM / v,
                            moveM: cue.moveM, gainM: cue.gainM, lossM: cue.lossM, at: startXY ? startXY.map(Math.round).join(',') : null};
                }
                // a called bend counts down to 0 at its start (v0.67.2; 2026-11-15 video, the user: "Turn count down seemed
                // to hit 0 at apex": "move right in 10, 10, 8, 7, 6, 4", the call gone with ~5 s left (moved over, or the
                // inside closed) and the screen holding "in 4", research/2026-11-15/bend-stall.mjs). Its start is locked
                // where it was on the map when called (re-found each tick it can creep along a sweep), distance along the
                // road ahead to it / your speed. Once its job is done (moved over, the inside closed): "right in 3", the
                // same call state, so nothing more is said.
                if (this.bendRun && !fromMap) this.bendRun = null;
                if (this.bendRun) {
                    const run = this.bendRun, d = distanceAlong(onMapAhead.pts, run.xy);
                    if (d == null || d / v < BEND_RUN_END_S) {
                        this.bendRun = null;   // reached (or off the road ahead: a turn elsewhere)
                        bend = null;
                    } else {
                        // its job done: you moved over since the call, or this same bend's inside is no longer open (a tick
                        // without the call, or another bend picked, says nothing about it)
                        const mine = b && startXY && near(startXY, run.xy);
                        if (this.bendMoved && this.bendMoved.done && this.bendMoved.key === `open-${run.side}`) run.done = true;
                        if (mine && cue.state !== 'open') run.done = true;
                        bend = {...run.call, inS: d / v, done: run.done};
                    }
                } else if (bend && startXY) {
                    this.bendRun = {xy: startXY, side: bend.side, call: bend, done: false};
                    // research (v0.79.0; the user, 2026-12-04: "go right at an intersection that I am going left at"; 4 live
                    // calls the replay can't reproduce): what the DS saw when it called the bend, for the recording
                    // (meters.mjs: an event), so the next wrong turn can be traced to the road it followed
                    const r1 = x => (Number.isFinite(x) ? Math.round(x) : null);
                    this.bendNote = {side: bend.side, state: bend.state, inS: r1(bend.inS), startM: r1(b.startM), deg: r1(b.angleDeg), at: bend.at,
                                     road: s.roadId, rev: !!s.reverse, pct: Number.isFinite(roadPercent(s)) ? Math.round(roadPercent(s) * 1000) / 1000 : null, heading: r1(s.heading),
                                     xy: [r1(s.x), r1(s.y)], routeId: s.routeId ?? null, sections: sections?.sections?.length ?? null,
                                     turnChoice: s.turnChoice ?? null, decision: s.routeDecisionIndex ?? null, via: onMapAhead.via || null};
                }
                const liveXY = this.bendRun ? this.bendRun.xy : startXY;
                // the call running now stays live; once it stops, that bend is done
                for (const x of this.bendsCalled) x.live = !!(bend && liveXY && near(x.xy, liveXY));
                if (bend && liveXY && !this.bendsCalled.some(x => near(x.xy, liveXY))) this.bendsCalled.push({xy: liveXY, wt: s.worldTime, live: true});
                this.bendLast = key;
                this.bendShown = !!bend;
            }
        }
        // the feather you hold: at the steepest 30 s ahead
        // up the whole climb (to the next arch at most): the route's profile further than the 3 km above (Alpe du Zwift 12 km)
        // the map's off a route (2026-11-04: no route for the event; the riders' road ended 650 m up a 6.8 km climb)
        // v0.72.0: the anvil looks down the whole descent the same way
        const farHeld = held === 'LIGHTNESS' || held === 'ANVIL' || (ttRace && held === 'AERO');
        let featherRoad = roadAhead, featherOpen = aheadOpen;
        if (me.self && !settling && farHeld && aheadFrom === 'route') {
            const far = this.routeAhead.ahead(s, FEATHER_ROAD_M);
            if (far && far.length >= 4) featherRoad = speedsOf(far);
        } else if (me.self && !settling && farHeld && aheadFrom === 'map') {
            const far = onMap(FEATHER_ROAD_M);
            if (far && far.pts.length >= 4) {
                featherRoad = speedsOf(far.pts);
                featherOpen = far.open;
            }
        }
        const fc0 = me.self && !settling && featherRoad && held === 'LIGHTNESS' ?
            featherCue({held, profile: featherRoad, v, grade: s.grade || 0, open: featherOpen,
                        archM: this.raceCards ? this.raceCards.nextArch(s, {tt: tt || ttRace}) : null}) : null;
        const fc = this.featherPick.update(fc0, {odoM: s.distance, v});
        // 'wait' too (no call): a steeper part is still ahead, so the finish's "FEATHER at jump" stays quiet (ds-data)
        // the seconds: the climb's speeds, and never faster than you're riding while you climb (2026-10-31: "fire in 4" at
        // 64 m and 15 km/h, the flat pace's seconds)
        let feather = fc && fc.state ? {state: fc.state, grade: fc.grade,
                                        inS: Math.max(secsAlong(featherRoad, fc.startM, this.pace.vFlat ?? v) || 0,
                                                      (s.grade || 0) >= 0.015 ? fc.startM / Math.max(v, 2) : 0)} : null;
        // v0.79.0 (Fine and Sandy 2026-12-04: "FEATHER in 75 … 70", then 115, then 145 -> 80 in 38 s as more of the climb
        // came into view; the user fired it at the foot): the countdown starts only once the target has held still
        // FEATHER_SETTLE_S and is within FEATHER_SAY_S; until then 'wait' (no word, the finish's "at jump" quiet too)
        const tgt = this.featherPick.target;
        if (!tgt) this.featherSaid = null;
        else if (!this.featherSaid || this.featherSaid.atM !== tgt.atM) this.featherSaid = {atM: tgt.atM, since: s.worldTime, said: false};
        if (feather && feather.state === 'ready' && this.featherSaid && !this.featherSaid.said) {
            const still = (s.worldTime - this.featherSaid.since) / 1000 >= FEATHER_SETTLE_S;
            if (still && feather.inS <= FEATHER_SAY_S) this.featherSaid.said = true;
            else feather = {...feather, state: 'wait'};
        }
        // the anvil you hold (v0.72.0): the 15 s ahead that drops the most (to the bottom of the descent or the next arch):
        // a push of its kilos down the slope (powerup-cue.mjs anvilCue); the seconds at the descent's speeds
        const anvil0 = me.self && !settling && featherRoad && held === 'ANVIL' ?
            anvilCue({held, profile: featherRoad, v, open: featherOpen, archM: this.raceCards ? this.raceCards.nextArch(s, {tt: tt || ttRace}) : null}) : null;
        const anvilAt = this.anvilPick.update(anvil0, {odoM: s.distance, v});
        // AERO in a time trial (v0.91.0): the fastest 15 s before the next arch or the line (powerup-cue.mjs ttAeroCue)
        const aero0 = me.self && !settling && ttRace && featherRoad && held === 'AERO' ?
            ttAeroCue({held, profile: featherRoad, v, archM: this.raceCards ? this.raceCards.nextArch(s, {tt: tt || ttRace}) : null,
                       toLineM: finishType === 'event' && me.remainingMetric === 'distance' ? me.remaining : null,
                       ride: {power: this.pace.power ?? power, massKg: model.massKg, cda: model.cda, crr: model.crr}}) : null;
        const aeroAt = this.aeroPick.update(aero0, {odoM: s.distance, v});
        const aero = aeroAt && aeroAt.state ? {state: aeroAt.state, kmh: aeroAt.kmh ?? null,
                                               inS: aeroAt.startM == null ? null : secsAlong(featherRoad, aeroAt.startM, v) || 0} : null;
        const ttEndMark = ttRace && !settling ? this.ttEnd.update(s.eventSubgroupId || null, toLineS) : null;
        if (ttEndMark !== this.ttEndLast) { this.ttEndLast = ttEndMark; this.ttEndAt = s.worldTime; }
        const ttEnd = ttEndMark != null ? {mark: ttEndMark, ageS: (s.worldTime - this.ttEndAt) / 1000} : null;
        const anvil = anvilAt && anvilAt.state ? {state: anvilAt.state, dropM: anvilAt.dropM, inS: anvilAt.startM == null ? null : secsAlong(featherRoad, anvilAt.startM, v) || 0} : null;
        // your sideways speed (m/s, + = toward your right) over the last LANE_V_S: a road change starts it over
        const laneNow = (s.roadPosition ?? 0) / UNIT_PER_M * (s.reverse ? -1 : 1);
        const laneKey = `${s.roadId}|${s.reverse ? 1 : 0}`;
        if (this.laneKey !== laneKey) { this.laneKey = laneKey; this.laneHist = []; }
        if (Number.isFinite(s.worldTime) && Number.isFinite(laneNow) && !(this.laneHist.length && s.worldTime <= this.laneHist.at(-1).wt)) {
            this.laneHist.push({wt: s.worldTime, lane: laneNow});
        }
        while (this.laneHist.length > 2 && s.worldTime - this.laneHist[1].wt >= LANE_V_S * 1000) this.laneHist.shift();
        const h0 = this.laneHist[0], h1 = this.laneHist.at(-1);
        const laneV = h0 && h1 && h1.wt - h0.wt >= 500 ? (h1.lane - h0.lane) / ((h1.wt - h0.wt) / 1000) : 0;
        const stepNow = !settling && L.size >= 2 && blk.blocked && !blk.beside ? this.stepFor(entries, me) : null;
        // the two levels (PLAN §31, levels.mjs): behind the picked wheel, in a group, with draft to be had
        const levelOn = !settling && L.size >= 2 && !draftless && !!levelWheel && this.gapSource !== 'none';
        // the seat sideways: the wheel's line, or in a bend where the inside pays, that line (above, levelBend). No wheel
        // (alone, at the front, no draft): nothing to lose, so where you are or a bend's inside (the user, 2026-11-28:
        // "When I am alone there is no cost, when I am at the front of the pack there is no cost")
        // the seat kept on the road (RAIL_NEAR_M): sideM = you right of the seat
        const rail = railLanes(this.rails.edgesAt(s), s.reverse);
        const onRoad = sideM => {
            if (!rail || !Number.isFinite(sideM) || !Number.isFinite(laneNow)) return sideM;
            let seat = Math.min(rail[1], Math.max(rail[0], laneNow - sideM));
            if ((seat < laneNow && laneNow - rail[0] <= RAIL_NEAR_M) || (seat > laneNow && rail[1] - laneNow <= RAIL_NEAR_M)) seat = laneNow;
            return laneNow - seat;
        };
        const bendSideM = this.levelBend ? onRoad(laneNow - this.levelBend.seatLane) : null;   // you right of the bend's seat
        const wheelSideM = levelWheel ? onRoad(-levelWheel.lane / UNIT_PER_M * (s.reverse ? -1 : 1)) : 0;
        // a split (PLAN §34): the seat is the back of the bunch ahead, wheel or no wheel
        const level = split ? {...positionLevel({gap: split.backM, sideM: bendSideM ?? wheelSideM},
                                                {boxShare: sit && sit.box ? sit.box.share : 0}),
                               split: {kind: split.kind, rateMps: split.rateMps}} :
            levelOn ? positionLevel({gap: levelWheel.gap, sideM: bendSideM ?? wheelSideM},
                                              {boxShare: sit && sit.box ? sit.box.share : 0, bend: bendSideM != null}) :
            me.self && !settling && v > 5 ? freeLevel(bendSideM) : null;
        let powerLevel = null;
        if (me.self) {
            const lead = leads(entries), mine = lead.get(me), riders = [];
            if (Number.isFinite(mine)) {
                for (const o of entries) {
                    if (o === me || !o.state || o.state.roadId !== s.roadId || !!o.state.reverse !== !!s.reverse) continue;
                    const x = lead.get(o);
                    if (!Number.isFinite(x) || x - mine < -5 || x - mine > 70) continue;
                    riders.push({id: o.athleteId, x: x - mine, v: (o.state.speed || 0) / 3.6,
                                 lat: ((o.state.roadPosition ?? 0) - (s.roadPosition ?? 0)) / UNIT_PER_M * (s.reverse ? -1 : 1)});
                }
            }
            // its history runs every tick (the prediction reads the last 2 s); the number only with a level
            const pl = this.powerLevel.update({wt: s.worldTime, v, power, massKg: model.massKg, lat: laneNow,
                                               wheelId: levelOn ? levelWheel.id : null, riders, gradeAt: gradeAlong(roadAhead),
                                               ftpW: fit.ftpW, pMaxW: fit.pMaxW, frcLeftJ: frc ? frc.leftJ : null, jumpPct: fit.jumpPct});
            // split: the target is the bunch, never less than you ride now, no "coast" (levels.mjs splitPower)
            powerLevel = split ? splitPower(levelOn ? pl : null, {rateMps: split.rateMps, v, massKg: model.massKg, power}) : levelOn ? pl : null;
        }
        // v0.80.0 (2026-12-06 Crit Cross, the user: "the power meter would go to coast, then I would hear close up"): "close
        // up" only while the Power level agrees. Off the back / dangling look only at the gap (and dangling at 2 s of it
        // closing); the Power level predicts from your power and speed that you are already closing, so 5 of the race's
        // 10 "close up" came with it at hold, take off 40–60 W, or coast (research/2026-12-06/closeup-vs-coast.mjs).
        // While it says hold or less, the state is 'closing' (no word); the call comes if it asks for more again.
        const levelEases = !!powerLevel && powerLevel.word !== 'jump' &&
            (powerLevel.word === 'coast' || (Number.isFinite(powerLevel.diffW) && powerLevel.diffW <= 0));
        const closeUp = offBack ? 'off-back' : pos.state === 'close-up' ? 'close-up' : null;
        const ds = {
            ts: s.worldTime,
            gapM: inline ? inline.gap : null,
            gapApprox: !!(inline && (inline.gapSource === 'distance' || this.gapSource === 'road')),
            gapSource: this.gapSource,
            around: me.self ? aroundYou(entries, me) : [],   // outcome.mjs: did the call work?
            passRiderId: pass.defend?.rider?.athleteId ?? null,
            powerW: power,
            steering: !!s.activeSteer,
            canSteer: s.canSteer !== false,
            lane: (s.roadPosition ?? 0) / UNIT_PER_M * (s.reverse ? -1 : 1),   // m toward your right along the road's width
            noDraftWheel,
            sideM,
            beside: !!(wheel && !inline),
            packW: !settling && L.size >= 3 ? packW : null,
            packNote: settling ? SETTLING_NOTE : packCostNote(sit, L),
            netDraftW: settling ? null : Math.max(0, (s.draft || 0) - packW),
            bumpW: bump && !settling ? (bump.state === 'contact' ? bump.w : 0) : null,   // v0.93.2: 0 until it holds
            bumpState: bump ? bump.state : 'none',
            bumpKj: bump ? bump.kj : null,
            altM: me.self && Number.isFinite(s.altitude) ? s.altitude : null,   // v0.96.0: Zwift's altitude (m)
            toTopM: top ? top.riseM : null, topInM: top ? top.inM : null,   // v0.96.0: the climb's top (altitude.mjs)
            netDraftQ: settling || !(cap > 0) || !(v > 3) ? null : Math.max(0, (s.draft || 0) - packW) / (cap * 0.5 * RHO * v ** 3),
            draftQ: settling || !(cap > 0) || !(v > 3) ? null : Math.max(0, s.draft || 0) / (cap * 0.5 * RHO * v ** 3),
            cdaRead: me.self ? this.cdaShown : null,
            timeTrial: ttRace,   // 2026-12-25: run as a time trial (no sprint coach; power-ups by speed; a countdown)
            packStake: !(cap > 0) || !me.self ? null : (cap * 0.5 * RHO * Math.max(0, v) ** 3) / Math.max(power, (fit.ftpW || 200) / 2),
            positionW: pos.w,
            positionNote: pos.note,
            holdingW: hold.w,
            holdingBandW: hold.bandW,
            holdingNote: hold.note,
            blockedW: settling || L.size < 2 ? null : blk.lostW,
            blockedNote: settling ? SETTLING_NOTE : L.size < 2 ? ALONE_NOTE : blockedNote(blk),
            blocked: !settling && L.size >= 2 && blk.blocked,
            passKmh: pass.attack ? pass.attack.closeKmh : pass.defend ? pass.defend.closeKmh : null,
            passKind: pass.attack ? 'attack' : pass.defend ? 'defend' : null,
            passNote: passNote(pass),
            passWhere: (pass.attack || pass.defend)?.where ?? null,
            passAtWheel: !!pass.attack?.atWheel,
            passWide: !!pass.attack && Math.abs(pass.attack.latM ?? 0) >= WIDE_M,
            blockedSide: !settling && L.size >= 2 && blk.blocked && blk.beside ? blk.beside.side : null,
            blockedStep: stepNow,
            blockedStepping: !!stepNow && (stepNow === 'left' ? laneV <= -STEP_DOING_MS : laneV >= STEP_DOING_MS),
            surface,
            tuck: tuck && {...tuck, race: this.raceFor(me) ?? null, drag: this.tuckDrag.result()},
            moveUp: climb && climb.state ? {state: climb.state, secs: climb.secs, priority: climb.priority, source: aheadFrom} : null,
            ahead: aheadFrom,
            nudge: nudge && nudge.state ? {state: nudge.state, priority: nudge.priority} : null,
            surfaceW, surfaceId: surface || null, surfaceAhead, pacing, bend, feather, anvil, aero, ttEnd, tt: ttRace, bridge: bridgeCall,
            burrito,
            flyer: flyer ? {riders: flyer.riders, gapS: flyer.gapS, gapM: flyer.gapM, say: flyer.say} : null,
            teamHr: me.self && this.raceFor(me) === true ? this.teamHrWatch.update(entries, me, s.worldTime) : null,
            frc: frc ? {leftJ: frc.leftJ, frac: frc.frac, lowJ: frc.lowJ} : null,
            card: cardCall ? {about: cardCall.about, kind: cardCall.item ? cardCall.item.kind : null, plan: cardCall.plan || null,
                              power: cardCall.power || null, held: cardCall.held || null, note: cardCall.note || null, say: cardCall.say || null,
                              // a call that knows its own seconds (a standing start: you're stopped, so meters can't say)
                              inS: Number.isFinite(cardCall.inS) ? cardCall.inS :
                                  Number.isFinite(cardCall.toM) && cardCall.toM > 0 ? secsAlong(roadAhead, cardCall.toM, this.pace.vFlat ?? v) : null,
                              endS: Number.isFinite(cardCall.toEndM) && cardCall.toEndM > 0 ? secsAlong(roadAhead, cardCall.toEndM, this.pace.vFlat ?? v) : null,
                              priority: cardCall.priority, state: cardCall.state} : null,
            sprint: !(finish && finish.state) && inter && inter.state ? {state: inter.state, priority: inter.priority, held: null,
                toLineS: null, targetW: null, remainingM: line ? line.toLineM : null, intermediate: true} :
                finish && finish.state ? {state: finish.state, priority: finish.priority,
                held, toLineS: finish && finish.state ? toLineS : null, inS: Number.isFinite(finish.inS) ? finish.inS : null,
                powerW: Number.isFinite(finish.powerW) ? finish.powerW : null,
                targetW: this.sprintCoach.budget ? Math.round(this.sprintCoach.budget.targetW) : null,
                remainingM: Number.isFinite(me.remaining) ? me.remaining : null} : null,
            // the finish (calls.mjs FINALE_CALLS): 'run-in' (an event's last FINALE_M), 'sprint' (after your jump), 'done'
            // (past the line, still in the event), else null
            finale: !me.self || settling || finishType !== 'event' || me.remainingMetric !== 'distance' ||
                !Number.isFinite(me.remaining) ? null : me.remaining <= 0 ? 'done' : this.sprintCoach.jumped ? 'sprint' :
                me.remaining < FINALE_M ? 'run-in' : null,
            draftQ,
            cda: model.cda,
            cdaSource: model.source,
            groupSize: L.size,
            groupAhead: L.ahead,   // riders ahead of you in your group (last = groupSize - 1)
            settling,
            draftless,
            // state codes for the data object (ds-data.mjs buildData; docs/DS-DATA.md)
            // before a climb your spot near the front is the plan: no "sit in" against "hold spot" (v0.60.1, 2026-11-07 1:13:14)
            positionState: pos.state === 'split' ? 'split' : closeUp && levelEases ? 'closing' : offBack ? 'off-back' :
                pos.state === 'sit-in' && climb && climb.state ? 'good' : pos.state,
            demandW,
            level,
            powerLevel,
            split: split ? {kind: split.kind, n: split.n ?? null, rateMps: split.rateMps, backM: split.backM, startWt: split.startWt, fresh: split.fresh} : null,
            throughKmh,
            demandFtpW: (me.self ? (this.fitnessFor(me) || {}).ftpW : null) || (me.athlete && me.athlete.ftp) || null,
            packState: settling ? 'settling' : packCostState(sit, L),
            holdingState: hold.state,
            cdaState: model.source === 'your CdA' ? 'yours' : model.kept ? 'kept' : model.hidden && model.hidden.length ? 'guessed' : 'model',
        };
        return {me, ds};
    }

    readPosition(s, spot, L, settling, power, noDraftWheel = false, gapping = null) {
        if (settling) {
            this.position.reset();
            return {w: null, note: SETTLING_NOTE, state: 'settling'};
        }
        // a gap opening ahead beats any advice about your own gap ("back off" while the wheel drifts off the group)
        if (gapping) {
            this.posQuietWt = s.worldTime;
            if (gapping.which === 'split') {
                const w = this.position.update(s.worldTime, spot.positionW, spot.smoothed);
                return {w: L.size < 2 ? null : w, state: 'split',
                        note: `split: the bunch is leaving you${Number.isFinite(gapping.rateMps) ? ` (${gapping.rateMps.toFixed(1)} m/s)` : ''}: go with them now, or you are dropped`};
            }
            if (gapping.which === 'wheel-gap') {
                const w = this.position.update(s.worldTime, spot.positionW, spot.smoothed);
                return {w: L.size < 2 ? null : w, state: 'gapping',
                        note: `gap: your wheel gap ${Math.round(gapping.gapM)} m and growing: close it`};
            }
            this.posGapOn = true;
            const w = this.position.update(s.worldTime, spot.positionW, spot.smoothed);
            if (gapping.which === 'bridge') {
                return {w: L.size < 2 ? null : w, state: 'bridging',
                        note: `bridging: ${gapping.riders} rider${gapping.riders === 1 ? '' : 's'} ${Math.round(gapping.aheadM)} m up the road, closing ${gapping.closeMps.toFixed(1)} m/s`};
            }
            if (gapping.which === 'drop') {
                return {w: L.size < 2 ? null : w, state: 'dropping',
                        note: `losing the group: ${Math.round(gapping.gapM)} m behind ${gapping.riders === 1 ? 'your wheel' : 'them'} and growing: close it now`};
            }
            if (gapping.which === 'shatter') {
                return {w: L.size < 2 ? null : w, state: 'shatter', note: 'group shattering: the riders ahead are splitting up. Do what you can: hold the front part, or the group you can'};
            }
            if (gapping.which === 'group') {   // v0.75.0: silent (no "gap opening"); the split says it when it is real
                return {w: L.size < 2 ? null : w, state: 'leaving', note: `the riders ahead ride away (${gapping.mps.toFixed(1)} m/s)`};
            }
            return {w: L.size < 2 ? null : w, state: 'gapping',
                    note: gapping.which === 'group' ? `gap opening: the riders ahead ride away (${gapping.mps.toFixed(1)} m/s): close up or go round` :
                        `gap opening ${gapping.which === 'wheel' ? 'in front of your wheel' : 'two wheels up'} (${Math.round(gapping.holeM)} m): close it or go round`};
        }
        if (noDraftWheel && L.size >= 2) {
            this.position.reset();
            return {w: null, note: NO_DRAFT_NOTE, state: 'no-draft'};
        }
        // Coasting (super tuck too): draft then only adds speed, it saves no pedaling watts, so there is nothing to show.
        // a fast descent (v0.60.1): the draft mostly adds speed there and your gap closes by itself; priced at speed
        // squared Position read 65–104 W "close up" at 50+ km/h with 150–177 W of draft (2026-11-07 30:25, 41:06)
        if (L.size >= 2 && (s.speed || 0) >= POSITION_DESCENT.kmh && (s.grade || 0) <= POSITION_DESCENT.grade) {
            this.position.reset();
            return {w: null, note: DESCENT_NOTE, state: 'coasting'};
        }
        if (L.size >= 2 && power < COAST_W) {
            this.position.reset();
            return {w: null, note: COASTING_NOTE, state: 'coasting'};
        }
        // just after a gap opening / shatter: Position starts over (its 10 s average still held the gap's cost: 2026-10-29,
        // steady at 3.2 m in a line of 5, 'hold a wheel' then 'back off' as 29 W ran down to 11) and gives no advice until
        // it has filled again
        if (this.posQuietWt != null) {
            if (this.posGapOn) {   // the first tick after it: your 10 s share and Position start over
                this.gapCurve.resetShare?.(this.athleteId);
                this.position.reset();
            }
            this.posGapOn = false;
            if (s.worldTime - this.posQuietWt < POSITION_TAU_S * 1000) {
                const w = this.position.update(s.worldTime, spot.positionW, spot.smoothed);
                return {w: L.size < 2 ? null : w, note: `a gap opened: Position starts over for ${POSITION_TAU_S} s`, state: 'warming'};
            }
            this.posQuietWt = null;
        }
        const w = this.position.update(s.worldTime, spot.positionW, spot.smoothed);
        const wb = {...spot.best, lo: spot.best.lo - BIKE_LENGTH_M, hi: spot.best.hi - BIKE_LENGTH_M};   // wheel to wheel, as Gap
        const wL = L.gapAhead != null ? {...L, gapAhead: L.gapAhead - BIKE_LENGTH_M} : L;
        return {w: L.size < 2 ? null : w, note: positionAdvice(w, wb, wL, spot.boxed, undefined, spot.gapW),
                state: positionState(w, spot.best, L, spot.boxed, spot.gapW)};
    }

    /*
     * Holding is about keeping your place, so it is blank alone, and starts fresh when your group changes size class
     * (alone / with one rider / 3+), so a chase doesn't bleed into it. The steady need is air + rolling − Zwift's draft
     * + the pack cost of your spot + matching your group's speed (holding.mjs HoldingMeter).
     */
    readHolding(s, c, spot, L, v, packW, power, model, settling, blk) {
        const cls = Math.min(3, L.size);
        if (cls !== this.holdClass) {
            this.holdClass = cls;
            this.holding.reset();
        }
        if (settling) this.holding.reset();
        const w = this.holding.update({wt: s.worldTime, v, alt: heightOf(s), power, massKg: model.massKg,
                                       steadyW: c.aero + c.roll - (s.draft || 0) + packW + spot.groupW,   // no fore/aft term since v0.73.0: the box is off while you drop back (box-crowd.mjs)
                                       powerUp: s.activePowerUp || (settling ? 'TELEPORT' : null), coffee: s.coffeeStop},
                                      L.size >= 3 ? HOLD_PACK_S : HOLD_PAIR_S);
        if (settling) return {w: null, bandW: w.bandW, note: SETTLING_NOTE, state: 'settling'};
        if (L.size < 2) {
            this.motion.reset();
            return {w: null, bandW: w.bandW, note: ALONE_NOTE, state: 'alone'};
        }
        const hold = holdingW(w.wastedW, 0, power);
        const motion = this.motion.update(v, L.vGroup);
        const note = blk && blk.blocked ? blockedNote(blk) : motion;   // blocked says where the waste comes from
        const value = hold == null || !w.warmedUp ? null : hold;
        return {w: value, bandW: w.bandW, note: w.warmedUp ? note : 'filling the window…',
                state: holdingStateOf(value, w.bandW, !!(blk && blk.blocked), this.motion.rel)};
    }
}
