/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The Director Sportif window (v0.20.0: the control window; the meters are on the Grid, grid.mjs): it runs the engine
 * on Sauce's `nearby` list (meter-engine.mjs), builds the data object (ds-data.mjs, docs/DS-DATA.md) and posts it on a
 * BroadcastChannel (CHANNEL) for the Grid, delivers the calls (voice, chime, messages), asks the bike check, and shows a
 * small status panel: the call now, the route and race card, whether data is coming. Keep it open: no engine, no data.
 * v0.21.0: it records in the capture format (capture.mjs, docs/CAPTURE.md): Record / Mark buttons, every event by
 * itself when the setting is on, stored crash-safe every 30 s (engine/checkpoint.mjs), saved to Downloads on Stop.
 * v0.22.0: the OBS link (engine/obs-client.mjs, video-clock.mjs): when your recording / stream started goes into the
 * recording, so report moments become links into your video (docs/PLAN.md §4, §11); OBS can record with the race.
 * v0.23.0: crude tables for pack cost and the draft-by-gap curve (engine/pack-cost.mjs, gap-curve.mjs: the mod's own,
 * no learning, so nothing is kept between rides). v0.23.1: boxed in with room ahead costs 13 W, not 29.
 * v0.24.0: the supertuck call only in race events (the event's type, looked up once per event: raceFor).
 * v0.24.1: no "keep going" / "dig in" once the sprint is settled (engine/director.mjs sprintSettled).
 * v0.25.0: the sprint window ("you can go", target watts to the line leaving 3 kJ) and "take the wheel" before it.
 * v0.25.1: "take the wheel" only for a rider 4–8 km/h faster (a faster one before the window: no call).
 * v0.26.0: settings apply without a reload (a reload ended the recording and lost the OBS recording it started; that
 * OBS was ours is kept across a reopen); "take the wheel" only in the last km and its own call type (a chime by
 * default); "ease off" once your place is safe after your jump; no "keep going" at 1.5× FTP+; the Flyer field (a rider
 * up the road: caught where, or away, on an assumed FRC for others, setting 20 kJ; shown, not spoken); "gap opening"
 * (position.mjs GapWatch: the hole in front of your wheel or the next opens; call type `gap`, beats "back off").
 * v0.27.0: "ease to FTP" before "ease off" (engine/director.mjs easeCall: settled while you ride FTP, chasers finding
 * what they really found), and both at the intermediate sprints you contest on the race card (IntermediateCoach);
 * "take the wheel" is now "wheel, jump light / medium / hard" at the moment to go (engine/director.mjs wheelJump).
 * v0.27.1: "Record OBS with the race" starts OBS only for a recording that starts in an event (not a free-ride Record).
 * v0.28.0: the title card (title.html, engine/title-card.mjs from the Efficiency Meter): the video opens on the event, the
 * course and your plan for obsTitleS, in this mod's own OBS scene, then cuts back to your scene; a Rehearse button
 * (settings ▸ OBS) runs title + OBS + a 90 s recording with no race, to test against your OBS.
 * v0.28.1: no "gap opening" under 5 km/h (the rehearsal at the roadside: riders passing looked like a gap); auto-record
 * no longer takes an event with no set end as finished (engine/auto-record.mjs sawLeft), and says why it waits; the
 * data subscription is persistent (Sauce's auto-hide hid the window in the pen and paused everything: no auto-record,
 * no OBS, no calls until it showed), and the auto-record check runs on your ticks too.
 * v0.28.2: the Race card tab opens on the card you picked last. v0.28.3: kept in plain localStorage (it didn't survive a
 * Sauce restart in the settings store).
 * v0.29.0: race day (into the pen 30 min early, out to warm up, back in): the auto-record (and OBS + title) starts 5 min
 * before the event's start, not on joining; an event left before it got going starts again when you're back.
 * v0.30.0: the Flyer field put aside (it read other riders' power and FTP: more exposed than we want) and no more Zwift
 * messages to yourself (the voice, the chime and the windows do the same).
 * v0.31.0: Position is absolute: watts short of the ideal spot at your speed (0 = nothing to gain), colors 7 / 28 W;
 * the Demand field: the power the ideal spot needs to hold your group, 30 s, with % of FTP (engine/position.mjs).
 * v0.32.0: Demand counts speeding up and slowing down over its 30 s (off a fast descent it read 490 W while the bunch
 * coasted at 100); the race index (race-index.mjs): YouTube chapters for the OBS recording, saved to Downloads as
 * ds-video-<time>-youtube-chapters.txt when OBS stops (a rehearsal makes one too).
 * v0.33.0: All words (Grid, Words group): the call and every meter's advice in one tile, like the old messages to
 * yourself; advice only (no descriptions like "boxed" or "beside"), each word up for 3 s at least.
 * v0.34.0 (2026-10-23 group ride + TT free ride): "Record all the time" (a file per free ride, events still in their
 * own); finish calls in events only (a free ride's route end queued the finish again); no power-up calls on a TT bike
 * (lost at the next arch, Sauce still shows it); "last wheel, be ready" (was "go first") timed by the road ahead's
 * seconds, 15–80 s (1000 m with a climb was 119 s); their wind-up is "jump now" (was "go wide", the passing cue's word);
 * the passing cue's "go wide" is no longer called (shown only): ~40 an hour on pack yo-yo, rarely before a hold; the sprint calls say "up the edge" (was "wide": the edge keeps the draft).
 * v0.35.0: race cards can be imported (Race card tab: Import a card / Remove; race-cards-live.mjs importCard): a file
 * from caffecter.com's race card maker or written by hand, kept in localStorage (IMPORTED_CARDS_KEY), used like the
 * shipped cards; the main window hears an import at once (storage event -> RaceCards.refresh).
 * v0.36.0: the OBS title card advertises the Director Sportif as free, with caffecter.com (race cards, ride reports).
 * v0.40.0: auto-record remembers across a window reopen which events it recorded and which you finished (AUTO_STATE_KEY):
 * no second recording of a finished event, and "Record OBS with the race" never starts OBS for one (2026-10-24).
 * v0.41.0: the gap curve's too-close penalty grows as speed² (engine/gap-curve.mjs PENALTY_EXP; measured on descents);
 * "give room" (a habit), the feather call, and draftless is its own state (Position's no-draft wheel said "change wheel").
 * v0.42.0: Blocked counts spikes on fast descents again within 5.5 m of the wheel (engine/blocking.mjs FAST_DESCENT_CLOSE_M):
 * there they are the cost of sitting close (research/2026-10-24/pack-speed.mjs), not the draft swinging.
 * v0.43.0: a fresh install speaks the main calls (calls.mjs FRESH_VOICE); existing riders keep their own choices.
 * v0.44.0: the window's big line is All words (the call and each meter's advice, grid-fields.mjs allWords, yellow /
 * red when urgent): one place to look (the user: words spread over many meters "aren't where you are looking"); the
 * "open the Grid" hint goes once a Grid has said hello (GRID_SEEN_KEY).
 * v0.45.0 (the 2026-10-25 ride, Tour of Watopia stage 3): "group shattering" / "gap opening" while the riders ahead split
 * or ride away, with no "ease off", "back off", "drop back" or "drift back" meanwhile (ride-away.mjs); the passing cue
 * time-aligned and quiet when your group goes through; the finish: only its own calls speak from 1.5 km (calls.mjs
 * FINALE_CALLS), a surge under 2.2× FTP is no longer your jump, "jump in N" counts down to the sprint window, and
 * the finish's calls don't wait 30 s behind each other; OBS "with the race" also starts inside a recording already
 * running (5 min before the start, as an event recording would) and stops 2 min after you finish; OBS is retried on
 * your ticks every 10 s (a hidden window's timer took minutes).
 * v0.45.1: the OBS line counts down to OBS starting with the race ("starts with the race in 3:20", video-clock.mjs
 * obsPlanText) and to it stopping after your finish. The window is one line (the user: "text field, button, button"):
 * the words (22em, "…" past it), Record (red, "● 12:03" while recording), Mark. In the pen with no call the text
 * cycles through the event, the card, OBS and the bike, 4 s each (panel.mjs); no group count (Sauce shows it).
 * v0.45.2: the line laid out as a row (Sauce's #content is a flex column: 0.45.1 stacked it, centered); the mod's
 * description says what it is now (calls, meters, recording, OBS), and a fresh window opens wide and short.
 * v0.45.3: the settings tabs fit their window (meters.css: labels capped, selects shrink, the OBS status wraps, no
 * sideways scroll): long wheel and meter names had widened the You and Slots tabs and scrolled the OBS tab.
 * v0.46.0 (EM v0.68.7): your Record in the warm-up is split at the event (auto-record.mjs hand: 2026-10-25 put the warm-up
 * and both races in one file); no save window from the pen to the finish (save-queue.mjs: finished files wait in the
 * crash-safe store, saved once you finish or leave; the Record tooltip counts them).
 * v0.46.1 (EM v0.68.8, 2026-10-26 ride): the surface ahead follows your route past a junction (road-map.mjs ahead with
 * route-ahead.mjs routeSections; "dirt in 1 for 15" was 66 s of dirt); off a route a stretch running past the road's end
 * gets no length; power-ups without "hold" ("AERO in 35", "FEATHER at jump"); a race result only in a file that saw the race.
 * The feather keeps for a part a point steeper further up (powerup-cue.mjs featherCue: 2026-10-26 said
 * FEATHER now on the 3.5% slope, the user rightly held for the 10% climb after it), looking up the whole climb (climbTopM:
 * dips like Epic KOM's stay inside it) or to the next arch on the race card (race-cards-live.mjs nextArch), 15 km of route.
 * Nothing past the next arch, near or far (Spiral Summit replay).
 * v0.47.0: burritos (burrito.mjs, the user 2026-10-26 for ZRL Spiral Summit, a burrito for everyone in the pens): one
 * fired just ahead of you (Sauce shows every rider's active power-up: UNDRAFTABLE) -> "burrito, move over"; the ones
 * still to come from riders ahead counted (Grid field Burritos); "burritos done" once ~all fired. Cone size unmeasured.
 * Power-up calls on a TT bike too (v0.34.0 dropped them); there every arch takes it: race card "use it before" (cardCall tt).
 * v0.48.0 (Spiral Summit 2026-10-27): the burrito cone measured (45 burritos): 1–8.5 m behind, a quarter of that
 * either side, gaps aligned (wheels.mjs gapBetween); a climbing finish times the feather you hold (ds-data: the sprint
 * coach's "FEATHER at jump" said it 1.2 km out on the Volcano; "FEATHER now" outranks "jump in N"); the race index
 * marks the finish when the event fields go a few meters short of the line; "Teammate HR" call (team-hr.mjs: a rider
 * with your team tag in your race, no heart rate for 20 s; pen and race, every 2 min).
 * v0.49.0: no heart rate is a red banner that stays until "I know Nick has no HR" (hrChecker; the user: a DQ or half
 * points, it must not get lost in the calls); you are watched too; a teammate acknowledged is quiet for the event, you get up to 3 (a new dropout only).
 * v0.50.0 (EM v0.69.0; 2026-10-29 Tour of Watopia stage 4): roads Sauce has no map for (its gaps all 0) -> gaps from the
 * road completion, blank ('no map') until measured (engine/road-gaps.mjs); the finish by laps when remaining is unknown
 * (auto-record.mjs eventLapsOf); "group shattering" needs 2+ riders leaving and ignores data jumps (ride-away.mjs);
 * Position starts over after a gap opening and gives no advice for 10 s.
 * v0.51.0 (EM v0.70.0; 2026-10-30 ride): bend calls follow your route past a junction (engine/bend-live.mjs legs) and
 * stay quiet once you're in the bend (turnedBehind: a long sweep read as "inside right in 2" for 30 s); an estimated
 * gap is named "Est. gap" instead of a "~" on the number. Gap shown wheel to wheel (ds-data.mjs BIKE_LENGTH_M 1.5:
 * Zwift's draft starts to fall below 1.5 m center to center), below 0 = overlapping (no word); the engine stays center to center.
 * Supertuck words in races only: "supertuck in N" (seconds at the speed you're gaining, within 15 s: meter-engine
 * TUCK_SOON) replaces "pedal on", "coast" stays; group rides, free rides and not-known-yet say nothing.
 * No "hold line" (nothing to do); "block left / right" in races only, never a teammate. Practice race (Calls tab,
 * practiceRace): every ride counts as a race (raceFor true): race-only calls on, not-a-race behavior off; the window says so. On a free ride with a route, the route's end is
 * the finish line (meter-engine finishType: Sauce remainingType route, restarting each lap; 2026-10-09 checked). No draft on a
 * wheel (draftless) = a TT frame for the tuck, whatever the bike setting (the Hanzo, 2026-10-30). Pack cost priced
 * with your pavement Crr: on dirt it read ~4x (a tight spot 96 W vs 22), dragging Holding ~75 W low (dirt-crr.mjs). "cut the S in N" / "cut the bend" (bend call; route-ahead.mjs curvyStretch
 * on the route traced every 5 m: dirt 90°+ per 100 m, pavement 120°+; curve-line.mjs: dirt S curves +2 m, the best line 4–6 m)
 * went in v0.74.2 (geometry only, it never weighed the draft lost).
 * v0.52.0 (2026-10-31 Tour of Watopia stage 4 marks): "group shattering" needs a quarter of the riders ahead leaving, the
 * nearest within 15 m, seen twice in 10 s (ride-away.mjs: 4 of 5 marked calls were bad); the distance to the finish from
 * Zwift's own progress when Sauce has none (progress-left.mjs): finish calls, "1.5 km to go" and Finish in the race index
 * on routes Sauce has no length for; a race index too short for YouTube says so instead of nothing. Position reads the
 * wheel in line (the Gap meter's) and its note says the range wheel to wheel ("back off" at a shown 3 m was a rider half
 * a lane over); bridging to riders up the road (bridge.mjs) quiets Position advice, "easy" and the Blocked cue. Grid
 * units under the number, small, as on Sauce's own grid.
 * v0.53.0: the Bridge button (setting bridgeButton; bridge.mjs BridgeCoach + bridge-plan.mjs): you say you want to bridge,
 * the director plans it for the least FRC along the road ahead ("bridge now", "bridge on the climb in N", "last chance
 * to bridge", "too far to bridge"), then "attack", "hold N", "made it"; in the finish too (on before the line), never above
 * what you have left (FTP + (max power − FTP) × FRC share; setting myPmaxW, empty = 4.5 × FTP). Under 3 s up the road, or
 * closed within 5 s: assumed bridgeable, no call.
 * Also (the rest of the 2026-10-31 marks): the Gap meter is "Wheel gap"; "gap opening" from the riders ahead needs them
 * 0.5 m/s away, seen twice in 10 s (ride-away.mjs); the feather's target held on the road and spent once passed, its
 * seconds at your climbing speed (powerup-cue.mjs FeatherPick); no "drop back" while the gap to the wheel closes at 5+
 * km/h; Blocked counts spikes only near a wheel at any speed (blocking.mjs).
 * v0.53.1: meters show a decimal only under 10 (1.5 but 20; meter-fields.mjs fmtShort): Wheel gap, L/R, Passing, Tuck.
 * v0.53.2: FRC, Speed and Grade keep their decimal (the user: the precision is useful there).
 * v0.54.0 (EM v0.70.2; 2026-11-01): Blocked says the way out, "step left" / "step right" to the free side (blocking.mjs
 * stepSide), "ease off" only with no room: right whether you meant the push or not. "hold a wheel" off All words (it was
 * in 49% of any 10 s). A pass ends once their wheel is behind yours, and its words go with it.
 * v0.55.0 (EM v0.70.3): All words goes one way at a time (grid-fields.mjs wayOf): the call, then the meters in order, set it and
 * words the other way stay off the line; the Blocked cue is about now (a wheel near, a spike in the last 4 s; blocking.mjs);
 * a note with one button when Sauce has no gaps here (gap-note.mjs); "block left / right" while the rider is still 3–9 s from 1.5 m behind you
 * (up to 10 m back), on the side they come up on, so there is time to act (blocking.mjs DEFEND_*); the step side stays through a
 * block; step, block and ease off answer: a done / failed chime and the word green / magenta (outcome.mjs, setting outcomeChime).
 * v0.66.1 (EM v0.72.5; the user's double mark, 2026-11-11 30:18: "missed the transition at that junction to dirt"): the
 * surface ahead is looked for on a rough surface too (road-map.mjs ahead skip): brick, then road 25's cobbles, then dirt.
 * v0.66.0 (the user, 2026-11-11 ToW stage 4): the flyer called as the jump happens, "flyer, go" while the wheel can still be
 * caught (flyer.mjs: 3 km/h+ over the bunch's median, under 2.5 s up; v0.65.0 waited for 20 m); the step side holds through a
 * moment its side is taken (meter-engine stepFor STEP_SWITCH_S: "left, right, ease off" in 3 s); the climb's top is the
 * real top, not a pause on the way up (pacing-cue.mjs, EM v0.72.4).
 * v0.65.0 (the user, 2026-11-09: "I am thinking flyer"): the flyer call (flyer.mjs): one or two riders riding away off
 * your group's front in an event, "flyer, 4 seconds" once per flyer from 20 m clear, no "ease off" / blocked calls while it
 * goes (from 10 m); spoken for everyone. 11-09 replayed: "flyer" at 18:15, the 18:19 "ease off" gone. ~6 an event hour.
 * v0.64.0 (PLAN §24 step 3): the promise. With Keep my races on and linked, the event record says keep: true (the report
 * page ticks "Keep this ride" for that file), the OBS title card adds "In this race? Get your free report: caffecter.com",
 * and a yellow reminder (#keep-note) says what to do when a promised race isn't going (never queued, or the queue gave up).
 * v0.63.1: "I know I have no HR" clears the banner (the window kept the engine's first heart rate watch; the engine made a
 * new one on the first tick, so the ack went nowhere: meter-engine.mjs now makes it once).
 * v0.63.0 (PLAN §25): Keep my races on caffecter.com (Record tab): each 30 s piece the recording stores is also queued
 * (ride-sender.mjs, IndexedDB ds-send), cut down (your name, id, heart rate out), sealed with the site's key and sent once
 * the recording has been in an event; at Stop "done" with the count; whatever's left goes the next time the window opens.
 * v0.62.1: the link's wait no longer throws in Sauce (Chromium's setTimeout called on the LinkFlow: "Illegal invocation"; the
 * DS never asked again, so the approval was never collected), and any error in the link shows instead of a silent stop.
 * v0.62.0 (2026-11-09, EfficiencyMeter PLAN §25): Link to Caffecter (Record tab; caffecter-link.mjs): the device flow, a code
 * approved on caffecter.com/link.html, a token kept in localStorage that can only send rides (the sending comes next).
 * v0.60.1 (2026-11-07, the user's marks): the Wheel gap is the rider giving you the most draft, up to 1.5 m aside with good draft
 * (wheel-pick.mjs; was in line within 0.44 m, then it read the next rider in line, often 10 m+ up the road) and stays on it; no pack calls on a bike that gets no draft sooner (draftless
 * 10 s at 25 km/h+, not while a burrito is out, estimated gaps count half); your group no longer splits under 8 m (gap-curve
 * GROUP_SPLIT_MIN_M: alone every few seconds on slow climbs); Position quiet on fast descents (POSITION_DESCENT: 45 km/h+,
 * -2%); no "sit in" while a climb's move-up call runs ("hold spot" at the front).
 * v0.60.0 (2026-11-07, the user: calls on screen, not heard for 30 s+): "close up" off the back (Position close-up 10 m+ from
 * the wheel for 3 s, meter-engine OFF_BACK) is a spoken gap call (it was a word on the line only); a call type's new message
 * waits 10 s, the same words 30 s (calls.mjs TYPE_NEW_S: "block right" after "block left", "losing group" after "gap
 * opening" were held 30 s); "FEATHER in 10" over every finish call for 4 s (ds-data FEATHER_SOON_*); the call shown is one
 * you can hear (engineCall audible).
 * v0.59.0 (EM v0.72.0): on roads Sauce has no map for, gaps from the riders' x/y (road-gaps.mjs; typical error 0.3 m at
 * 15–50 m, was 1.3; never missing); the recording keeps others' x/y (capture-1.2, ~a third more bytes).
 * v0.58.0: "losing group" (drop-watch.mjs, the gap call, state 'dropping'): the group you rode with followed after you lose it,
 * called once per drift when the gap to its back is 10+ m and grew 6+ m in 30 s, held 2 s (2026-11-06: a drift at 0.5 m/s
 * was never called; 11 rides: 59 calls, 37 dropped, 1 healed). Bridging only when you reach them within 30 s (bridge.mjs
 * catchS): it muted the calls 23% -> 11% of riding. Bends (EM v0.71.0, bend-live.mjs): the inside read from your place on
 * the road, so alone and in a TT too; nothing when you're on the inside already (0.5 m of the edge); "move left / right"
 * (was "inside left / right"); "stay close" dropped (a hold-the-wheel call, the user); bends speak in the finish too.
 * v0.57.2: gap opening from the riders ahead riding away needs 0.7 m/s (ride-away.mjs, was 0.5): the call warns of a split
 * or being dropped, not of a gap that heals itself (heals 46 -> 20, splits called 72 -> 47 on 9 rides).
 * v0.57.1 (EM v0.70.11): gap opening tuned (position.mjs GapWatch): an 8 m hole (was 6), none while you already close on
 * the rider beyond it or move up through the group: 0.21 -> 0.16 calls a minute, right 59% -> 68% (research/2026-11-05/gap-opening.mjs).
 * v0.57.0: calls that fit what you are doing (the user, 2026-11-05: "stop telling me to do the wrong thing", 1 call a minute):
 * no hold calls (ease off, drop back, give room, being passed) while you ride 1+ km/h faster than your group (calls.mjs
 * THROUGH_KMH, meter-engine throughKmh); bends their own lane (BEND_LANE); only calls you can hear compete; Blocked split
 * into ease off / step out / stuck alongside, group shattering its own row (your choices carry over); a fresh install
 * hears none of ease off, drop back, being passed, shattering; the Wheel gap tile red / green / yellow (ds-data gapLevel).
 * v0.56.2 (EM v0.70.10): off a route the road ahead comes from Zwift's map (road-map.mjs profileAheadOnMap, heights from
 * the road's curve, z -> altitude learned from your ticks: AltitudeScale; the way at a junction from where the riders
 * went: RoadTraffic); the feather keeps quiet where nobody ahead has been through (2026-11-04 ToW stage 5 Epic KOM).
 * v0.56.1 (EM v0.70.9): the finish's all-clear without a jump: "safe, coast" once no place can change even if you coast,
 * while you still pedal (director.mjs easeCall noJump, state 'clear'); the settled check sees riders at any distance
 * (was: within 80 m), and not while gaps on an unmapped road aren't known yet (meter-engine gapSource 'none').
 * v0.56.0: the recording keeps other riders' power, and their weight and height once (capture.mjs; no names, ids, cadence, heart rate or FTP).
 * v0.55.6 (EM v0.70.8): a standing start from a segment card (card 1.2 pacing.start): "stop" on the spot, then "go" timed by the riders coming up behind.
 * v0.55.5 (EM v0.70.7): segment cards in a free ride (segment-live.mjs): calls from where the segment is on the road, the U-turn call, your lead times, a recording per pass; road-map.mjs metersAt follows Zwift's real curve.
 * v0.55.4 (EM v0.70.6): the race card format's contract (race-card.mjs): unknown fields ignored, unknown items skipped, a newer cardVersion refused by name.
 * v0.55.3 (EM v0.70.5): a segment card's pacing is called (race-card.mjs paceCall, its own call type 'pace').
 * v0.55.2 (EM v0.70.4): finish power-up calls on a TT bike too (SprintCoach kept dropping them after v0.46.1 opened the rest).
 * v0.55.1: bridge calls speak in the finish (calls.mjs FINALE_CALLS; ds-data.mjs BRIDGE_FINISH_PRIORITY: going or about to, over the finish advice).
 * v0.54.1: the Grid keeps its size ride to ride (grid.mjs: fitted once per layout, tiles.mjs fitKey, setting fittedFor; the
 * "waiting" line over the tiles, not above them); a tile's text is centered (meters.css).
 * v0.70.0: the Swap button (setting swapButton; swap.mjs SwapCoach): "coast to a stop", "swap now", "go go go", the bike setting traded for swapBike at go, each step in the recording, OBS started for it.
 * v0.70.1 (EM v0.76.1, 2026-11-21 ride): Watopia roads 93 / 94 (INVISIBLE_DIRT in the map) dirt only by road 77 (road-map ROAD_STYLE_FIXES patches; INVISIBLE_* rolls as pavement); the feather fires in the last 10 m of a climb before a drop (powerup-cue climbTopM: was "the top isn't in sight").
 * v0.71.0 (2026-11-21, the user: "make something in the stream deck tell the ds that a swap happened"): deck-swap.mjs: a Stream Deck web request to Sauce (updateAthleteData self {dsSwap: slot}) = a swap: the bike traded like the Swap button's go, the draftless watch reset, rec.event {swap: 'deck', slot}; a full stop also resets draftless (draftless.mjs).
 * v0.71.1 (2026-11-22, the user: "OBS started when I entered pen the first time about 25 minutes before the race", "the calls for the race start were 3 or for seconds later than the zwift count down"): OBS with the race only once it is due (obsDue: AUTO_LEAD_S before the start, the race moving, or the start not known; a start being looked up waits), in startRec too (Record all the time began a free-ride recording in the pen while the start was looked up, and OBS with it); join reminders on Zwift's countdown, ~3.5 s ahead of the listed start (join-watch.mjs ZWIFT_AHEAD_S; the text showed at countdown 56), plus the voice's lead (joinLeadS: chime, voice start, words before the number, Audio delay) and half a tick.
 * v0.72.2 (2026-11-26 ZRacing stage 3, 5 laps on Watopia Islands; the user: "Didn't hear the call that the race was decided", "The last thing I want to hear near the end of a sprint is empty"): the distance left from Zwift's progress in lap races too (progress-left.mjs: progress runs over the whole event, within 8 m; one-lap only before, so no finish calls at all); no FRC "low" / "empty" in the finish (ds-data); after your jump All words is the call only, past the line nothing (grid-fields allWords, data.finale); no "keep going" once told to ease (EM v0.77.1 director.mjs SprintCoach eased). Replay: "top ten in 105", "jump in 45", "AERO now", "keep going", "ease to FTP" at 51 m, silent after the line.
 * v0.72.1 (2026-11-24 ZRL, Sauce gave no other riders all race; the user: "yes, add that to the DS"): an event whose organizer turned Sauce off (#nooverlays / #hidethehud: Sauce sends no other riders for the event) says so at once in the gap note, until "I know" (gap-note.mjs sauceOffTag); the recording's event record carries sauceOff: the tag.
 * v0.75.1 (2026-12-01 ZRL R2 Gentil 8, the user: "The message in the pen said I didn't have one"): race cards load again when the route is already cached (race-cards-live.mjs sauceRouteName: Sauce's getRoute returns the route itself, not a promise, once looked up, and the card lookup's .then threw; since route-ahead (v0.72.3) looked the route up first, every card, shipped or imported).
 * v0.75.2 (2026-12-02, docs/PLAN.md §35 step 1): the one Zwift model (engine/model/, model 1.0.0): every physics number in one folder, shared with the Data Tap, the site and the reports; the bike 5 kg, the size CdA and road Crr 0.0042 wherever a rider's are unknown. Replayed 12-01 / 11-26 / 11-22: every meter, word and call the same.
 * v0.76.0 (2026-12-02, docs/PLAN.md §35 step 3): the model's fitted draft curve replaces the DS's crude step curve (engine/gap-curve.mjs is now the Data Tap's, synced; no live learning in the DS: GapCurve learn false). Replayed 12-01 / 11-26 / 11-22: Position 1.1–2.6 W mean different (max 11 W), its state on ~5% of ticks ("good" a little less, "too close" / "unsteady" a little more), episodes within ±9 a race.
 * v0.76.1 (2026-12-02, model 1.1.0): road tyres on snow / ice roll as pavement (measured 2026-11-21; was Zwift Insider's 0.0055): the surface meter on ice ~18 W less at 60 km/h, the "ice" call kept; the model also holds the race supertuck's drag (CdA × 0.75, unused by the DS yet).
 * v0.77.1 (2026-12-03, the user after a free ride: "split messages were excessive", "a step left when already pinned left"): a split only in a race (a race event, or Practice race), and a hole or a drop only once it has lasted 5 s (meter-engine SPLIT_HOLD_S): that ride 36 "split" -> 0, races 14 -> 12 in 1.7 h with the 11-29 drop still called. The rails learned where riders ride (bend-live RoadRails, stretch then whole road, no longer clamped to blocking ROAD_M, which is not every road's range: Watopia 0 reverse, 7, 9, 81) for the step side and the Position level, whose seat stays on the road and never asks you further toward a rail you're within 0.3 m of (RAIL_NEAR_M): that ride, the dot past your rail 155 s -> 0, step calls toward it 6 -> 1.
 * v0.78.0 (2026-12-03, the user: "I had no idea what it wanted me to do", "Seems like a lot to convey go in this direction, pedal this hard", "the power value as a number underneath like the power level"): the Position level is one tile, where to go and how hard to pedal: the dot, its color, one ring lit on the seat, and the Power level's number under it (ds-data level diffW / word; level-tiles powerText). Gone: the outer ring, the danger line, the box square, the split tail, the edge arrows (the dot pins at the edge).
 * v0.79.0 (2026-12-04, asked for "a blue line draft meter ... to overlay the Zwift blue bar"): the Draft bar Grid tile (level-tiles DraftBarDrawing; ds draftBar = meter-engine netDraftQ): net draft as a share of the most draft you can get at your size and speed (predictedCap), a sideways bar filled from the middle out; on a TT bike too (a TTT's draft). Bends (the user: "I will be in a left bend here the call for a right bend and the position meter want me to go right"): while you're still in a bend (the map's road at you, or Zwift's heading turning 6°/s+ over 2 s: meter-engine turningNow), the next bend the other way is not called and the level's seat doesn't move for it; a seat set for a bend ends in a bend the other way. Replay 12-03 / 12-04: bend calls while turning the other way 36 / 91 / 81 s -> 0 / 10 / 16; calls 10 / 20 / 12 -> 4 / 7 / 4. Surfaces (the user: "a lot of calls for dirt ... described as sand and that it had a rolling resistance of pavement"): Sauce's map style isn't Zwift's physics surface; Makuri road 129 / 41's measured paved "dirt" patched (road-map ROAD_STYLE_FIXES over), and engine/surface-learn.mjs learns it from your own power on every road (map-rough stretches measuring as pavement, kept in localStorage): replay from the raw map, one Fine and Sandy ride learned 75 stretches, none on real dirt. Feather: the countdown starts only once its target has held still 3 s and is within 30 s (meter-engine FEATHER_SETTLE_S / FEATHER_SAY_S; Fine and Sandy said 75 -> 115 -> 145 -> 80 as the target moved up the climb). Each bend call goes into the recording as an event bendCall: your road, heading, route, Zwift's turn choice and the roads the DS followed to the bend (road-map profileAheadOnMap via: route / road / riders), for the junction calls the replay can't reproduce.
 * v0.80.0 (2026-12-06 Crit Cross, the user: "The wheel gap is really having trouble with picking the wrong wheel"; "the power
 * meter would go to coast, then I would hear close up"): the wheel is the rider the model says gives you the most draft
 * (wheel-pick.mjs: in-line draft by gap and place × the measured side fade, as the TTT simulator), not the nearest within
 * 1.5 m aside; "close up" (off the back, dangling, Position's close-up) waits while the Power level says hold or less
 * (meter-engine levelEases, state closing).
 * v0.79.1 (2026-12-05, the user: "the meter that was requested is pretty useless ... extended by the penalty box in red at both ends ... Make the text configurable. Make it expand to the full width of its window ... 5-10 pixels by ~500"): the Draft bar's whole length is Zwift's own draft (meter-engine draftQ; ds-data draftBar.gross), blue in the middle what you really get, red at both ends what the box takes; a Grid holding only the Draft bar is a strip (grid.css bar-window: edge to edge, never fitted, no waiting line); every tile has its own name (tiles.mjs labelOf / tileName: empty = the meter's, - = none; the settings' name box). A saved recording stays stored 7 days (checkpoint.mjs keepAsSaved / markSaved / purgeSaved; the user, 2026-12-05: a 90-minute capture with Sauce exited mid-record never reached Downloads, and a save deleted the stored copy the moment its download was handed over). A storing failure is said on screen (cpFailed: the button counted on with nothing crash-safe). A world's map that fails or comes back empty is fetched again every 30 s (road-map ROAD_RETRY_S; the same ride: New York, then Sands and Sequoias with no bend calls for a lap and more; replays load every map up front, so this is the one path they can't show).
 * v0.77.0 (2026-12-02, model 1.2.0): the draft by place, measured (2nd wheel, 3rd, deep, all places; the average second against each rider's own CdA): Position's best spot and savings follow it. Replayed 12-01 / 11-26 / 11-22: Position 1.8–2.7 W mean, episodes within ±9 a race ("good" a little more often); the best seat about 3–4 m Wheel gap (2.5–4.5 at 30 km/h).
 * v0.75.0 (PLAN §34; 2026-11-29 race, the user: "Followed it off the back and got dropped", "make it two separate calls, gap (as in my gap to my wheel), or split (the pack is breaking up)"): "split" (split-watch.mjs SplitWatch: the bunch drawing away over 30 s while you ride 0.5 W/kg+ under it, or a hole opening in a surge with the riders beyond faster and pushing more; also the hole in front of your wheel, GapWatch, and losing the group, DropWatch), said once per split (call type split, took your Gap opening choices); "gap" = your wheel gap past the seat and growing (WheelGapWatch); "group shattering" and the riders ahead riding away only show. While split: no "back off", "ease off", "drop back", "coast", the Power level's target the bunch (levels.mjs splitPower), the Position level's seat the back of the bunch (the dot snaps there, a tail up as long as they leave fast). The dot's color from the Power level (white hold, orange more / jump, blue ease; Okabe–Ito), square in the box, the seat's ring by brightness. No split after your jump or past the line.
 * v0.72.0 (2026-11-22, the user: "Add the anvil power up to ds"): the anvil you hold is called before a descent (powerup-cue.mjs anvilCue / AnvilPick, meter-engine ds.anvil, ds-data): "ANVIL in N" from ANVIL_CALL_S 60 s, "ANVIL now" at the start of the 15 s that drops the most (its kilos are a push: the energy of them dropping, docs/FINDINGS.md 2026-11-22), to the bottom of the descent or the next arch; a passed drop doesn't silence the next one (Jarvis comes in two); never "ANVIL at jump" (nothing on a flat finish). Replay 11-22: called on all 4 Jarvis descents, silent on the flat (the user fired 3 there and 2 still climbing). EM v0.77.0: blocking.mjs withPowerUp anvil as a push (mGrav).
 * v0.81.0 (2026-12-07, PLAN §40 step 1; the user: "a new tab of settings called experimental. We can put spanish language enable in that tab"): the words in another language at the edges only (i18n.mjs: the phrase table, English the source and fallback; the engine, the data object, recordings and every rule keep English). The Grid's tile names (never a name you typed), its words, the All words line, the levels' jump / coast, this window's call line and the voice (callText, its seconds frame; spokenCall counts the words before the number in the language said; a voice for the language, engine/speech.mjs lang). An Experimental settings tab: a Language choice (English, Español, or your own language by name and code, started from English; global keys /directorSportifLanguage…, so the Grid follows), an invitation to help with a language, a note naming Windows' Spanish voice or how to add one, a sample. Drafts of every phrase in Spanish, French, German, Italian, Portuguese (Brazil), Dutch and Catalan (lang/<code>.mjs), for a racer to review in the same tab: the review list (edit, hear, undo, save the changes to a file; your fixes kept in /directorSportifPhrases and used at once; merged with scripts/lang-merge.mjs).
 * v0.82.0 (2026-12-07, PLAN §41; the user: "these buttons only show when the mouse rolls over the DS window ... The DS window will just show the Text and the record button"): the hidden buttons (#drawer, shown while the mouse is over the window; the window grows to fit, then shrinks). The line keeps the call text and Record; Bridge and Swap (when on) move into the drawer; Mark becomes a row of named marks (Experimental tab "Mark buttons": wrong call, missed call, good call, bend starts, surface, other = the old 'weird'); "Intent buttons" (Experimental): the ride's mode (found from the event, press to correct it until the event changes), a plan (save energy, cover moves, ride at the front, make the group; kept in intentPlan) and an action (attack, recover, bridging, let them go; lit 30–120 s). intent.mjs; each change rec.event {intent}, and the state when a recording starts. Recorded only: the director doesn't act on them (the user: "First step of just recording is fine").
 * v0.83.0 (2026-12-07, PLAN §41 step 2, first part; the user: "if you kept 30 seconds of data around just in case someone pressed the button we would get what we need"): the mark buffer (mark-dump.mjs): with Mark buttons on, the last 60 s of ticks are kept as values (capture.mjs snapshotOf), recording or not; a press saves a dump file ds-mark-<kind>-<time>.ndjson.gz (through the save queue: after the event when in one): the minute before, 15 s after, the mark, and the director's state in the header's meta.dump (version, settings without passwords / addresses / the link, the intent, the window's warnings and errors in that span). A capture file of its own, written fresh (its own random ids), so every reader opens it. Mark buttons work without recording now. Not sent anywhere yet (the note / send-later list and caffecter come next).
 * v0.84.0 (2026-12-07, PLAN §41 step 2, part 2; the user: "test description, maybe with a send later option so that they can fill it in if they have no keyboard"): Your marks (mark-store.mjs MarkList, IndexedDB ds-marks shared by both windows): a press is kept at once (the minute before; a window closed in the next 15 s keeps that) and again complete; the settings window's Experimental tab lists them newest first (kind, time, km, speed, the call within 10 s), a note per mark kept as you type, Save file (the note into meta.dump.note, to Downloads, off the list) or Discard (click twice), all of them at once; 14 days kept, from 7 the list says when it goes. "N waiting" in the marks row opens the settings. Setting markSaveNow: v0.83.0's file at once, no list. Save file stands in for Send until caffecter takes them.
 * v0.85.0 (2026-12-07, PLAN §41 step 2, part 3; the user: "Finish off the server side of the debug marks"): Send (setting markSend, Experimental tab "Send what happened to Caffecter", off until ticked, the consent text under it): Your marks gets Send / Send all; mark-store.mjs sendMark minimizes (ride-sender minimizeText), seals with the key from GET /api/mark/key and posts to caffecter /api/mark with a random install id (installId, localStorage; no account, no link), the site chosen by caffecterSite; off the list once kept, else it stays with the reason. markSaveNow with markSend = sent at once (kept on the list if it fails).
 * v0.86.0 (2026-12-07, PLAN §41; the user: "We need to have a meter for intent. If those buttons are hidden I will just start rides and the state will be stale"): the Grid's Intent tile (grid-fields intentField, Words group; intent.mjs intentView / Intent.state): "Race · Save energy · Attack 42 s"; a plan picked over PLAN_STALE_H 4 h ago (setting intentPlanAt; unknown = stale) shows "?" in yellow; "off" while Intent buttons is off. ds data .intent.
 * v0.87.0 (2026-12-07, PLAN §41; the user: "Ask at the start of each event"): the plan check (intent.mjs Intent.ask, call type intent "Plan check", chime + voice on): once per event, when its mode is known, "plan: save energy?" or "pick your plan" (unless picked in it already); in an event the plan is yours only once picked or confirmed there (pressing the lit plan confirms it, why 'confirm'); the Intent tile stays yellow until then (state.stale). Said at once like the swap's steps; recorded {intent: {why: 'ask'}}.
 * v0.88.0 + EM v0.79.2 (2026-12-07; the user: "the bend calls were missing most of the time"): learned road rails narrower than RAIL_MIN_WIDTH_M 3.5 m are not the road's edges (bend-live RoadRails.edgesAt): with a few riders on a line the spread was 1.5–3 m, so you always sat "within 1.5 m of the inside" and 89 of 96 bends on the 12-07 ride said nothing (research/2026-12-07/bend-inside.mjs); replay bend calls 4 -> 13 (bend-replay.mjs). Also the step side and the Position level's seat, which read the same rails.
 * v0.89.0 (2026-12-07; the user: "We are going to peel this onion one layer at a time until its gone"): Experimental "Record your own state at every update" (recordFast): your state from Sauce's 'states' event (up to 5 a second) as fast lines in the recording (capture.mjs fast / FAST_FIELDS, format capture-1.3), once per new worldTime: how often Zwift updates you, and the energy balance inside a second.
 */

import * as Common from '/pages/src/common.mjs';
import {MeterEngine} from './meter-engine.mjs';
import {RoadMap} from './engine/road-map.mjs';
import {SurfaceLearn} from './engine/surface-learn.mjs';
import {riderModel, BIKES, DEFAULT_BIKE, WHEELS, DEFAULT_WHEELS} from './rider-model.mjs';
import {Reminders, reminderList, reminderText, REMINDER_ITEMS, REMINDER_OWN_KEY, READ_S, PICK_SETTING, PICK_WORDS} from './reminders.mjs';
import {setStyles, windowFitter, options} from './window-ui.mjs';
import {Speaker} from './engine/speech.mjs';
import {bikeCheckText} from './engine/bike-check.mjs';
import {engineCall, engineCalls, Announcer, BEND_LANE, CALL_TYPES, deliveryGridHTML, deliveryDefaults, deliveryFor,
    audioDelayOf, CHIME_WAIT_S, SPEECH_START_S, SPEECH_WORD_S}
    from './calls.mjs';
import {buildData, CHANNEL, DS_ATHLETE_KEY} from './ds-data.mjs';
import {allWords} from './grid-fields.mjs';
import {RouteAhead, sauceRouteLoader} from './route-ahead.mjs';
import {RaceCards, cardEntries, loadEntry, importCard, sauceRouteName} from './race-cards-live.mjs';
import {aeroSocksOf, aeroSocksNow} from './ga-socks.mjs';
import {cdaRecordOf, CDA_REC_S} from './cda-read.mjs';
import {comboOf, keptOf, withKept, eventBikeOf, eventCombo, dsEventOf, CdaHand, GA_CDA_KEY, DS_CDA_KEY, DS_EVENT_KEY} from './ga-cda.mjs';
import {GaCardWriter, setupLines, setupsOf, cardSetupsKey, garageChoices, gaCardOf} from './ga-card.mjs';
import {PenSetup, penWork, penText, penAsks, checkedBike, bikeTypeOf} from './pen-setup.mjs';
import {SegmentCards} from './segment-live.mjs';
import {CaptureRecorder} from './capture.mjs';
import {Checkpoint, idbStore, leftovers, recoveredBlob, markSaved, purgeSaved, CHECKPOINT_S, gzip} from './engine/checkpoint.mjs';
import {SaveQueue, holdSaves, quietSave, recentList} from './save-queue.mjs';
import {AutoRecord, AUTO_LEAD_S, AUTO_TAIL_S, eventLapsOf} from './engine/auto-record.mjs';
import {ObsClient} from './engine/obs-client.mjs';
import {VideoClock, obsActive, obsPlanText} from './video-clock.mjs';
import {titleQuery, prepareTitle, showTitle, hideTitle} from './engine/title-card.mjs';
import {recButton, eventText, cardText, bikeText, inPen, cycleText} from './panel.mjs';
import {rehearsalPlan} from './engine/chapters.mjs';
import {RaceIndex} from './race-index.mjs';
import {ProgressLeft} from './progress-left.mjs';
import {hrAckText} from './team-hr.mjs';
import {GapNote, sauceOffTag} from './gap-note.mjs';
import {OutcomeWatch, OUTCOME, OUTCOME_TONES} from './outcome.mjs';
import {LinkFlow, readLink, writeLink, linkCheck, unlinkSelf, siteUrl, LINK_KEY, verifiedText, verifyUrl} from './caffecter-link.mjs';
import {RideSender, idbSendStore, SEND_STATUS_KEY} from './ride-sender.mjs';
import {GarageSender, GARAGE_KEYS, GARAGE_STATUS_KEY} from './garage-send.mjs';
import {JoinWatch, PenStartWatch, ServerClock, upcomingSignups, wordsBeforeNumber, penCalls, START_AT_S} from './join-watch.mjs';
import {SwapCoach, goSOf} from './swap.mjs';
import {setLanguage, languageFrom, translate, spoken, LANGUAGE_KEY, LANGUAGE_KEYS, ACCEPT_KEY, LANGS, OVERRIDES_KEY, setOverrides, PHRASES,
        sampleOf, shippedText, phraseProblem, exportOverrides, tooLong} from './i18n.mjs';
import {DeckSwap, DECK_SWAP_KEY, deckTrades} from './deck-swap.mjs';
import {Intent, modeOf, MARKS, MODES, PLANS as INTENT_PLANS, ACTIONS} from './intent.mjs';
import {MarkBuffer, dumpText, dumpName, safeSettings, logText, AFTER_S as MARK_AFTER_S, BEFORE_S as MARK_BEFORE_S} from './mark-dump.mjs';
import {MarkList, idbMarkStore, MARKS_CHANGED_KEY, installId} from './mark-store.mjs';
import {PenTest, isPenTestSg} from './pen-test.mjs';
import {EventMoving} from './event-moving.mjs';
import {kindOf} from './bike-kind.mjs';
import {missingSetup, guessesOf, setupText, setupTab, setupSoft, FRC_GUESS_KJ} from './setup-check.mjs';

export const DS_VERSION = '0.104.0';
const BIKE_IDS = BIKES.map(b => b.id);
// Pen test (v0.94.0, pen-test.mjs): your state made to look like an event's pen; every event lookup goes through evRpc,
// which answers the fake event's and passes the rest to Sauce
const penTest = new PenTest();
const evRpc = penTest.wrapRpc(Common.rpc);
// settings window -> this window: start / cancel a pen test ({at}); this window -> settings window: its status ({text, active})
export const PEN_TEST_KEY = 'director-sportif-pen-test';
export const PEN_TEST_STATUS_KEY = 'director-sportif-pen-test-status';
const SEGMENT_TAIL_S = 15;   // a pass's recording runs this long past the line
const RESULT_TRIES = 4, RESULT_WAIT_MS = 3000;   // your result: asked up to 4 times, 3 s apart, when the recording stops
// Zwift's event types with race physics (Sauce src/stats.mjs eventRaceTypes)
const RACE_EVENT_TYPES = new Set(['RACE', 'TIME_TRIAL', 'TEAM_TIME_TRIAL']);
const OBS_RETRY_MS = 30_000;   // = manifest.json (test/capture.test.mjs)
const OBS_TICK_RETRY_MS = 10_000;   // not connected: tried again on your ticks this often too
const CAPTURE_STORE = 'ds-captures';
// The title card (engine/title-card.mjs): this mod's own OBS scene and Browser source, and the page they show
const DS_TITLE = {scene: 'Director Sportif: title', input: 'Director Sportif title card', path: '/mods/director-sportif/pages/title.html'};
export const REHEARSAL_S = 90;   // a rehearsal records this long after the title
// settings window -> this window: rehearse ({at, cardId}); this window -> settings window: OBS status ({text, rehearsing})
export const REHEARSE_KEY = 'director-sportif-obs-rehearse';
export const OBS_STATUS_KEY = 'director-sportif-obs-status';
// the scene to go back to while the title is up ({scene, until}): a window closed mid-title switches back on reconnect
const TITLE_BACK_KEY = 'director-sportif-obs-title-back';
// the race index (YouTube chapters) of the video OBS is recording: kept across a window reopen mid-race
const RACE_INDEX_KEY = 'director-sportif-race-index';
// Road stretches your own riding measured (engine/surface-learn.mjs): plain localStorage, saved each minute
const SURFACE_LEARN_KEY = 'director-sportif-surface-learn';

/* A file to Downloads (Sauce's windows save downloads there). */
function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // v0.103.1: freed after 10 min, not 10 s: the save window may sit unanswered (behind Zwift) while the file is still
    // to be read (2026-12-20: a race's save never reached Downloads; the store still had it)
    setTimeout(() => URL.revokeObjectURL(url), 600_000);
}

const stamp = (ms = Date.now()) => {
    const d = new Date(ms), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
};
import {loadIndex, itemKey, planFor, powerFor, PLANS_SEGMENT, PLANS_ARCH} from './engine/race-card.mjs';

const fetchJSON = url => fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${url}`))));
const cardPlanKey = id => `raceCardPlan-${id}`;   // your plan per card: this computer only (the cards are facts)
// The card last picked on the Race card tab (and rehearsed). Plain localStorage, like the bike check: Sauce's settings
// store didn't bring it back after a Sauce restart (2026-10-19, cause not found; its store is per window id).
const CARD_PICKED_KEY = 'director-sportif-race-card-picked';
// Race cards the rider imported (race-cards-live.mjs importCard): plain localStorage for the same reason, shared by
// both windows; the settings window imports, this window hears it (storage event) and looks for the card again
const IMPORTED_CARDS_KEY = 'director-sportif-imported-cards';
const importedCards = () => {
    try { return JSON.parse(localStorage.getItem(IMPORTED_CARDS_KEY)) || []; } catch (e) { return []; }
};
const saveImportedCards = list => localStorage.setItem(IMPORTED_CARDS_KEY, JSON.stringify(list));

const doc = document.documentElement;
// The event the bike was last checked for (plain localStorage: picking a bike reloads the window)
const BIKE_CHECKED_KEY = 'director-sportif-bike-checked';
const REMINDERS_DONE_KEY = 'director-sportif-reminders-done';   // [subgroup id]: events whose pen reminders were all answered (v0.92.0)
const HR_ACKED_KEY = 'director-sportif-hr-acked';   // {sg, acks: {athleteId: times}}: "I know" this event (team-hr.mjs)
const GAP_ACKED_KEY = 'director-sportif-gap-acked';   // the event or day "I know" was pressed for (gap-note.mjs)
const STALE_MS = 5000;   // no data for this long: waiting for Zwift
const FRC_UNSET_KEY = 'director-sportif-frc-unset-v1';   // the stored 15 kJ default made unset once (v0.97.0)

export const SETTING_DEFAULTS = {
    solidBackground: false,
    backgroundColor: '#00ff00',
    fitWindow: true,     // size the window to the status panel
    textScale: 100,
    // see-through like Sauce's grid; mouse over shows the window (Sauce themes.scss). '' = the app's theme
    themeOverride: 'transparent-dark',
    bike: DEFAULT_BIKE,
    wheels: DEFAULT_WHEELS,
    aeroSocks: false,
    myCda: null,
    myFtpW: null,        // empty: your Zwift profile's FTP
    myFrcKJ: null,       // empty: a 15 kJ guess, and the window says so (setup-check.mjs, v0.97.0)
    myPmaxW: null,       // empty: 4.5 × FTP (the bridge plan's ceiling as FRC goes)
    levelJumpPct: 50,    // the power level's "jump": over this % of max power (never under FTP; PLAN §31)
    autoRecordEvents: false,   // record every event you join (capture format); you turn it on
    recordAlways: false,       // and record all the time outside events (a file per free ride; you turn it on)
    recordSegments: true,      // a segment card in a free ride records each pass, a short file of its own, if nothing's recording
    callLeadS: 1.5,            // say a jump this long before the spot: your reaction
    penStartS: START_AT_S,     // in the pen: "start in N seconds" (v0.94.0; 0 = off)
    penRamp: true,             // in the pen: "ramp up power" at 5 s (v0.94.0)
    audioDelayS: 0,            // the voice reaches your ears this long after the windows show it (v0.68.1: earbuds, a mixer, Bluetooth; the user: 1 s); negative = before (v0.69.1)
    uturnHoldS: 2.5,           // and a U-turn this much earlier still: how long your button takes (keyboard or Stream Deck 0, Companion, Play, Ride about 2.5)
    practiceRace: false,       // every ride counts as a race: the race-only calls on, the not-a-race ones off
    outcomeChime: true,        // a chime when step, block and ease off worked or failed (outcome.mjs; the word is colored either way)
    bridgeButton: false,       // a Bridge button in the window (you say you want to bridge; bridge.mjs)
    swapButton: false,         // a Swap button in the window: the coached bike swap, to practice (v0.70.0; swap.mjs)
    markButtons: false,        // Experimental: a row of marks in the hidden buttons (v0.82.0, intent.mjs MARKS)
    markSaveNow: false,        // a mark sent (markSend) or its file saved at once, not kept for a note (v0.84.0, mark-store.mjs)
    markSend: false,           // Experimental: marks may be sent to caffecter (/api/mark, no account; v0.85.0, PLAN §41)
    intentButtons: false,      // Experimental: the intent rows in the hidden buttons, recorded only (v0.82.0, intent.mjs)
    recordFast: false,         // Experimental: your own state at every update Sauce sends ('states', up to 5 a second) into the recording (v0.89.0, capture.mjs fast)
    swapBike: '',              // the bike you swap to ('' = the meters keep the bike they have); traded with bike at "go"
    swapWheels: '',            // and its wheels ('' = the same wheels)
    swapGoS: 3,                // "go go go" this long after "swap now" (learn it from practice)
    obsEnabled: false,         // connect to OBS (its WebSocket server) for the video clocks
    obsUrl: 'ws://127.0.0.1:4455',
    obsPassword: '',           // OBS's WebSocket password: kept in this window's settings on this computer
    obsRecordWithRace: false,  // start / stop OBS recording with the Director Sportif's recording
    obsTitleS: 15,             // the video opens on the title card this long (0 = none)
    caffecterSite: 'www',      // which site Link to Caffecter links to (caffecter-link.mjs SITES; staging for testing)
    linkName: 'My Zwift computer',   // what the site's account page calls this copy
    sendRaces: false,          // keep my races on caffecter.com: sent while they record (ride-sender.mjs; linked, events only)
    sendGarage: false,         // send my garage (the Garage Attendant's settings) to caffecter.com after each change (garage-send.mjs)
    // pen reminders (v0.92.0, reminders.mjs): each off until ticked in the Reminders tab
    ...Object.fromEntries(REMINDER_ITEMS.map(it => [it.key, false])),
    [REMINDER_OWN_KEY]: '',
};

/*
 * Fill in missing settings one key at a time. Never settingsStore.setDefault(): it only writes into an empty store,
 * so settings added in a later version would stay undefined for everyone who already saved once. The per-type call
 * delivery (v0.9.0) starts from the old single switches (speakCalls, speechChime, selfMessages), if any.
 */
function applyDefaults() {
    // v0.97.0: FRC had a default of 15 kJ written into everyone's settings, so a guess looked like your number. Once:
    // a stored 15 becomes unset (the window then asks for yours; a rider whose FRC really is 15 types it once)
    try {
        if (!localStorage.getItem(FRC_UNSET_KEY)) {
            if (Number(Common.settingsStore.get('myFrcKJ')) === FRC_GUESS_KJ) Common.settingsStore.set('myFrcKJ', null);
            localStorage.setItem(FRC_UNSET_KEY, '1');
        }
    } catch (e) { /* storage off: the default stays */ }
    for (const [k, v] of Object.entries(SETTING_DEFAULTS)) {
        Common.settingsStore.get(k, v);
    }
    const s = Common.settingsStore.get();
    // Sauce read the theme before the default above was written
    if (s.themeOverride) doc.dataset.theme = s.themeOverride;
    for (const [k, v] of Object.entries(deliveryDefaults(s))) {
        Common.settingsStore.get(k, v);
    }
}

/*
 * The bike check (engine/bike-check.mjs): Sauce doesn't say which bike you ride, so on joining an event the window
 * shows the bike type the meters use, with a dropdown to change it (a TT bike in a time trial; user, 2026-10-14).
 * Once per event; gone once answered or a minute into the race.
 */
function bikeChecker({speak, refit, onBike}) {
    const box = document.querySelector('#bike-check');
    const text = box.querySelector('.text');
    const sel = box.querySelector('select');
    let sg = null, eventName = null, said = null, open = false;
    const checked = () => {
        try { return localStorage.getItem(BIKE_CHECKED_KEY); } catch (e) { return null; }
    };
    const markChecked = () => {
        try { localStorage.setItem(BIKE_CHECKED_KEY, String(sg)); } catch (e) { /* asks again after a reload */ }
    };
    const close = () => {
        open = false;
        box.hidden = true;
        refit();
    };
    const render = () => {
        const bike = Common.settingsStore.get('bike') || DEFAULT_BIKE;
        const b = BIKES.find(x => x.id === bike) || BIKES[0];
        const c = bikeCheckText({bike: b.label, sayName: b.label.replace(/ \(.*\)$|:.*$/, ''), isTT: b.id === 'tt', eventName});
        text.textContent = c.text;
        box.classList.toggle('warn', c.warn);
        sel.value = b.id;
        box.hidden = false;
        open = true;
        refit();
        if (c.say !== said) {
            said = c.say;
            speak(c.say);
        }
    };
    sel.innerHTML = options(BIKES, Common.settingsStore.get('bike') || DEFAULT_BIKE);
    sel.addEventListener('change', () => {
        markChecked();
        Common.settingsStore.set('bike', sel.value);   // the model reads it on every tick (main: settings)
        onBike(sel.value);
        close();
    });
    box.querySelector('.ok').addEventListener('click', () => {
        markChecked();
        close();
    });
    return {
        update(me) {
            const s = me && me.state;
            if (!s || !me.self) return;
            const id = s.eventSubgroupId || null;
            if (id !== sg) {
                sg = id;
                eventName = null;
                said = null;
                const started = Number.isFinite(s.eventDistance) && s.eventDistance > 1;
                if (id && !started && checked() !== String(id)) {
                    render();
                    Promise.resolve().then(() => evRpc.getEventSubgroup(id))
                        .then(x => x && x.eventId != null ? evRpc.getEvent(x.eventId) : null)
                        .then(e => {
                            if (sg === id && open && e && e.name) {
                                eventName = e.name;
                                render();
                            }
                        }).catch(e => console.warn('event name', e));
                } else if (open) {
                    close();
                }
            } else if (open && Number.isFinite(s.eventDistance) && s.eventDistance > 500) {
                close();   // the race is under way
            }
        },
    };
}

/*
 * Pen reminders (reminders.mjs, v0.92.0): in an event's pen, each reminder switched on in turn, on screen with Yes
 * (and Yes to all once they were all answered in an earlier entry), said again every 30 s; gone at the start. What was
 * answered is kept per event, so a reopened window offers Yes to all.
 */
function reminderChecker({refit, say, cardName, onPick, asksFor = (list) => list}) {
    const box = document.querySelector('#reminder');
    const text = box.querySelector('.text');
    const pick = box.querySelector('.pick');
    const yes = box.querySelector('.yes');
    const yesAll = box.querySelector('.yes-all');
    const load = () => {
        try { return JSON.parse(localStorage.getItem(REMINDERS_DONE_KEY)) || []; } catch (e) { return []; }
    };
    const rem = new Reminders({done: load()});
    const keep = () => {
        try { localStorage.setItem(REMINDERS_DONE_KEY, JSON.stringify([...rem.done].slice(-20))); } catch (e) { /* asks for all again */ }
    };
    let shownId = null, last = null, readTimer = null;
    const close = () => {
        if (box.hidden) return;
        box.hidden = true;
        shownId = null;
        refit();
    };
    const nameOf = (list, id) => {
        const x = list.find(b => b.id === id);
        return x ? String(x.label).replace(/\s*\(.*\)\s*$/, '').trim() : null;
    };
    yes.addEventListener('click', () => {
        if (yes.disabled) return;
        if (shownId && rem.yes(shownId)) keep();
        shownId = null;
        if (last) last();
    });
    // the bike / wheels reminder's list: a pick sets that setting and answers the reminder (as Yes, no wait)
    pick.addEventListener('change', () => {
        const key = shownId && PICK_SETTING[shownId];
        if (!key || !pick.value) return;
        Common.settingsStore.set(key, pick.value);
        onPick(key, pick.value);
        if (rem.yes(shownId)) keep();
        shownId = null;
        if (last) last();
    });
    yesAll.addEventListener('click', () => {
        if (rem.yesAll()) keep();
        shownId = null;
        if (last) last();
    });
    return {
        update(me) {
            if (!me || !me.self || !me.state) return;
            const get = k => Common.settingsStore.get(k);
            const s = me.state;
            const show = (now = Date.now()) => {
                // only what couldn't be checked, and none while the pen setup waits for its press or runs (pen-setup.mjs)
                const r = rem.update({sg: s.eventSubgroupId || null, inPen: inPen(me), list: asksFor(reminderList(get), me), now});
                if (!r) return close();
                const words = reminderText(r.item, {bike: nameOf(BIKES, get('bike') || DEFAULT_BIKE),
                                                    wheels: nameOf(WHEELS, get('wheels') || DEFAULT_WHEELS),
                                                    card: cardName(), hr: s.heartrate});
                if (r.item.id !== shownId) {   // a new reminder: Yes waits READ_S, time to look before answering
                    yes.disabled = yesAll.disabled = true;
                    clearTimeout(readTimer);
                    readTimer = setTimeout(() => { yes.disabled = yesAll.disabled = false; }, READ_S * 1000);
                }
                const key = PICK_SETTING[r.item.id];
                if (r.item.id !== shownId || text.dataset.words !== words) {
                    text.textContent = r.item.own ? words : translate(words).text + (key ? ' ' + translate(PICK_WORDS).text : '');
                    text.dataset.words = words;
                    if (key) {
                        const list = key === 'bike' ? BIKES : WHEELS;
                        pick.innerHTML = options(list, get(key) || (key === 'bike' ? DEFAULT_BIKE : DEFAULT_WHEELS));
                    }
                    pick.hidden = !key;
                }
                yes.textContent = translate('Yes').text;   // v0.94.0: the buttons in your language too
                yesAll.textContent = translate('Yes to all').text;
                yesAll.hidden = !r.yesAll;
                box.title = `Reminder ${r.left > 1 ? `(${r.left} left)` : '(the last)'}: press Yes once you've checked it (it waits ${READ_S} s: time to look). ` +
                    'Said again every 30 s until you do. Set them in Settings, Reminders';
                const opened = box.hidden;
                box.hidden = false;
                shownId = r.item.id;
                if (opened) refit();
                if (r.say) say(words, !!r.item.own);
            };
            last = () => show();
            show();
        },
    };
}

/*
 * The heart rate banner (team-hr.mjs): a rider in your race (you or a teammate) with no heart rate stays on screen,
 * red, until you press "I know" (the user, 2026-10-28: some races DQ or halve the points, so it must not get lost in
 * the calls). A teammate: once per event; you: up to 3 times (team-hr.mjs). The acks are kept for this event only, so
 * a reopened window doesn't ask again.
 */
function hrChecker({watch, refit}) {
    const box = document.querySelector('#hr-check');
    let sg = null, restored = null, shown = '';
    const load = () => {
        try { return JSON.parse(localStorage.getItem(HR_ACKED_KEY)) || null; } catch (e) { return null; }
    };
    const acks = () => {
        const kept = load();
        return kept && kept.sg === sg && kept.acks ? kept.acks : {};
    };
    const save = a => {
        try { localStorage.setItem(HR_ACKED_KEY, JSON.stringify({sg, acks: a})); } catch (e) { /* asks again after a reopen */ }
    };
    const close = () => {
        if (box.hidden) return;
        box.hidden = true;
        box.replaceChildren();
        shown = '';
        refit();
    };
    return {
        update(me, th) {
            const id = me && me.self && me.state ? me.state.eventSubgroupId || null : null;
            if (me && !me.self) return;
            sg = id;
            // a reopened window: this event's acks back into the watch, once it runs for the event (it resets on a new one)
            if (sg && th && restored !== sg) {
                restored = sg;
                for (const [a, n] of Object.entries(acks())) watch.ack(Number(a), n);
                return;   // shown from the next tick, acks applied
            }
            const open = th && th.missing ? th.missing.filter(m => !m.acked) : [];
            if (!open.length) return close();
            const key = open.map(m => m.id).join(',');
            if (key === shown) return;
            shown = key;
            box.replaceChildren(...open.map(m => {
                const t = hrAckText(m);
                const row = document.createElement('div');
                row.className = 'row';
                const text = document.createElement('div');
                text.className = 'text';
                text.textContent = t.text;
                const ok = document.createElement('button');
                ok.textContent = t.button;
                ok.addEventListener('click', () => {
                    watch.ack(m.id);
                    const a = acks();
                    save({...a, [m.id]: (a[m.id] || 0) + 1});
                    row.remove();
                    shown = [...box.querySelectorAll('.row')].map(r => r.dataset.id).join(',');
                    if (!box.children.length) close();
                    else refit();
                });
                row.dataset.id = m.id;
                row.append(text, ok);
                return row;
            }));
            box.hidden = false;
            refit();
        },
    };
}

/*
 * The note that Sauce has no gaps here (gap-note.mjs): stays until "I know", then quiet for this event (outside an
 * event: for the day). What was pressed is kept, so a reopened window doesn't ask again.
 */
function gapNoter({refit}) {
    const box = document.querySelector('#gap-note');
    const stored = () => {
        try { return localStorage.getItem(GAP_ACKED_KEY); } catch (e) { return null; }
    };
    const note = new GapNote({acked: stored()});
    const text = box.querySelector('.text'), plain = {text: text.textContent, title: box.title};
    let offTag = null;
    const show = on => {
        if (box.hidden !== on) return;
        box.hidden = !on;
        refit();
    };
    box.querySelector('button').addEventListener('click', () => {
        note.ack();
        try { localStorage.setItem(GAP_ACKED_KEY, note.key); } catch (e) { /* asks again after a reopen */ }
        show(false);
    });
    return {
        // off: the tag the organizer turned Sauce off with for this event (#nooverlays / #hidethehud), else null
        update(me, source, off = null) {
            const s = me && me.self && me.state;
            if (!s || !source) return;
            if (off !== offTag) {
                offTag = off;
                text.textContent = off ? `The organizer turned Sauce off for this race (#${off}): no other riders, so no gaps, wheels or pack calls. Your own numbers still work` : plain.text;
                box.title = off ? 'A tag in the event description makes Sauce hide every other rider for the whole event, on any computer' : plain.title;
                if (!box.hidden) refit();
            }
            show(note.update(source, s.eventSubgroupId ? `sg ${s.eventSubgroupId}` : `day ${new Date().toDateString()}`, s.worldTime, !!off));
        },
    };
}

/*
 * A race you promised to caffecter.com (the title card told the riders in it) that isn't going (PLAN §24): yellow,
 * stays until OK, with what to do. Shown at Stop when it was never queued, or when the send queue gives up on it.
 */
/*
 * What the numbers need that isn't set (setup-check.mjs, v0.97.0): a yellow note until set; "Set it" opens the settings
 * on the You tab, "Later" hides it until the window opens again (a new missing setting shows it again).
 */
function setupNoter({refit}) {
    const box = document.querySelector('#setup-note');
    if (!box) return {update() {}};
    let shown = null, later = null, tab = 'you';
    box.querySelector('button.later').addEventListener('click', () => {
        later = shown;
        box.hidden = true;
        refit();
    });
    box.querySelector('button.set').addEventListener('click', () => {
        const a = document.querySelector('a.open-settings');
        if (!a) return;
        const href = a.getAttribute('href');
        a.setAttribute('href', `${href.split('#')[0]}#${tab}-tab`);
        try { a.click(); } finally { a.setAttribute('href', href); }
    });
    return {
        update(settings, zwiftFtpW, opts = {}) {
            const missing = missingSetup(settings, {zwiftFtpW, bikeIds: BIKE_IDS, ...opts});
            const text = setupText(missing);
            tab = setupTab(missing);
            box.classList.toggle('soft', setupSoft(missing));
            if (text === shown) return;
            shown = text;
            box.querySelector('.text').textContent = text;
            const hide = !text || text === later;
            if (box.hidden !== hide) { box.hidden = hide; refit(); }
        },
    };
}

function keepReminder({refit}) {
    const box = document.querySelector('#keep-note');
    if (!box) return {show() {}};
    let dismissed = null;   // the words OK was pressed on: not shown again (the queue says the same each time it tries)
    const close = () => {
        if (box.hidden) return;
        dismissed = box.querySelector('.text').textContent;
        box.hidden = true;
        refit();
    };
    box.querySelector('button').addEventListener('click', close);
    return {
        show(text) {
            if (text === dismissed) return;
            box.querySelector('.text').textContent = text;
            box.hidden = false;
            refit();
        },
    };
}

export async function main() {
    Common.initInteractionListeners();
    applyDefaults();
    const settings = Common.settingsStore.get();
    setLanguage(languageFrom(k => Common.settingsStore.get(k)));   // the Experimental tab's language (v0.81.0, PLAN §40)
    setOverrides(Common.settingsStore.get(OVERRIDES_KEY));         // and your own fixes to its phrases
    setStyles(settings, 1);
    const content = document.querySelector('#content');
    const el = {
        word: content.querySelector('.call-word'),
    };
    const fitter = windowFitter(content, {extras: () => ['#bike-check', '#hr-check', '#gap-note', '#drawer'].map(x => document.querySelector(x))});
    let fitCheckAt = 0;
    const fitWindow = () => {
        if (Common.settingsStore.get('fitWindow') !== false) fitter.fit();
    };
    let anyVoice = false;
    requestAnimationFrame(fitWindow);

    const roadMap = new RoadMap(courseId => Common.rpc.getCourseRoads(courseId));
    try { roadMap.learned = SurfaceLearn.fromJSON(JSON.parse(localStorage.getItem(SURFACE_LEARN_KEY) || 'null')); } catch (e) { roadMap.learned = new SurfaceLearn(); }
    const saveSurfaces = () => { try { localStorage.setItem(SURFACE_LEARN_KEY, JSON.stringify(roadMap.learned)); } catch (e) { /* kept this session */ } };
    setInterval(saveSurfaces, 60000);
    addEventListener('beforeunload', saveSurfaces);
    const cardPlan = id => Common.settingsStore.get(cardPlanKey(id)) || {};
    // A segment card in a free ride (segment-live.mjs): a pass records itself and is marked in the recording
    let segRec = false, segStopAt = null;
    const onPass = ({kind, card, item, uturn}) => {
        if (kind === 'arm' && !rec && Common.settingsStore.get('recordSegments')) {
            segRec = true;
            segStopAt = null;
            startRec({meta: {segment: item.name, cardId: card.id, uturn}}).catch(e => console.error('segment record', e));
        }
        if (rec) rec.event(Date.now(), {pass: kind, segment: item.segmentId, name: item.name, card: card.id, uturn: !!uturn});
        if (segRec && (kind === 'line' || kind === 'abort')) segStopAt = Date.now() + SEGMENT_TAIL_S * 1000;
    };
    const segmentCards = new SegmentCards({cards: importedCards, segment: id => Common.rpc.getSegment(id), roadMap, planFor: cardPlan, onPass});
    const sgRoutes = new Map();     // subgroup id -> its routeId (raceFor's getEventSubgroup): the race card's route at once
    const gaCard = new GaCardWriter({getSetting: k => Common.rpc.getSetting(k), setSetting: (k, v) => Common.rpc.setSetting(k, v)});
    const raceCards = new RaceCards({fetchJSON,
                                     routeName: sauceRouteName((id, o) => Common.getRoute(id, o)),
                                     planFor: cardPlan,
                                     imported: importedCards,
                                     segments: segmentCards,
                                     leads: () => ({leadS: Number(settings.callLeadS) || 0, turnLeadS: Number(settings.uturnHoldS) || 0}),
                                     // your card's setups to the Garage Attendant's Race card buttons (ga-card.mjs)
                                     eventRoute: sg => sgRoutes.get(sg) ?? null,
                                     onCard: card => gaCard.use(card, card && Common.settingsStore.get(cardSetupsKey(card.id))).catch(e => console.warn('gaCard', e))});
    // your setups for the card in use changed in the settings window: handed over again
    Common.settingsStore.addEventListener('set', ev => {
        const card = raceCards.card;
        if (card && ev.data.key === cardSetupsKey(card.id)) gaCard.use(card, ev.data.value).catch(e => console.warn('gaCard', e));
    });
    window.addEventListener('storage', ev => {
        if (ev.key === IMPORTED_CARDS_KEY) raceCards.refresh();
    });
    // Race or not, per event (eventSubgroupId): looked up once; no event = not a race (free ride)
    const eventTypes = new Map();   // subgroup id -> eventType | 'pending' | null (lookup failed)
    const noDraftSgs = new Map();   // subgroup id -> true when its rules say no drafting (a race of truth; v0.91.0)
    const eventBikes = new Map();   // subgroup id -> the bike the event puts you on (ga-cda.mjs eventBikeOf), PLAN §44
    const raceFor = me => {
        const sg = me && me.state && me.state.eventSubgroupId;
        // practice race (the user, 2026-10-30: race skills need practice): every ride counts as a race (an event's
        // subgroup still looked up below: the race card's route comes from it)
        const practice = !!Common.settingsStore.get('practiceRace');
        if (!sg) return practice ? true : false;
        if (!eventTypes.has(sg)) {
            eventTypes.set(sg, 'pending');
            Promise.resolve().then(() => evRpc.getEventSubgroup(sg))
                .then(x => {
                    noDraftSgs.set(sg, !!(x && Array.isArray(x.rulesSet) && x.rulesSet.includes('NO_DRAFTING')));
                    if (x && Number.isFinite(Number(x.routeId)) && x.routeId) sgRoutes.set(sg, Number(x.routeId));
                    eventBikes.set(sg, eventBikeOf(x, null));
                    return x && x.eventId != null ? evRpc.getEvent(x.eventId).then(e => {
                        const b = eventBikeOf(x, e);
                        eventBikes.set(sg, b);
                        // the Garage Attendant's setups skip the kit in an event that forces a jersey (your own event only)
                        if (me.self && sg > 0) Common.rpc.setSetting(DS_EVENT_KEY, dsEventOf(sg, b)).catch(err => console.warn('event for the Garage Attendant', err));
                        return e;
                    }) : null;
                })
                .then(e => eventTypes.set(sg, (e && e.eventType) || null))
                .catch(e => {
                    eventTypes.set(sg, null);
                    console.warn('event type', e);
                });
        }
        if (practice) return true;
        const t = eventTypes.get(sg);
        return t && t !== 'pending' ? RACE_EVENT_TYPES.has(t) : null;
    };
    // the ride's mode for the intent buttons (intent.mjs modeOf): from the same lookup
    const modeFor = me => {
        const sg = me && me.state && me.state.eventSubgroupId;
        if (sg) raceFor(me);   // starts the lookup
        return modeOf({inEvent: !!sg, eventType: sg ? eventTypes.get(sg) ?? 'pending' : null,
                       practiceRace: !!Common.settingsStore.get('practiceRace')});
    };
    // a time trial for the director (v0.91.0): the event is a TT or has no drafting, or you set the mode to TT (Intent
    // buttons); a TT bike or no draft at all the engine sees itself
    const ttFor = me => {
        const sg = me && me.state && me.state.eventSubgroupId;
        // a team time trial too (2026-12-25: with the TT bike setting needing no draft, a TTT's drafting took it out of TT mode)
        if (sg && (eventTypes.get(sg) === 'TIME_TRIAL' || eventTypes.get(sg) === 'TEAM_TIME_TRIAL' || noDraftSgs.get(sg) === true)) return true;
        try {
            if (Common.settingsStore.get('intentButtons') && intent.modeSet === 'tt') return true;
        } catch { /* the intent rows not set up yet */ }
        return null;
    };
    // aero socks: the Garage Attendant's read of the socks you wear (ga-socks.mjs), else the You tab's checkbox
    let gaClothes = null;
    Common.rpc.getSetting('gaClothes').then(v => { gaClothes = v; }).catch(() => {});
    Common.subscribe('setting-change', ({key, value} = {}) => { if (key === 'gaClothes') gaClothes = value; }, {source: 'app'});
    const aeroSocks = () => aeroSocksNow(gaClothes, settings.aeroSocks);
    // your CdA per bike, kept by the Garage Attendant (ga-cda.mjs, PLAN §44): its live state (on your athlete data, every
    // 5 s; older than GA_FRESH_MS = not running, so no bike), its bike list and what it keeps. The model uses the kept
    // CdA of the bike you ride (withKept); the read is handed back to it (handCda, below)
    const GA_FRESH_MS = 30000;
    let gaLive = null, gaBikesNow = null, gaCdaNow = null;
    // the bike the event puts you on wins over the Attendant's (a forced bike, or the Steel for a TT frame in a no-TT event:
    // the garage still shows yours); a forced bike needs no Attendant at all
    const gaCombo = () => {
        const c = gaLive && Number(gaLive.ts) > Date.now() - GA_FRESH_MS ? comboOf(gaLive, gaBikesNow) : null;
        const ev = mySg ? eventBikes.get(mySg) : null;
        return eventCombo(c, ev, {ttFrame: c && c.type ? null : ['tt', 'espada'].includes(settings.bike)});
    };
    const keptModel = m => { const c = gaCombo(); return withKept(m, keptOf(gaCdaNow, c), c); };
    const engine = new MeterEngine({
        raceFor,
        ttFor,
        // the event's no-drafting rule alone: no draft there says nothing about your bike (meter-engine bikeUnknown)
        noDraftFor: me => { const sg = me && me.state && me.state.eventSubgroupId; return sg ? noDraftSgs.get(sg) === true : null; },
        modelFor: me => keptModel(riderModel({athlete: me.athlete, bike: settings.bike, wheels: settings.wheels,
                                               socks: aeroSocks(), myCda: settings.myCda})),
        // Road surfaces from Zwift's map (dirt, wood, brick… roll slower than pavement)
        roadMap,
        // Your route ahead, from Sauce's route data (as its elevation window builds it): climbs seen alone, from the start
        // (traced every 5 m with your world's altitude: sauceRouteLoader; v0.72.3)
        routeAhead: new RouteAhead(sauceRouteLoader({getRoute: (id, o) => Common.getRoute(id, o), getWorldList: () => Common.getWorldList(),
                                                     zToAltitude: (m, z) => Common.zToAltitude(m, z)})),
        // The race card for your event's route, with your plan from the settings window
        raceCards,
        // Your FTP and FRC for the FRC meter (settings; FTP from your Zwift profile when not set)
        fitnessFor: me => ({ftpW: Number(settings.myFtpW) > 0 ? Number(settings.myFtpW) : me.athlete && me.athlete.ftp,
                            frcJ: (Number(settings.myFrcKJ) > 0 ? Number(settings.myFrcKJ) : FRC_GUESS_KJ) * 1000,
                            pMaxW: Number(settings.myPmaxW) > 0 ? Number(settings.myPmaxW) : null,
                            jumpPct: Number(settings.levelJumpPct) > 0 ? Number(settings.levelJumpPct) / 100 : null}),
    });
    // the engine's watch as it is when asked (never a copy kept from now: v0.63.1)
    const hrCheck = hrChecker({watch: {ack: (id, n) => engine.teamHrWatch.ack(id, n)}, refit: () => requestAnimationFrame(fitWindow)});
    const gapNote = gapNoter({refit: () => requestAnimationFrame(fitWindow)});
    const keepNote = keepReminder({refit: () => requestAnimationFrame(fitWindow)});
    const setupNote = setupNoter({refit: () => requestAnimationFrame(fitWindow)});
    let zwiftFtpW;   // your Zwift profile's FTP from your ticks (the FTP fallback); undefined = no tick yet, not "missing"
    const zwiftFtpKnown = () => (zwiftFtpW === undefined ? 1 : zwiftFtpW);
    let deckSwapSeen = false;   // a Stream Deck swap came in this window (v0.97.1): then a missing swap bike is said
    const checkSetup = () => setupNote.update(Common.settingsStore.get(), zwiftFtpKnown(), {deckSwap: deckSwapSeen});
    checkSetup();
    Common.settingsStore.addEventListener('set', checkSetup);
    // pen reminders (v0.92.0): said like the plan check, at once, the Reminders call type's own chime / voice
    // the pen setup (pen-setup.mjs; the user, 2026-12-25): in the pen, with the Garage Attendant running, "pen setup: …"
    // and Set up now until pressed; the press has the Attendant read your bike and run the card's start. Then the
    // reminders ask only what couldn't be checked
    const penSetup = new PenSetup();
    const penBox = document.querySelector('#pen-setup');
    let penState = null, penWorkNow = null, penSeenAt = null;
    const gaFresh = () => !!(gaLive && Number(gaLive.ts) > Date.now() - GA_FRESH_MS);
    const cardForGa = () => {
        const card = raceCards.card;
        return card ? gaCardOf(card, Common.settingsStore.get(cardSetupsKey(card.id))) : null;
    };
    const penAsksFor = (list, me) => {
        if (!['done', 'late', 'none'].includes(penState)) return [];
        const s = me.state, sg = s.eventSubgroupId || null;
        const ev = sg ? eventBikes.get(sg) || null : null;
        const checked = checkedBike(gaLive, sg);
        const gb = checked && gaBikesNow && Array.isArray(gaBikesNow.bikes) ?
            gaBikesNow.bikes.find(b => b && typeof b.name === 'string' && b.name.toLowerCase() === checked.bike.toLowerCase()) : null;
        const last = gaLive && gaLive.last;
        return penAsks(list, {hr: s.heartrate, card: raceCards.card ? raceCards.card.name : null, checked,
                              wheelKnown: !!(gb && (gb.wheel || gb.wheels === 'Other')),
                              kitOn: penState === 'done' && !!(penWorkNow && penWorkNow.kit) && !!last && !['refused', 'failed'].includes(last.result),
                              jerseyForced: !!(ev && ev.jerseyHash)});
    };
    penBox.querySelector('.go').addEventListener('click', () => {
        const ask = penSetup.press();
        if (!ask) return;
        Common.rpc.setSetting('gaAsk', ask).catch(e => console.warn('pen setup', e));
        if (rec) rec.event(Date.now(), {penSetup: 'press', work: penWorkNow});
        penBox.querySelector('.go').hidden = true;
        penBox.querySelector('.text').textContent = translate('setting up…').text;
    });
    const penUpdate = me => {
        if (!me || !me.self || !me.state) return;
        const s = me.state, sg = s.eventSubgroupId || null;
        const st = sg ? eventStart(sg) : null;
        penWorkNow = penWork({gaFresh: gaFresh(), card: cardForGa(), ev: sg ? eventBikes.get(sg) || null : null});
        const r = penSetup.update({sg, inPen: inPen(me), work: penWorkNow, startMs: Number.isFinite(st) ? st : null, now: Date.now(), ga: gaLive});
        penState = r.state;
        const show = r.state === 'ask' || r.state === 'running';
        if (show) {
            const words = r.state === 'ask' ? penText(penWorkNow) : 'setting up…';
            const text = penBox.querySelector('.text');
            if (text.dataset.words !== words) { text.textContent = translate(words).text; text.dataset.words = words; }
            const go = penBox.querySelector('.go');
            go.hidden = r.state !== 'ask';
            go.textContent = translate('Set up now').text;
            if (r.say) reminderSay('pen setup?', false);   // i18n p.setup-q
        }
        if (penBox.hidden === show) { penBox.hidden = !show; requestAnimationFrame(fitWindow); }
        // the bike the Attendant read: the You tab's bike type follows it (a TT setting left on: the 12-25 race)
        const c = checkedBike(gaLive, sg);
        if (c && gaLive.checked.at !== penSeenAt) {
            penSeenAt = gaLive.checked.at;
            const t = bikeTypeOf(c.type, settings.bike);
            if (rec) rec.event(Date.now(), {penChecked: {bike: c.bike, type: c.type, was: settings.bike, to: t}});
            if (t && t !== settings.bike) { Common.settingsStore.set('bike', t); settings.bike = t; }
            // no type (a halo): unknown until the start shows whether it drafts (meter-engine bikeFound)
            engine.bikeUnknown = t ? null : {sg, bike: c.bike};
        }
    };
    const reminderSay = (words, own) => {
        const how = delivery.reminder;
        if (!how || !(how.chime || how.voice)) return;
        const tones = how.chime ? (CALL_TYPES.find(t => t.id === 'reminder') || {}).tones : null;
        const v = own ? {text: words, lang: undefined} : spoken(translate(words, {spoken: true}).text, {translated: translate(words).translated});
        if (how.voice) speaker.utter(v.text, {chime: !!tones, tones: tones || undefined, lang: v.lang});
        else speaker.ding(tones);
        speechGuard.lastAt = Date.now();
    };
    const reminderCheck = reminderChecker({refit: () => requestAnimationFrame(fitWindow), cardName: () => (raceCards.card ? raceCards.card.name : null),
        onPick: (key, id) => { settings[key] = id; }, asksFor: penAsksFor,
        say: reminderSay});
    // you promised this race to caffecter.com (PLAN §24): Keep my races on, and linked, so it will go
    const promised = () => !!Common.settingsStore.get('sendRaces') && !!readLink();
    // Calls (calls.mjs): each type delivered as its settings say (text / chime / voice).
    const delivery = {};
    const readDelivery = () => {
        for (const t of CALL_TYPES) delivery[t.id] = deliveryFor(settings, t.id);
        anyVoice = CALL_TYPES.some(t => delivery[t.id].voice);
    };
    readDelivery();
    // A setting changed in the settings window: applied here, never by reloading (v0.26.0: a reload ended the recording
    // and lost the OBS recording it had started; the user, 2026-10-19). The model, FTP / FRC and the plan read
    // `settings` / the store on every tick.
    Common.settingsStore.addEventListener('set', ev => {
        if (!ev.data.remote) {
            return;
        }
        Object.assign(settings, Common.settingsStore.get());
        const key = ev.data.key;
        if (['backgroundColor', 'solidBackground', 'backgroundAlpha', 'textScale', 'fitWindow'].includes(key)) {
            setStyles(settings, 1);
            requestAnimationFrame(fitWindow);
        } else if (/^call[A-Z]/.test(key)) {
            readDelivery();
        } else if (['obsEnabled', 'obsUrl', 'obsPassword'].includes(key)) {
            obsReconnect();
        } else if (key === 'bridgeButton') {
            showBridge();
        } else if (key === 'swapButton') {
            showSwap();
        } else if (key === 'recordFast') {
            fastWatch();
        } else if (key === 'markButtons' || key === 'intentButtons') {
            if (key === 'markButtons' && !Common.settingsStore.get('markButtons')) {
                for (const d of markBuf.flush()) saveDump(d);   // what was collecting is saved; the buffer stops
                markBuf.ticks = [];
            }
            drawer.build();
        } else if ([...LANGUAGE_KEYS, OVERRIDES_KEY].includes(key)) {
            setLanguage(languageFrom(k => Common.settingsStore.get(k)));   // your own language is added first,
            setOverrides(Common.settingsStore.get(OVERRIDES_KEY));        // then its phrases
        }
    });
    const speaker = new Speaker();
    const speechGuard = {lastAt: -Infinity};   // the two lanes never talk over each other (calls.mjs CROSS_GAP_S)
    const audioDelayS = () => audioDelayOf(settings.audioDelayS);   // v0.69.1: may be negative (the voice early)
    const announcer = new Announcer({guard: speechGuard, delayS: audioDelayS});
    const bendAnnouncer = new Announcer({...BEND_LANE, guard: speechGuard, delayS: audioDelayS});
    const bikeCheck = bikeChecker({speak: text => { if (anyVoice) speaker.utter(text); }, onBike: id => { settings.bike = id; },
                                   refit: () => requestAnimationFrame(fitWindow)});
    // The data object goes out to the Grid and any other window of ours: docs/DS-DATA.md "Transport"
    let channel = null;
    try {
        channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
    } catch (e) {
        console.warn('data channel', e);
    }
    // the "open the Grid" hint: gone once a Grid has said hello (grid.mjs posts it as it opens), and from then on
    const hint = content.querySelector('.hint');
    const GRID_SEEN_KEY = 'director-sportif-grid-seen';
    try { if (localStorage.getItem(GRID_SEEN_KEY)) hint.hidden = true; } catch (e) { /* no storage: shown */ }
    if (channel) {
        channel.addEventListener('message', ev => {
            if (!ev.data || ev.data.type !== 'hello' || hint.hidden) return;
            hint.hidden = true;
            try { localStorage.setItem(GRID_SEEN_KEY, '1'); } catch (e) { /* this session only */ }
        });
    }
    let publishing = false, publishWarned = false;   // the data object through Sauce: one request at a time
    addEventListener('pagehide', () => {   // closed: Sauce would keep the last object (a display also goes by its ts)
        try { Common.rpc.updateAthleteData('self', {[DS_ATHLETE_KEY]: null}); } catch (e) { /* Sauce gone */ }
    });
    const outcomes = new OutcomeWatch();   // did the call work? (outcome.mjs)
    let outcome = null;                    // {result, word, until}: colored on the line
    const wordsHold = new Map();   // All words: a word stays WORDS_HOLD_S after it goes (grid-fields.mjs allWords)
    // The status panel: what the engine is doing, the route and card, the call now (the meters are on the Grid)
    let lastTick = 0, routeId = null, routeName = null;
    const setText = (node, text) => {
        if (node.textContent !== text) node.textContent = text;
    };
    let mySg = null;   // your event (eventSubgroupId) on the last tick of yours; null = free ride
    const evMoving = new EventMoving();
    let movingNow = false;   // your event under way on the last tick of yours (event-moving.mjs)
    let myName = null;
    // the event's name, category and start for the title card: looked up once per event
    let evInfo = {sg: null, ready: Promise.resolve(null), at: 0, done: true, value: null};
    // the race you signed up for, from Sauce's event list (join reminders, v0.67.1): looked at every 30 s, Sauce asked
    // for newer events every 10 min (its own refresh may be slower); errors leave the last answer
    const joinWatch = new JoinWatch(), penStart = new PenStartWatch(), serverClock = new ServerClock();
    let nextJoin = null, lastNewer = 0;
    const refreshSignups = async () => {
        try {
            if (Date.now() - lastNewer > 600000) { lastNewer = Date.now(); await Common.rpc.loadNewerEvents().catch(() => null); }
            nextJoin = upcomingSignups(await Common.rpc.getCachedEvents(), Date.now());
        } catch (e) { console.warn('event signups', e); }
    };
    refreshSignups();
    setInterval(refreshSignups, 30000);
    // the event's start for the auto-record: ms, 'pending' (being looked up, up to 10 s) or null (not known: no wait)
    const eventStart = sg => {
        if (!sg || evInfo.sg !== sg) return 'pending';
        if (evInfo.done) return evInfo.value && Number.isFinite(evInfo.value.startMs) ? evInfo.value.startMs : null;
        return Date.now() - evInfo.at < 10_000 ? 'pending' : null;
    };
    // the event's bike in its record: only what it sets
    const eventBikeFields = v => {
        const b = v && v.bike;
        return b ? {...(b.bikeHash ? {bikeHash: b.bikeHash} : {}), ...(b.jerseyHash ? {jerseyHash: b.jerseyHash} : {}), ...(b.noTT ? {noTT: true} : {})} : {};
    };
    const noteEvent = sg => {
        if (!sg || evInfo.sg === sg) return;
        const info = {sg, at: Date.now(), done: false, value: null};
        evInfo = info;
        info.ready = Promise.resolve().then(() => evRpc.getEventSubgroup(sg)).then(async x => {
            const e = x && x.eventId != null ? await evRpc.getEvent(x.eventId).catch(() => null) : null;
            const startMs = x && (Number.isFinite(x.ts) ? x.ts : Date.parse(x.eventSubgroupStart));
            return {eventName: (e && e.name) || null, subgroup: (x && x.subgroupLabel) || null, eventType: (e && e.eventType) || null,
                    startMs: Number.isFinite(startMs) ? startMs : null, laps: eventLapsOf(x), sauceOff: sauceOffTag(x),
                    // how the event ends, for the report (caffecter): a timed group ride has no finish line (2026-12-05:
                    // Vikings Valhalla, 60 minutes, ends where you are; the report put a "finish" at the route's end)
                    durationS: x && x.durationInSeconds > 0 ? x.durationInSeconds : null,
                    distanceM: x && x.distanceInMeters > 0 ? x.distanceInMeters : null,
                    bike: eventBikeOf(x, e)};   // what the event puts you on (bikeHash, jerseyHash, no TT bikes): PLAN §44
        }).catch(e => {
            console.warn('event for the title', e);
            return null;
        }).then(v => {
            info.value = v;
            info.done = true;
            return v;
        });
    };
    let lastCda = null, cdaRecAt = 0;   // your CdA read as last published, and when the recording last got it
    let cdaUsedSource = null;           // the CdA source the recording last noted
    const cdaHand = new CdaHand();
    for (const [k, set] of [['gaBikes', v => { gaBikesNow = v; }], [GA_CDA_KEY, v => { gaCdaNow = v; }]]) {
        Common.rpc.getSetting(k).then(set).catch(() => {});
    }
    Common.subscribe('setting-change', ({key, value} = {}) => {
        if (key === 'gaBikes') gaBikesNow = value;
        if (key === GA_CDA_KEY) gaCdaNow = value;
    }, {source: 'app'});
    // a read handed over: the Attendant keeps it (Sauce setting dsCda), the recording notes it
    const handCda = (force = false) => {
        if (!lastCda || !lastCda.read || !lastCda.read.bare) return;
        const h = cdaHand.offer({read: lastCda.read.bare, combo: gaCombo(), gaCda: gaCdaNow, force});
        if (!h) return;
        Common.rpc.setSetting(DS_CDA_KEY, {v: 1, ts: Date.now(), key: h.key, entry: h.entry}).catch(e => console.warn('CdA to the Garage Attendant', e));
        if (rec) rec.event(Date.now(), {cdaHand: h});
    };
    // a swap: the read so far goes to the bike it was read on, then everything starts over
    const cdaSwapped = () => { handCda(true); cdaHand.reset(); engine.cdaSwap(); lastCda = null; };
    let rec = null, cp = null, flushTimer = null, saving = false, recName = null;   // the recording (below), used by the OBS link too
    let sendRide = null;   // this recording's key in the send queue (ride-sender.mjs), when it's to be kept on caffecter.com
    let recPromised = false;   // this recording holds a promised race (its event record says keep: true)
    // finished files: saved (Sauce's save window) only outside an event, never from the pen to the finish (save-queue.mjs)
    const saves = new SaveQueue(download), openedAt = Date.now();
    const saveNow = () => {
        if (!saves.size || saves.busy) return;
        saves.run(holdSaves({sg: mySg, ended: auto.hasEnded(mySg), lastTickMs: lastTick, nowMs: Date.now(), openedMs: openedAt}))
            .then(() => showRec());
    };
    let recSg = null;   // the event whose name went into this recording
    // sent to caffecter.com only once this recording has SEND_EVENT_S of riding IN the event: started (distance > 0), not
    // finished (v0.67.1; the user, 2026-11-14: "Caffecter.com got 4 saved rides from today. Two of them were free rides":
    // a free ride that ended in the next event's pen, and one that began as the last event let go after its finish)
    const SEND_EVENT_S = 60;
    let recEventMs = 0, recEventAt = null, recSendMarked = false;
    let recWatched = false;   // this recording's event is a watched rider's (spectating, v0.95.0), not yours
    let recRaced = false;   // and it saw that race under way (else no result: 2026-10-26, the warm-up's file closed in the pen got "0 finishers")
    let stopping = null;   // the recording being stopped (its result being asked for)
    /*
     * Your result for the report's summary (caffecter.com): your place among the finishers so far (riders finishing
     * later are behind you), how many finished and started. Only counts and your own place: nothing about other riders
     * goes into the recording. Sauce's results are Zwift's, in finishing order; yours may take a few seconds to appear.
     */
    const raceResult = async (sg, myId) => {
        for (let i = 0; i < RESULT_TRIES; i++) {
            const rows = await evRpc.getEventSubgroupResults(sg).catch(() => null);
            if (Array.isArray(rows)) {
                const done = rows.filter(x => x && !x.dnf);
                const k = done.findIndex(x => x.profileId === myId);
                if (k >= 0 || myId == null || i === RESULT_TRIES - 1) {   // no rider of yours (spectating): the count only
                    return {sg, place: k >= 0 ? k + 1 : null, finishers: done.length,
                            started: rows.filter(x => x && !x.dns).length,
                            timeMs: k >= 0 && done[k].activityData ? done[k].activityData.durationInMilliseconds ?? null : null};
                }
            }
            await new Promise(res => setTimeout(res, RESULT_WAIT_MS));
        }
        return null;
    };
    // ----- OBS: the video clocks (and recording OBS with the race) -----
    const clock = new VideoClock();
    let obs = null, obsConnecting = false;
    let rehearsal = null;   // a rehearsal running: {cardId, timer}
    // we started OBS's recording: kept in localStorage, so a reopened window still stops it with the race
    const OBS_STARTED_KEY = 'director-sportif-obs-started';
    const obsStarted = {
        get: () => { try { return localStorage.getItem(OBS_STARTED_KEY) === '1'; } catch (e) { return false; } },
        set: on => { try { on ? localStorage.setItem(OBS_STARTED_KEY, '1') : localStorage.removeItem(OBS_STARTED_KEY); } catch (e) { /* no storage */ } },
    };
    const obsState = content.querySelector('.obs-state');
    const showObs = () => {
        if (!Common.settingsStore.get('obsEnabled')) {
            obsState.hidden = true;
            return;
        }
        obsState.hidden = false;
        const mins = ms => `${Math.floor((Date.now() - ms) / 60000)}:${String(Math.floor((Date.now() - ms) / 1000) % 60).padStart(2, '0')}`;
        const parts = [clock.starts.record != null ? `recording ${mins(clock.starts.record)}` : null,
                       clock.starts.stream != null ? `streaming ${mins(clock.starts.stream)}` : null].filter(Boolean);
        let plan = null;
        try { plan = obsPlan(); } catch (e) { /* the window still opening: the recording's parts not set up yet */ }
        setText(obsState, (obs && obs.connected ? `OBS: ${parts.join(' · ') || 'connected'}` : `OBS: ${obsConnecting ? 'connecting…' : 'not connected'}`) +
            (plan ? ` · ${plan}` : '') + (rehearsal ? ' · rehearsal' : obsNoteText ? ` · ${obsNoteText}` : ''));
    };
    // what OBS will do with the race: a countdown in the pen (video-clock.mjs obsPlanText)
    const obsPlan = () => obsPlanText({
        withRace: !!Common.settingsStore.get('obsRecordWithRace'), rehearsing: !!rehearsal,
        recording: clock.starts.record != null, ours: obsStarted.get(), stopAt: obsEndAt, sg: mySg,
        ended: auto.hasEnded(mySg), capturing: !!rec, autoEvents: !!Common.settingsStore.get('autoRecordEvents'),
        autoDone: auto.done.has(mySg), start: mySg ? eventStart(mySg) : null, leadMs: AUTO_LEAD_S * 1000,
        connected: !!(obs && obs.connected), now: Date.now()});
    // ----- the race index: YouTube chapters for the OBS recording, saved to Downloads when OBS stops -----
    let lastMe = null;
    const raceIndex = (() => {
        try { return RaceIndex.from(JSON.parse(localStorage.getItem(RACE_INDEX_KEY) || 'null')); } catch (e) { return new RaceIndex(); }
    })();
    const keepIndex = () => {
        try {
            raceIndex.startMs == null ? localStorage.removeItem(RACE_INDEX_KEY) : localStorage.setItem(RACE_INDEX_KEY, JSON.stringify(raceIndex));
        } catch (e) { /* no storage: lost on a reopen only */ }
    };
    raceIndex.onAdd = title => {
        keepIndex();
        if (obs && obs.connected) obs.chapter(title).catch(() => {});   // OBS 30.2+ Hybrid MP4 only; elsewhere ignored
    };
    const saveIndex = () => {
        const text = raceIndex.text(), startMs = raceIndex.startMs, moments = raceIndex.log.items.length;
        raceIndex.log.reset();
        keepIndex();
        if (!text) {   // 2026-10-31: one moment (Race start), nothing saved and nothing said
            if (startMs != null) obsNote(`race index not saved: ${moments} moment${moments === 1 ? '' : 's'} in the video, YouTube needs 2 besides the start`);
            return;
        }
        const name = `ds-video-${stamp(startMs)}-youtube-chapters.txt`;
        download(new Blob([text + '\n'], {type: 'text/plain'}), name);
        obsNote(`race index saved: ${name} (paste it into the YouTube description)`);
    };
    const videoChange = change => {
        if (change && rec) rec.video(Date.now(), change);
        if (change && change.kind === 'record') {
            if (change.event === 'start') {
                if (raceIndex.startMs != null && Math.abs(raceIndex.startMs - change.startMs) >= 2000) saveIndex();   // an old video's
                raceIndex.videoStart(change.startMs, lastMe);
                keepIndex();
            } else {
                saveIndex();
            }
        }
        showObs();
    };
    const obsConnect = async () => {
        if (!Common.settingsStore.get('obsEnabled') || obsConnecting || (obs && obs.connected)) return;
        obsConnecting = true;
        showObs();
        const c = new ObsClient({url: Common.settingsStore.get('obsUrl') || 'ws://127.0.0.1:4455',
                                 password: Common.settingsStore.get('obsPassword') || ''});
        c.on('RecordStateChanged', d => {
            // stopped (by us or by hand): nothing left to stop (not on STARTING, which is outputActive false too)
            if (d && d.outputState === 'OBS_WEBSOCKET_OUTPUT_STOPPED') obsStarted.set(false);
            videoChange(clock.state('record', obsActive(d), Date.now()));
        });
        c.on('StreamStateChanged', d => videoChange(clock.state('stream', obsActive(d), Date.now())));
        c.onClose = () => {
            if (obs === c) obs = null;
            showObs();
        };
        try {
            await c.connect();
            obs = c;
            // already recording / streaming: it started outputDuration ago
            for (const [kind, get] of [['record', () => c.recordStatus()], ['stream', () => c.streamStatus()]]) {
                const st = await get().catch(() => null);
                if (st) videoChange(clock.state(kind, obsActive(st), Date.now(), st.outputDuration));
            }
            if (clock.starts.record == null) obsStarted.set(false);   // not recording: nothing of ours to stop
            if (clock.starts.record == null && raceIndex.startMs != null) saveIndex();   // it stopped while this window was closed
        } catch (e) {
            console.warn('OBS', e.message || e);   // fails soft: OBS missing or closed never breaks a ride
        }
        obsConnecting = false;
        showObs();
    };
    // the OBS settings changed: drop the link (if any) and connect with the new ones
    const obsReconnect = () => {
        const c = obs;
        obs = null;
        if (c) try { c.close(); } catch (e) { /* already closed */ }
        obsConnect();
    };
    // what happened with OBS, for the settings window (its Rehearse button) and this window's OBS line
    let obsNoteText = '';
    const obsNote = text => {
        obsNoteText = text;
        try {
            localStorage.setItem(OBS_STATUS_KEY, JSON.stringify({text: `${new Date().toLocaleTimeString()}: ${text}`, rehearsing: !!rehearsal}));
        } catch (e) { /* storage blocked: shown here only */ }
        showObs();
    };
    // The title card: point our scene at this race (or the rehearsal), switch to it; returns the scene to go back to
    const startTitle = async ({rehearsing = false} = {}) => {
        try {
            const base = await Common.rpc.getWebServerURL();
            if (!base) throw new Error("Sauce's web server is off (Sauce settings)");
            const ev = rehearsing ? null : await Promise.race([evInfo.ready, new Promise(r => setTimeout(() => r(null), 3000))]);
            const cardId = rehearsing ? rehearsal && rehearsal.cardId : raceCards.card && raceCards.card.id;
            const query = titleQuery({cardId, eventName: rehearsing ? 'Rehearsal' : ev && ev.eventName, subgroup: ev && ev.subgroup,
                                      startMs: rehearsing ? Date.now() : ev && ev.startMs, rider: myName,
                                      plan: cardId ? Common.settingsStore.get(cardPlanKey(cardId)) || {} : {},
                                      // "In this race? Get your free report" only when this race will be kept
                                      keep: !rehearsing && promised()});
            await prepareTitle(obs, `${base}${DS_TITLE.path}?${query}`, DS_TITLE);
            return await showTitle(obs, DS_TITLE);
        } catch (e) {
            obsNote(`title card skipped: ${e.message || e}`);
            return null;
        }
    };
    const titleBack = {
        set: v => { try { v ? localStorage.setItem(TITLE_BACK_KEY, JSON.stringify(v)) : localStorage.removeItem(TITLE_BACK_KEY); } catch (e) { /* none */ } },
        get: () => { try { return JSON.parse(localStorage.getItem(TITLE_BACK_KEY) || 'null'); } catch (e) { return null; } },
    };
    // OBS recording with the title card first (if set); we started it, so we stop it
    const obsStartWithTitle = async ({rehearsing = false} = {}) => {
        const titleS = Math.max(0, Number(Common.settingsStore.get('obsTitleS')) || 0);
        const back = titleS > 0 ? await startTitle({rehearsing}) : null;
        if (back) titleBack.set({scene: back, until: Date.now() + titleS * 1000});
        try {
            await obs.startRecord();
            obsStarted.set(true);
        } catch (e) {
            obsNote(`OBS would not start recording: ${e.message || e}`);
        }
        if (back) {
            const o = obs;
            setTimeout(() => {
                titleBack.set(null);
                if (o && o.connected) hideTitle(o, back, DS_TITLE).catch(e => console.warn('title card', e));
            }, titleS * 1000);
        }
    };
    // a window closed while the title was up: back to your scene once its time is over (unless you moved on yourself)
    const titleRescue = async () => {
        const tb = titleBack.get();
        if (!tb || !(obs && obs.connected) || Date.now() < tb.until) return;
        titleBack.set(null);
        await hideTitle(obs, tb.scene, DS_TITLE).catch(e => console.warn('title card', e));
    };
    obsConnect().then(titleRescue);
    setInterval(() => { obsConnect().then(titleRescue); showObs(); }, OBS_RETRY_MS);
    // ...and on your ticks: a hidden window's timers slow to about one a minute, so OBS opened after Sauce took minutes
    // to connect (2026-10-25: it connected only when the settings window was opened)
    let obsTickAt = 0;
    const obsTickConnect = () => {
        if (obs && obs.connected) return;
        if (Date.now() - obsTickAt < OBS_TICK_RETRY_MS) return;
        obsTickAt = Date.now();
        obsConnect().then(titleRescue).catch(() => {});
    };
    // OBS with the race inside a recording already running ("Record all the time", or Record pressed in the warm-up;
    // 2026-10-25: into the pen and OBS never started, as startRec is the only place it did): it starts when an event's
    // own recording would (AUTO_LEAD_S before the start, or the race moving) and stops AUTO_TAIL_S after you finish or
    // leave that event, if we started it. obsSg = the event OBS records for us.
    let obsSg = null, obsEndAt = null;
    // OBS with the race is due: the race moving, or AUTO_LEAD_S before the event's start, or the start not known (the
    // lookup gave up). v0.71.1 (2026-11-22: into the pen 26 min early, Record all the time started a free-ride recording
    // while the start was still being looked up, and startRec started OBS with it at once): a start being looked up waits.
    const obsDue = (moving, now = Date.now()) => {
        const st = eventStart(mySg);
        return !!(moving || st === null || (Number.isFinite(st) && now >= st - AUTO_LEAD_S * 1000));
    };
    const obsRaceCheck = moving => {
        if (!rec || rehearsal || !Common.settingsStore.get('obsRecordWithRace')) return;
        const now = Date.now();
        if (obsSg == null) {
            if (!mySg || auto.hasEnded(mySg) || !(obs && obs.connected) || clock.starts.record != null) return;
            if (!obsDue(moving, now)) return;
            obsSg = mySg;
            obsEndAt = null;
            obsStartWithTitle().catch(e => console.warn('OBS record', e));
            return;
        }
        if (mySg === obsSg && !auto.hasEnded(obsSg)) {
            obsEndAt = null;
            return;
        }
        obsEndAt ??= now + AUTO_TAIL_S * 1000;
        if (now < obsEndAt) return;
        obsSg = obsEndAt = null;
        if (obsStarted.get() && obs && obs.connected) {
            obs.stopRecord().then(() => obsStarted.set(false)).catch(e => console.warn('OBS stop', e));
        }
    };

    // ----- recording (capture format) -----
    const store = idbStore(CAPTURE_STORE);
    // your races to caffecter.com as they record (v0.63.0, ride-sender.mjs): what's waiting from last time goes now
    // a promised race the queue gives up on (unlinked, a piece lost): the reminder says so (PLAN §24)
    const sender = new RideSender({store: idbSendStore(), onStatus: st => {
        if (/couldn't|unlinked|not linked/.test(st.text)) keepNote.show(`Not sent to caffecter.com: ${st.text}. Your recording is in Downloads: upload it on caffecter.com's report page with "Keep this ride" ticked.`);
    }});
    sender.recover().catch(e => console.warn('send queue', e));
    // your garage to caffecter.com (garage-send.mjs, PLAN §44): after each Garage Attendant setting change, once quiet
    let zwiftLevel = null;
    Common.subscribe('athlete/self', ad => { const l = ad && ad.athlete && ad.athlete.level; if (Number.isInteger(l)) zwiftLevel = l; });
    const garage = new GarageSender({getSetting: k => Common.rpc.getSetting(k), level: () => zwiftLevel,
                                     enabled: () => !!Common.settingsStore.get('sendGarage') && !!readLink()});
    garage.start();
    Common.subscribe('setting-change', ({key} = {}) => { if (GARAGE_KEYS.includes(key)) garage.changed(); }, {source: 'app'});   // Sauce's app emitter: without it, never heard
    Common.settingsStore.addEventListener('set', ev => {
        if (ev.data.key !== 'sendGarage') return;
        if (ev.data.value) garage.changed(5);
        else garage.optOut().catch(e => console.warn('garage', e));
    });
    // the recording's own store, with every piece it stores also queued to send (only for a recording that's to go)
    const storeFor = ride => (!ride ? store : {
        putRide: r => store.putRide(r),
        putChunk: async (id, seq, bytes) => {
            await store.putChunk(id, seq, bytes);
            sender.addPiece(ride, seq, bytes).catch(e => console.warn('send queue', e));
        },
        rides: () => store.rides(),
        chunks: id => store.chunks(id),
        remove: id => store.remove(id),
    });
    const auto = new AutoRecord();
    // which events were recorded and which you finished, kept across a window reopen (auto-record.mjs state())
    const AUTO_STATE_KEY = 'director-sportif-auto-record';
    try { auto.restore(JSON.parse(localStorage.getItem(AUTO_STATE_KEY) || 'null')); } catch (e) { /* none kept */ }
    let autoSaved = null;
    const autoSave = () => {
        try {
            const st = JSON.stringify(auto.state());
            if (st !== autoSaved) localStorage.setItem(AUTO_STATE_KEY, autoSaved = st);
        } catch (e) { /* storage blocked: this window only */ }
    };
    const recBtn = content.querySelector('button.rec');
    /*
     * The hidden buttons (v0.82.0, PLAN §41; the user: "these buttons only show when the mouse rolls over the DS
     * window"): rows under the line, open while the mouse is over the window (it grows to fit, then shrinks back).
     * Bridge and Swap (when on in settings), the marks and the intent rows (Experimental tab). Marks and intent go into
     * the recording only.
     */
    const intent = new Intent({plan: Common.settingsStore.get('intentPlan'), planAt: Common.settingsStore.get('intentPlanAt')});
    // the mark buffer (mark-dump.mjs, v0.83.0): the last minute kept while Mark buttons is on; a press saves a dump file
    const markBuf = new MarkBuffer();
    for (const level of ['warn', 'error']) {
        const orig = console[level].bind(console);
        console[level] = (...args) => {
            try { markBuf.note(Date.now(), level, logText(args)); } catch (e) { /* never break the log */ }
            orig(...args);
        };
    }
    // where a dump goes (v0.84.0): kept for a note (mark-store.mjs, the settings window's list), or saved at once
    const markList = new MarkList({store: idbMarkStore()});
    markList.expire().catch(e => console.warn('marks expire', e));
    const marksChanged = () => {
        try { localStorage.setItem(MARKS_CHANGED_KEY, String(Date.now())); } catch (e) { /* the list refreshes on open */ }
        showMarksWaiting();
    };
    const keepMark = d => markList.add(d).then(marksChanged).catch(e => console.error('mark not kept', e));
    const saveDump = d => {
        const s = Common.settingsStore;
        if (s.get('markSaveNow') && s.get('markSend')) {   // sent at once; kept in Your marks if it doesn't go
            markList.add(d).then(id => markList.send(id, {site: s.get('caffecterSite') || 'www', install: installId()}))
                .then(r => { if (!r.ok) console.warn('mark not sent, kept in Your marks:', r.error); })
                .catch(e => console.error('mark not sent', e)).finally(marksChanged);
            return;
        }
        if (!s.get('markSaveNow')) {
            keepMark(d);
            return;
        }
        saves.add({name: `${dumpName(d)}.ndjson.gz`,
                   blob: async () => new Blob([await gzip(dumpText(d))], {type: 'application/gzip'}),
                   done: () => {}});
        saveNow();
    };
    // "N waiting" in the marks row: opens the settings (Record tab: Your marks, v0.93.0)
    const showMarksWaiting = () => {
        const b = document.querySelector('#drawer button.marks-waiting');
        if (!b) return;
        markList.list().then(l => {
            b.hidden = !l.length;
            b.textContent = `${l.length} mark${l.length > 1 ? 's' : ''} to send`;
            b.title = `${l.length} mark${l.length > 1 ? 's' : ''} you pressed, waiting in the settings (Your marks): add a note if you like, then Send or Save file`;
        }).catch(() => { b.hidden = true; });
    };
    window.addEventListener('storage', ev => { if (ev.key === MARKS_CHANGED_KEY) showMarksWaiting(); });
    const drawerEl = document.querySelector('#drawer');
    const flash = b => {
        b.classList.remove('flash');
        void b.offsetWidth;
        b.classList.add('flash');
    };
    const intentNote = change => {
        if (!change) return;
        if (rec) rec.event(Date.now(), change);
        drawer.showIntent();
    };
    const drawer = {
        open: false,
        build() {
            const rows = drawerEl.querySelectorAll('.row');
            const coach = drawerEl.querySelector('.row.coach');
            coach.hidden = !coach.querySelector('button:not([hidden])');
            const marksRow = drawerEl.querySelector('.row.marks');
            marksRow.hidden = !Common.settingsStore.get('markButtons');
            if (!marksRow.hidden && !marksRow.children.length) {
                for (const [id, label, tip] of MARKS) {
                    const b = document.createElement('button');
                    b.className = 'mark';
                    b.dataset.mark = id;
                    b.textContent = label;
                    b.title = `${tip}. Keeps the minute before and ${MARK_AFTER_S} s after for you to add a note later (settings, Experimental tab, Your marks), and marks the recording if there is one`;
                    b.addEventListener('click', () => {
                        const now = Date.now();
                        if (rec) rec.mark(now, id);
                        const d = markBuf.press(now, id, {version: DS_VERSION, settings: safeSettings(Common.settingsStore.get()),
                                                         intent: Common.settingsStore.get('intentButtons') ? intent.record(now, 'mark').intent : null});
                        if (!d) console.warn('mark: too many marks still collecting; this one kept only in the recording');
                        // kept at once (the minute before), so a window closed in the next 15 s loses only the after
                        else if (!Common.settingsStore.get('markSaveNow') || Common.settingsStore.get('markSend')) {
                            keepMark({...d, log: markBuf.log.filter(x => x.t >= now - MARK_BEFORE_S * 1000)});
                        }
                        flash(b);
                    });
                    marksRow.append(b);
                }
                const w = document.createElement('button');
                w.className = 'marks-waiting';
                w.hidden = true;
                // the settings window, opened on the Experimental tab (Sauce's tabs follow the URL hash: data-url-hash)
                // and scrolled to Your marks (?marks); the gear link itself is put back as it was
                w.addEventListener('click', () => {
                    const a = document.querySelector('a.open-settings');
                    if (!a) return;
                    const href = a.getAttribute('href');
                    a.setAttribute('href', `${href.split('#')[0]}&marks#record-tab`);
                    try { a.click(); } finally { a.setAttribute('href', href); }
                });
                marksRow.append(w);
                showMarksWaiting();
            }
            const intentRows = drawerEl.querySelectorAll('.row.intent');
            const on = !!Common.settingsStore.get('intentButtons');
            for (const r of intentRows) r.hidden = !on;
            const [planRow, actionRow] = intentRows;
            if (on && !planRow.children.length) {
                const mode = document.createElement('button');
                mode.className = 'mode';
                mode.addEventListener('click', () => intentNote(intent.pressMode(Date.now())));
                planRow.append(mode);
                for (const [id, label, tip] of INTENT_PLANS) {
                    const b = document.createElement('button');
                    b.className = 'plan';
                    b.dataset.plan = id;
                    b.textContent = label;
                    b.title = `My plan: ${tip}. Kept until you pick another; press again for none (recorded only). At an event's start, pressing the lit plan confirms it`;
                    b.addEventListener('click', () => {
                        intentNote(intent.pressPlan(id, Date.now()));
                        Common.settingsStore.set('intentPlan', intent.plan);
                        Common.settingsStore.set('intentPlanAt', intent.planAt);
                    });
                    planRow.append(b);
                }
                for (const [id, label, tip, s] of ACTIONS) {
                    const b = document.createElement('button');
                    b.className = 'action';
                    b.dataset.action = id;
                    b.textContent = label;
                    b.title = `${tip}. Lit for ${s} s or until pressed again (recorded only)`;
                    b.addEventListener('click', () => intentNote(intent.pressAction(id, Date.now())));
                    actionRow.append(b);
                }
            }
            drawer.showIntent();
            drawerEl.hidden = !drawer.open || [...rows].every(r => r.hidden);
            requestAnimationFrame(fitWindow);
        },
        showIntent() {
            const mode = drawerEl.querySelector('button.mode');
            if (mode) {
                const name = (MODES.find(([id]) => id === intent.mode) || [null, '…'])[1];
                mode.textContent = intent.modeSet ? `${name} (set)` : name;
                mode.classList.toggle('on', !!intent.modeSet);
                mode.title = `The kind of ride: ${intent.modeSet ? 'set by you, until the event changes' : 'found from the event'}. Press for the next one (recorded only)`;
            }
            for (const b of drawerEl.querySelectorAll('button.plan')) b.classList.toggle('on', b.dataset.plan === intent.plan);
            for (const b of drawerEl.querySelectorAll('button.action')) b.classList.toggle('on', !!intent.action && b.dataset.action === intent.action.id);
        },
        recording() { /* marks work recording or not (v0.83.0: the mark buffer) */ },
    };
    document.documentElement.addEventListener('mouseenter', () => { drawer.open = true; drawer.build(); });
    document.documentElement.addEventListener('mouseleave', () => { drawer.open = false; drawer.build(); });
    // Bridge (bridge.mjs): you tell the director you want to go across; it turns itself off once you're on (or cancelled)
    const bridgeBtn = document.querySelector('#drawer button.bridge');
    const showBridge = () => {
        const on = !!Common.settingsStore.get('bridgeButton');
        if (!on) engine.bridgeArmed = false;
        bridgeBtn.hidden = !on;
        bridgeBtn.classList.toggle('on', !!engine.bridgeArmed);
        drawer.build();
    };
    bridgeBtn.addEventListener('click', () => {
        engine.bridgeArmed = !engine.bridgeArmed;
        showBridge();
    });
    showBridge();
    // Swap (swap.mjs, v0.70.0): the coached bike swap. Your own key does the swap; the DS calls the steps, then at "go"
    // trades its bike setting for the swap bike so the meters' drag is right (and the next swap goes back)
    // a call reaches you leadS after it starts: the chime's wait, the voice starting, your Audio delay (swap.mjs predicts by it)
    const swapLeadS = () => {
        const how = delivery.swap || {};
        return how.voice ? (how.chime ? CHIME_WAIT_S : 0) + SPEECH_START_S + audioDelayS() : audioDelayS();
    };
    // a join reminder's number reaches you this long after the call (join-watch.mjs): the same, plus the words before it
    const joinLeadS = word => {
        const how = delivery.join || {};
        return how.voice ? (how.chime ? CHIME_WAIT_S : 0) + SPEECH_START_S + wordsBeforeNumber(translate(word, {spoken: true}).text) * SPEECH_WORD_S + audioDelayS() :
            how.chime ? audioDelayS() : 0;
    };
    const swapCoach = new SwapCoach({goS: () => goSOf(Common.settingsStore.get('swapGoS')), leadS: swapLeadS});
    const deckSwap = new DeckSwap();   // your Stream Deck's "a swap happened" (deck-swap.mjs)
    let deckTradedN = null;            // the coached swap whose bike the Stream Deck already traded
    const swapBtn = document.querySelector('#drawer button.swap');
    const showSwap = () => {
        const on = !!Common.settingsStore.get('swapButton');
        swapBtn.hidden = !on;
        swapBtn.classList.toggle('on', on && swapCoach.active);
        drawer.build();
    };
    // OBS records the swap when it's there (the user, 2026-11-20: "The button should start OBS if it is available"):
    // started by the press if it isn't recording already (no title card: a practice clip), stopped SWAP_OBS_TAIL_S
    // after the swap is complete (go go go) or called off, if we started it and no race recording has taken OBS over since (obsSg)
    const SWAP_OBS_TAIL_S = 10;   // the user: "the completed swap + 10 seconds should stop it"
    let swapObs = false, swapObsStopAt = null;
    const swapObsCheck = () => {
        if (!swapObs || swapObsStopAt == null || Date.now() < swapObsStopAt) return;
        swapObs = false;
        swapObsStopAt = null;
        if (obsSg == null && obsStarted.get() && obs && obs.connected) {
            obs.stopRecord().then(() => obsStarted.set(false)).catch(e => console.warn('OBS stop', e));
        }
    };
    swapBtn.addEventListener('click', () => {
        const starting = !swapCoach.active;
        swapCoach.press();
        swapBtn.classList.toggle('on', starting);
        if (!starting) return;
        swapObsStopAt = null;
        if (Common.settingsStore.get('obsEnabled') && obs && obs.connected && clock.starts.record == null && !rehearsal) {
            swapObs = true;
            obs.startRecord().then(() => obsStarted.set(true))
                .catch(e => { swapObs = false; obsNote(`OBS would not start recording: ${e.message || e}`); });
        }
    });
    const tradeBike = () => {
        const st = Common.settingsStore;
        const to = st.get('swapBike'), toWheels = st.get('swapWheels');
        if (!to || !BIKES.some(b => b.id === to)) return null;
        const from = st.get('bike') || DEFAULT_BIKE, fromWheels = st.get('wheels') || DEFAULT_WHEELS;
        st.set('bike', to);
        st.set('swapBike', from);
        settings.bike = to;
        settings.swapBike = from;
        if (toWheels && WHEELS.some(w => w.id === toWheels)) {
            st.set('wheels', toWheels);
            st.set('swapWheels', fromWheels);
            settings.wheels = toWheels;
            settings.swapWheels = fromWheels;
        }
        return {from, to};
    };
    // v0.98.0: after a swap the DS tells road from TT by your riding (bike-kind.mjs): the bike you left, the one you went
    // to (when Swap to is set) and, when neither is the other kind, that kind's bike (the one you last rode of it, else
    // the default); the pick sets the bike setting, the bike it replaces becomes Swap to (so the next swap goes back)
    const kindCda = (me, bike) => riderModel({athlete: me.athlete, bike, wheels: settings.wheels, socks: aeroSocks()}).cda;
    const startKindWatch = (me, from, to) => {
        if (Number(settings.myCda) > 0) return false;   // your own CdA: the bike doesn't change the numbers
        const ids = [from, ...(to ? [to] : [])];
        if (!ids.some(b => kindOf(b) !== kindOf(from))) ids.push(kindOf(from) === 'tt' ? DEFAULT_BIKE : 'tt');
        const candidates = Object.fromEntries([...new Set(ids)].map(b => [b, kindCda(me, b)]));
        return engine.bikeKind.swapped({wt: me.state.worldTime, candidates});
    };
    let kindSeen = null;
    const kindCheck = () => {
        const k = engine.bikeKind.result;
        if (!k || k === kindSeen) return;
        kindSeen = k;
        const st = Common.settingsStore, now = st.get('bike') || DEFAULT_BIKE;
        const changed = k.pick !== now;
        if (changed) {
            st.set('bike', k.pick); settings.bike = k.pick;
            st.set('swapBike', now); settings.swapBike = now;
        }
        if (rec) rec.event(Date.now(), {bikeKind: k.pick, s: k.s, final: k.final, ...(changed ? {from: now} : {}),
                                        means: Object.fromEntries(Object.entries(k.means).map(([b, w]) => [b, +w.toFixed(1)]))});
    };
    showSwap();
    // recording shows on the button ("● 12:03", red; panel.mjs recButton); what auto-record does is its tooltip
    const showRec = () => {
        const b = recButton({recording: !!rec, startedAt: rec && rec.startedAt, saving, now: Date.now()});
        setText(recBtn, b.text);
        recBtn.classList.toggle('on', b.on);
        drawer.recording(!!rec);
        const how = Common.settingsStore.get('recordAlways') ? `records all the time (${auto.why(!!rec, Date.now())})` :
            Common.settingsStore.get('autoRecordEvents') ? `records every event (${auto.why(!!rec, Date.now())})` : 'records when you press it';
        const held = saves.size ? ` · ${saves.size} file${saves.size > 1 ? 's' : ''} saved after the event` : '';
        const title = `${rec ? 'Recording: press to stop and save it' : "Record this ride (capture format: others' positions and draft, everything about you)"} · ${how}${held}`;
        if (recBtn.title !== title) recBtn.title = title;
    };
    let cpWarned = false;
    const cpFailed = e => {
        console.error('capture checkpoint', e);
        if (cpWarned) return;
        cpWarned = true;
        keepNote.show('This recording is NOT crash-safe (storing it failed): press Record to stop and save it before you close Sauce.');
    };
    const startRec = async ({rehearsing = false, meta = {}} = {}) => {
        if (rec) return;
        cpWarned = false;
        const pen = penTest.active();   // a pen test's recording: named and marked as one, never sent
        const into = rec = new CaptureRecorder({meta: {app: 'director-sportif', version: DS_VERSION, routeId, routeName, rehearsal: rehearsing || undefined,
                                          penTest: pen || undefined,
                                          // what the numbers guessed (setup-check.mjs): a report reads calls made on them knowing it
                                          guesses: guessesOf(Common.settingsStore.get(), {zwiftFtpW: zwiftFtpKnown(), bikeIds: BIKE_IDS}), ...meta}});
        if (Common.settingsStore.get('intentButtons')) rec.event(Date.now(), intent.record(Date.now(), 'start'));   // what you meant when it started
        recSg = null;
        recWatched = false;
        recRaced = false;
        recEventMs = 0;
        recEventAt = null;
        recSendMarked = false;
        recPromised = false;
        cdaUsedSource = null;   // each recording notes the CdA it starts on
        recName = `ds-${rehearsing ? 'rehearsal' : pen ? 'pentest' : 'capture'}-${stamp(rec.startedAt)}`;
        // kept on caffecter.com: the setting on and this copy linked; sent once it's been in an event (markSend below)
        const ride = !rehearsing && !pen && Common.settingsStore.get('sendRaces') ? await sender.newRide().catch(() => null) : null;
        if (rec !== into) return;   // stopped while the send queue answered: stopRec saved it from memory
        sendRide = ride;
        cp = new Checkpoint(storeFor(sendRide), {name: recName, rec, release: true});
        // v0.79.1 (2026-12-05: a 90-minute capture, Sauce exited mid-record, nothing to recover): a store that fails is
        // said on screen, not only in the console; the recording goes on in memory, so Stop still saves it
        await cp.begin().catch(e => cpFailed(e));
        // the video clocks as they stand (OBS already recording / streaming)
        for (const kind of ['record', 'stream']) {
            if (clock.starts[kind] != null) rec.video(Date.now(), {kind, event: 'start', startMs: clock.starts[kind]});
        }
        // record OBS with the race (only stopped later if we started it): only when you're in an event (the user,
        // 2026-10-19: a Record pressed in the warm-up free ride started OBS too), and not one you've finished (2026-10-24:
        // a recording 2 min after the finish, still in the event, started OBS again)
        // v0.71.1: and only once it's due (obsDue); before that obsRaceCheck starts it on time
        const raceOn = mySg && !auto.hasEnded(mySg) && obsDue(movingNow);
        if ((rehearsing || (Common.settingsStore.get('obsRecordWithRace') && raceOn)) && obs && obs.connected && clock.starts.record == null) {
            if (!rehearsing) obsSg = mySg;
            obsStartWithTitle({rehearsing}).catch(e => console.warn('OBS record', e));
        }
        flushTimer = setInterval(() => cp && cp.flush().catch(e => cpFailed(e)), CHECKPOINT_S * 1000);
        showRec();
    };
    const stopRec = async () => {
        if (!rec) return;
        // your result, while the recording is still open (a race left early or stopped by hand: no place); a second
        // Stop while it's asked stops at once
        const sg = recSg, into = rec;
        recSg = null;
        stopping = into;
        if (sg && recRaced && ((lastMe && lastMe.athleteId != null) || recWatched)) {
            const res = await raceResult(sg, recWatched ? null : lastMe.athleteId).catch(e => console.warn('race result', e));
            if (res && rec === into) into.event(Date.now(), res);
        }
        if (rec !== into) return;
        { const note = lastCda && cdaRecordOf(lastCda.read, {bike: lastCda.bike, wheels: lastCda.wheels, why: 'stop'}); if (note) into.event(Date.now(), note); }
        handCda(true);   // the ride's read to the Garage Attendant (rec still open: noted in it too)
        obsSg = obsEndAt = null;
        if (obsStarted.get() && obs && obs.connected) {
            obs.stopRecord().then(() => obsStarted.set(false)).catch(e => console.warn('OBS stop', e));
        }
        const c = cp, ride = sendRide, wasPromised = recPromised, name = recName, endedAt = Date.now();
        clearInterval(flushTimer);
        rec = null;
        cp = null;
        sendRide = null;
        recPromised = false;
        saving = true;
        showRec();
        try {
            if (!c) {
                // v0.103.1: stopped before its store existed (startRec waits for the send queue first): every line is
                // still in memory, so it's saved from there (before, the catch below lost the whole recording)
                const text = [into._metaLine(), ...into._lines].join('\n') + '\n';
                saves.add({name: `${name}.ndjson.gz`, blob: async () => new Blob([await gzip(text)], {type: 'application/gzip'}),
                           done: async () => {}});
            } else {
                await c.flush();
                // a little run with no event: no save window, kept 7 days (Recent recordings, Record tab)
                if (quietSave({startedAt: into.startedAt, endedAt, event: !!sg})) await c.keepAsSaved();
                else saves.add({name: `${c.name}.ndjson.gz`, blob: () => c.blob(), done: () => c.keepAsSaved()});   // kept 7 days (checkpoint.mjs)
            }
        } catch (e) {
            console.error('capture save failed: kept for next time', e);   // left in the store: saved on the next open
        }
        // to caffecter.com: the pieces stored are the whole ride (never in an event: dropped from the queue)
        if (ride && c) sender.finish(ride, c.seq).catch(e => console.warn('send queue', e));
        // promised (the title card said so) but not on its way (linked or switched on after Record): say what to do
        else if (wasPromised) keepNote.show(`You promised this race to caffecter.com, but it isn't being sent (Keep my races or the link came after you pressed Record). Upload ${c.name}.ndjson.gz on caffecter.com's report page with "Keep this ride" ticked.`);
        saving = false;
        saveNow();
        showRec();
    };
    recBtn.addEventListener('click', () => (rehearsal ? rehearse() : rec ? stopRec() : startRec()).catch(e => console.error('record', e)));
    // ----- rehearsal: the title card, OBS start / stop and a short recording, with no race (settings ▸ OBS ▸ Rehearse) -----
    const endRehearsal = async text => {
        if (!rehearsal) return;
        clearTimeout(rehearsal.timer);
        for (const t of rehearsal.moments || []) clearTimeout(t);
        rehearsal = null;
        await stopRec();
        obsNote(text);
    };
    async function rehearse({cardId = null} = {}) {
        if (rehearsal) return endRehearsal('rehearsal cancelled: OBS stopped, the recording saved');
        if (mySg) return obsNote('you are in an event: no rehearsal now');
        if (rec) return obsNote('already recording: stop it first, then rehearse');
        if (!Common.settingsStore.get('obsEnabled')) return obsNote('turn on "Connect to OBS" first');
        if (!(obs && obs.connected)) await obsConnect();
        if (!(obs && obs.connected)) return obsNote('OBS is not connected: OBS open? WebSocket server on? password right?');
        const st = await obs.recordStatus().catch(() => null);
        if (st && st.outputActive) return obsNote('OBS is already recording: stop it first, then rehearse');
        const titleS = Math.max(0, Number(Common.settingsStore.get('obsTitleS')) || 0);
        rehearsal = {cardId};
        obsNote(`rehearsing: ${titleS ? `${titleS} s of title card, then ` : ''}${REHEARSAL_S} s of recording`);
        await startRec({rehearsing: true});
        // the race index gets the fake race's moments (generic ones), so the saved chapters can be checked too
        const plan = rehearsalPlan({nowMs: Date.now() + titleS * 1000, leadS: 0});
        rehearsal.moments = plan.moments.map(m => setTimeout(() => raceIndex.add(Date.now(), `${m.title} (rehearsal)`, m.priority),
                                                           Math.max(0, m.ms - Date.now())));
        rehearsal.timer = setTimeout(() => endRehearsal('rehearsal done: OBS stopped, the recording saved to Downloads')
            .catch(e => console.error('rehearsal', e)), (titleS + REHEARSAL_S) * 1000);
    }
    window.addEventListener('storage', ev => {
        if (ev.key !== REHEARSE_KEY || !ev.newValue) return;
        let req = {};
        try { req = JSON.parse(ev.newValue) || {}; } catch (e) { /* a bad request: rehearse without a card */ }
        rehearse(req).catch(e => obsNote(`rehearsal failed: ${e.message || e}`));
    });
    // ----- pen test (pen-test.mjs; Reminders tab): your state made to look like an event's pen, start in 2 minutes -----
    let penTestShown = null;
    function penTestStatus(text = penTest.statusText()) {
        if (text === penTestShown) return;
        penTestShown = text;
        try { localStorage.setItem(PEN_TEST_STATUS_KEY, JSON.stringify({text, active: penTest.active()})); } catch (e) { /* not shown there */ }
    }
    window.addEventListener('storage', ev => {
        if (ev.key !== PEN_TEST_KEY || !ev.newValue) return;
        if (penTest.active()) {
            penTest.cancel();
        } else if (mySg && !isPenTestSg(mySg)) {
            return penTestStatus('no pen test: you are in a real event');
        } else if (rehearsal) {
            return penTestStatus('no pen test: an OBS rehearsal is running');
        } else {
            penTest.begin();
        }
        penTestStatus();
    });
    penTestStatus('');
    // a recording left by a crash or a closed window: saved now (no keyboard mid-ride: no question asked)
    purgeSaved(store).catch(e => console.warn('capture purge', e)).then(() => leftovers(store)).then(async list => {
        for (const r of list) {
            // v0.103.1: a little run (under QUIET_SAVE_S) opens no save window: kept 7 days, Recent recordings has it
            if (quietSave({startedAt: r.startedAt, endedAt: r.updatedAt})) {
                await markSaved(store, r.id).catch(e => console.warn('capture keep', e));
                continue;
            }
            saves.add({name: `${r.name}-recovered.ndjson.gz`, blob: () => recoveredBlob(store, r.id), done: () => markSaved(store, r.id)});
        }
        saveNow();
    }).catch(e => console.warn('capture leftovers', e));
    // Start / stop by itself: on this timer AND on every tick of yours (a hidden window's timers slow to about one a
    // minute; the data keeps coming, subscribed persistent below). Busy while a start or stop is under way.
    let autoBusy = false, autoAt = 0;
    const autoCheck = () => {
        if (autoBusy || Date.now() - autoAt < 1000) return;
        autoAt = Date.now();
        auto.events = !!Common.settingsStore.get('autoRecordEvents');
        auto.always = !!Common.settingsStore.get('recordAlways');
        if (auto.events || auto.always || auto.owned != null) {   // owned: turned off mid-recording -> its stop
            const what = auto.check(Date.now(), !!rec);
            if (what === 'start') {
                autoBusy = true;
                startRec().then(() => { auto.started(); autoSave(); }).catch(e => console.error('auto record', e)).finally(() => { autoBusy = false; });
            } else if (what === 'stop') {
                autoBusy = true;
                stopRec().then(() => auto.stopped()).catch(e => console.error('auto record', e)).finally(() => { autoBusy = false; });
            }
        }
        autoSave();
        showRec();
    };
    setInterval(autoCheck, 5000);
    showRec();
    setInterval(() => {
        saveNow();   // the event over, Zwift gone, or a reopened window that heard nothing
        if (Date.now() - lastTick > STALE_MS) {
            setText(el.word, channel ? 'waiting for Zwift data' : 'running, but this Sauce can\'t pass data to the Grid');
            el.word.className = 'call-word quiet';
        }
    }, 1000);
    // Sauce's distance to the finish missing (a route it has no length for): from Zwift's own progress (progress-left.mjs);
    // the recording keeps the list as Sauce gave it
    const progressLeft = new ProgressLeft();
    // v0.89.0 (the user, 2026-12-07: "We are going to peel this onion one layer at a time"; docs/FINDINGS.md): Sauce's
    // 'states' event carries every new state, up to 5 a second (sauce4zwift stats.mjs _emitStatesMinRefresh 200 ms); the
    // recording otherwise keeps one a second (nearby). With Record your own state at every update on, yours (never another
    // rider's) goes into the recording as fast lines, once per new worldTime: how often Zwift really updates you, and the
    // energy balance inside a second. Subscribed only once the setting is on.
    let selfId = null, fastOn = false;
    const fastWatch = () => {
        if (fastOn || !Common.settingsStore.get('recordFast')) return;
        fastOn = true;
        Common.subscribe('states', states => {
            if (!rec || selfId == null || !Array.isArray(states) || !Common.settingsStore.get('recordFast')) return;
            const s = states.find(x => x && x.athleteId === selfId);
            if (s) rec.fast(Date.now(), s);
        });
    };
    fastWatch();
    Common.subscribe('nearby', list => {
        const i = Array.isArray(list) ? list.findIndex(o => o && o.self) : -1;
        if (i >= 0 && list[i].athleteId != null) selfId = list[i].athleteId;
        const mine = i >= 0 ? progressLeft.fill(penTest.apply(list[i])) : null;   // a pen test: your state in its pen
        penTestStatus();
        const r = engine.update(mine && mine !== list[i] ? list.map((o, k) => (k === i ? mine : o)) : list);
        // each bend call with the road the DS followed to it (v0.79.0, research: turns called the wrong way at junctions)
        if (engine.bendNote) {
            if (rec) rec.event(Date.now(), {bendCall: engine.bendNote});
            engine.bendNote = null;
        }
        // the TT bike setting while you draft: not a TT (meter-engine TT_DRAFT_*), noted once in the recording
        if (engine.ttDraftNote) { if (rec) rec.event(Date.now(), {ttSettingDrafting: engine.ttDraftNote}); engine.ttDraftNote = null; }
        // a pen-read bike of no type, told at the start: drafts = road (aero / gravel kept), no draft = TT
        if (engine.bikeFound) {
            const f = engine.bikeFound; engine.bikeFound = null;
            const to = f.bike === 'tt' ? 'tt' : (settings.bike === 'tt' ? 'road' : settings.bike);
            if (rec) rec.event(Date.now(), {bikeFound: {...f, to}});
            if (to !== settings.bike) { Common.settingsStore.set('bike', to); settings.bike = to; }
        }
        // your CdA read (cda-read.mjs, PLAN §44): the bikes just left, and every CDA_REC_S while recording
        for (const note of engine.cdaNotes.splice(0)) if (rec) rec.event(Date.now(), note);
        if (i >= 0 && list[i].ga && typeof list[i].ga === 'object') gaLive = list[i].ga;
        // the Attendant rides another bike than the one this read began on (a swap in Zwift's garage the DS didn't see)
        { const c = gaCombo(); if (c && cdaHand.combo && c.bike !== cdaHand.combo.bike) cdaSwapped(); }   // the bike: a wheel first seen isn't a swap
        if (r && r.ds && r.ds.cdaRead) {
            lastCda = {read: r.ds.cdaRead, bike: settings.bike, wheels: settings.wheels};
            handCda();
        }
        // which CdA the numbers ran on (kept / yours / the bike type's), each change and at each recording's start
        if (r && r.ds && rec && r.ds.cdaSource !== cdaUsedSource && Number.isFinite(r.ds.cda)) {
            cdaUsedSource = r.ds.cdaSource;
            rec.event(Date.now(), {cdaUsed: {source: r.ds.cdaSource, cda: Math.round(r.ds.cda * 1e4) / 1e4, state: r.ds.cdaState}});
            if (rec && Date.now() - cdaRecAt >= CDA_REC_S * 1000) {
                cdaRecAt = Date.now();
                rec.event(cdaRecAt, cdaRecordOf(lastCda.read, {bike: lastCda.bike, wheels: lastCda.wheels}));
            }
        }
        if (!r) {
            return;
        }
        lastTick = Date.now();
        if (bridgeBtn.classList.contains('on') !== !!engine.bridgeArmed) showBridge();   // made it: the engine turned it off
        if (Common.settingsStore.get('intentButtons')) {
            intentNote(intent.event(r.me && r.me.state && r.me.state.eventSubgroupId || null, modeFor(r.me), lastTick));
            // the plan check (v0.87.0; the user: "Ask at the start of each event"): said once per event, like the swap's
            // steps (at once, the call type's own chime / voice)
            const ask = intent.ask(lastTick);
            if (ask) {
                intentNote(ask.record);
                const how = delivery.intent;
                if (how && (how.chime || how.voice)) {
                    const tones = how.chime ? (CALL_TYPES.find(t => t.id === 'intent') || {}).tones : null;
                    const v = spoken(translate(ask.word, {spoken: true}).text, {translated: translate(ask.word).translated});
                    if (how.voice) speaker.utter(v.text, {chime: !!tones, tones: tones || undefined, lang: v.lang});
                    else speaker.ding(tones);
                    speechGuard.lastAt = Date.now();
                }
            }
            intentNote(intent.update(lastTick));
        }
        // the pen reminders' bike question covers the bike check (v0.92.0): one question, not two
        if (!Common.settingsStore.get('reminderBike')) bikeCheck.update(r.me);
        penUpdate(r.me);
        reminderCheck.update(r.me);
        hrCheck.update(r.me, r.ds && r.ds.teamHr);
        const sgNow = r.me && r.me.state && r.me.state.eventSubgroupId;
        gapNote.update(r.me, r.ds && r.ds.gapSource, sgNow && evInfo.sg === sgNow && evInfo.value ? evInfo.value.sauceOff : null);
        // join the race you signed up for: reminders before its start while you're not in it (join-watch.mjs)
        // timed by Zwift's clock, not the PC's (v0.67.2: the PC ran 1 s behind; join-watch.mjs ServerClock)
        if (r.me && r.me.self && r.me.state) serverClock.observe(r.me.state.worldTime);
        // on Zwift's countdown, early by the time its number takes to reach you (v0.71.1; join-watch.mjs ZWIFT_AHEAD_S)
        if (r.ds && r.me && r.me.self) r.ds.join = joinWatch.update({now: serverClock.now(), next: nextJoin, mySg: r.me.state.eventSubgroupId || null, leadS: joinLeadS});
        // in your pen: "start in 10 seconds" (v0.92.0, the user: "Sometimes you get distracted"), the join call's sound
        if (r.ds && r.me && r.me.self) {
            const sgP = r.me.state.eventSubgroupId || null, st = sgP ? eventStart(sgP) : null;
            const ps = penStart.update({now: serverClock.now(), sg: sgP, inPen: inPen(r.me), startMs: Number.isFinite(st) ? st : null, leadS: joinLeadS,
                                       calls: penCalls({startS: Common.settingsStore.get('penStartS'), ramp: Common.settingsStore.get('penRamp') !== false})});
            if (ps && !r.ds.join) r.ds.join = ps;
        }
        // the bike swap you started (Swap button): each step said the moment it comes (its own sound, not the
        // announcer's 6 s gap: "go go go" 3 s after "swap now"), logged into the recording to measure the practice
        if (r.ds && r.me && r.me.self) {
            // your Stream Deck says a swap happened (deck-swap.mjs): the bike traded now, the no-draft watch starts over;
            // inside a coached swap its "go" then trades nothing more
            const deck = deckSwap.update(r.me);
            if (deck) {
                Promise.resolve().then(() => Common.rpc.updateAthleteData('self', {[DECK_SWAP_KEY]: 0}))
                    .catch(e => console.warn('deck swap clear', e));
                // v0.103.1: moving in an event Zwift won't swap (its garage greys the frame out), so an unconfirmed signal
                // then trades nothing; only recorded (2026-12-20 race, 33 km/h: the DS traded a bike Zwift never changed)
                const trusted = deckTrades({confirmed: deck.confirmed, inEvent: !!r.me.state.eventSubgroupId, speedKmh: r.me.state.speed});
                if (!deck.stale && !trusted) {
                    if (!deckSwapSeen) { deckSwapSeen = true; checkSetup(); }
                    if (rec) rec.event(Date.now(), {swap: 'deck', slot: deck.slot, refused: 'moving-in-event',
                                                    speedKmh: r.me.state.speed, power: r.me.state.power});
                }
                if (!deck.stale && trusted) {
                    const from = Common.settingsStore.get('bike') || DEFAULT_BIKE;
                    const traded = tradeBike();
                    engine.draftlessWatch.reset();
                    cdaSwapped();   // a swap in Zwift: the CdA read starts over, whatever the settings say
                    const kindWatch = startKindWatch(r.me, from, traded ? traded.to : null);
                    if (!deckSwapSeen) { deckSwapSeen = true; checkSetup(); }
                    if (swapCoach.active) deckTradedN = swapCoach.n;
                    if (rec) rec.event(Date.now(), {swap: 'deck', slot: deck.slot, n: swapCoach.active ? swapCoach.n : null,
                                                    ...(deck.confirmed ? {confirmed: true} : {}),
                                                    speedKmh: r.me.state.speed, power: r.me.state.power,
                                                    ...(traded ? {bike: traded.from, to: traded.to} : {noSwapBike: true}), kindWatch});
                }
            }
            const sw = r.ds.swap = swapCoach.update({wt: r.me.state.worldTime, speedKmh: r.me.state.speed});
            if (sw.step) {
                const fromBike = Common.settingsStore.get('bike') || DEFAULT_BIKE;
                const traded = sw.trade && sw.n !== deckTradedN ? tradeBike() : null;
                if (sw.trade && sw.n !== deckTradedN) { startKindWatch(r.me, fromBike, traded ? traded.to : null); cdaSwapped(); }
                if (rec) rec.event(Date.now(), {swap: sw.step, n: sw.n, speedKmh: r.me.state.speed, power: r.me.state.power,
                                                ...(sw.early ? {early: true} : {}), ...(sw.predicted ? {predicted: true, toStopS: +sw.toStopS.toFixed(2)} : {}), ...(traded ? {bike: traded.from, to: traded.to} : {})});
                const how = delivery.swap;
                if (sw.word && ['press', 'stopped', 'go'].includes(sw.step) && how && (how.chime || how.voice)) {
                    const tones = how.chime ? (CALL_TYPES.find(t => t.id === 'swap') || {}).tones : null;
                    const v = spoken(translate(sw.word, {spoken: true}).text, {translated: translate(sw.word).translated});
                    if (how.voice) speaker.utter(v.text, {chime: !!tones, tones: tones || undefined, lang: v.lang});
                    else speaker.ding(tones);
                    speechGuard.lastAt = Date.now();
                }
                if (['go', 'cancel', 'gaveUp'].includes(sw.step) && swapObs) swapObsStopAt = Date.now() + SWAP_OBS_TAIL_S * 1000;
                if (sw.step === 'press') swapObsStopAt = null;
                showSwap();
            }
            swapObsCheck();
            kindCheck();
        }
        const data = buildData(r);
        // v0.60.0: the call shown is one you can hear (a chime or the voice on for its type), like the voice's own pick
        const heard = id => !!(delivery[id] && (delivery[id].chime || delivery[id].voice));
        data.call = engineCall(data, r.ds, data.self ? heard : null);
        // the recording: the list as Sauce gave it (capture.mjs keeps only what docs/CAPTURE.md says) + the call
        if (rec) rec.tick(lastTick, list, data.self ? data.call : null);
        if (Common.settingsStore.get('markButtons')) {
            for (const d of markBuf.tick(lastTick, list, data.self ? data.call : null)) saveDump(d);
        }
        if (r.me.self) {
            lastMe = r.me;
            const zf = r.me.athlete && r.me.athlete.ftp > 0 ? r.me.athlete.ftp : null;
            if (zf !== zwiftFtpW) { zwiftFtpW = zf; checkSetup(); }
            raceIndex.tick(lastTick, r.me, {card: raceCards.card, jumped: engine.sprintCoach.jumped});
            mySg = r.me.state.eventSubgroupId || null;
            myName = (r.me.athlete && r.me.athlete.sanitizedFullname) || myName;
            noteEvent(mySg);
            // v0.96.1: the event moving = its distance moved since its first state (event-moving.mjs: a free ride's frozen
            // distance under the new event's id started OBS 18 min early, 2026-12-13)
            const moving = evMoving.moving(r.me.state);
            movingNow = moving;
            // your event's name into the recording, once per event (the report's title and summary)
            if (rec && mySg && recSg === mySg && moving) recRaced = true;
            // riding in the event (not the pen, not after your finish): counted toward sending this recording
            const inEventNow = rec && mySg && recSg === mySg && moving && !auto.hasEnded(mySg);
            if (inEventNow && recEventAt != null && lastTick > recEventAt) recEventMs += Math.min(3000, lastTick - recEventAt);
            recEventAt = inEventNow ? lastTick : null;
            if (sendRide && !recSendMarked && recEventMs >= SEND_EVENT_S * 1000) {
                recSendMarked = true;
                sender.markSend(sendRide).catch(e => console.warn('send queue', e));   // ridden in an event: it goes
            }
            if (rec && rec !== stopping && mySg && recSg !== mySg) {
                const sg = recSg = mySg, into = rec;
                // the promise in the recording (PLAN §24): kept on caffecter.com; the report page ticks "Keep this ride" for it
                const keep = promised();
                if (keep) recPromised = true;
                evInfo.ready.then(v => {
                    if (rec === into) into.event(Date.now(), {sg, name: (v && v.eventName) || null, subgroup: (v && v.subgroup) || null,
                                                              type: (v && v.eventType) || null, ...(keep ? {keep: true} : {}),
                                                              ...(v && v.durationS ? {durationS: v.durationS} : {}),
                                                              ...(v && v.distanceM ? {distanceM: v.distanceM} : {}),
                                                              ...(v && v.laps ? {laps: v.laps} : {}),
                                                              ...eventBikeFields(v),
                                                              ...(v && v.sauceOff ? {sauceOff: v.sauceOff} : {})});
                });
            }
            if (mySg && rehearsal) endRehearsal('rehearsal ended: you joined an event').catch(e => console.error('rehearsal', e));
            // a pass's own recording: stopped a little after the line, or if you joined an event
            if (segRec && (mySg || (segStopAt != null && Date.now() >= segStopAt))) {
                segRec = false;
                segStopAt = null;
                if (!mySg) stopRec().catch(e => console.error('segment record', e));
            }
            auto.tick(lastTick, {sg: r.me.state.eventSubgroupId,
                                 finished: r.me.remainingType === 'event' && Number.isFinite(r.me.remaining) && r.me.remaining <= 0,
                                 left: r.me.remainingType === 'event' ? r.me.remaining : null,
                                 start: eventStart(mySg), moving,
                                 laps: r.me.state.laps, eventLaps: evInfo.sg === mySg && evInfo.value ? evInfo.value.laps : null});
            autoCheck();
            obsTickConnect();
            obsRaceCheck(moving);
            showObs();   // the countdown
        }
        else if (rec && rec !== stopping && r.me.watching && r.me.state && !list.some(o => o && o.self)) {   // no rider of yours at all
            // spectating (v0.95.0; a broadcaster with no rider of his own, me: null): the watched rider's event goes into the
            // recording (event line, watched: true), so caffecter indexes the race and riders can match their FIT files to it
            // (api/given.mjs racesOf, api/fit-report.mjs); sent like your own race once watched in the event SEND_EVENT_S
            const wsg = r.me.state.eventSubgroupId || null;
            if (wsg) noteEvent(wsg);
            const moving = !!wsg && recSg === wsg && Number.isFinite(r.me.state.eventDistance) && r.me.state.eventDistance > 0;
            if (moving) recRaced = true;
            if (moving && recEventAt != null && lastTick > recEventAt) recEventMs += Math.min(3000, lastTick - recEventAt);
            recEventAt = moving ? lastTick : null;
            if (sendRide && !recSendMarked && recEventMs >= SEND_EVENT_S * 1000) {
                recSendMarked = true;
                sender.markSend(sendRide).catch(e => console.warn('send queue', e));
            }
            if (wsg && recSg !== wsg) {
                const sg = recSg = wsg, into = rec;
                recWatched = true;
                const keep = promised();
                if (keep) recPromised = true;
                evInfo.ready.then(v => {
                    if (rec === into) into.event(Date.now(), {sg, watched: true, name: (v && v.eventName) || null, subgroup: (v && v.subgroup) || null,
                                                              type: (v && v.eventType) || null, ...(keep ? {keep: true} : {}),
                                                              ...(v && v.durationS ? {durationS: v.durationS} : {}),
                                                              ...(v && v.distanceM ? {distanceM: v.distanceM} : {}),
                                                              ...(v && v.laps ? {laps: v.laps} : {}),
                                                              ...eventBikeFields(v)});
                });
            }
        }
        // the Intent tile (v0.86.0): what the hidden intent buttons hold now, so a stale plan shows
        data.intent = Common.settingsStore.get('intentButtons') ? intent.state(Date.now()) : null;
        if (channel) {
            try {
                channel.postMessage({type: 'tick', data});
            } catch (e) { /* a closed channel: the calls still work */ }
        }
        // and through Sauce, for a Grid in another browser (a phone on Sauce's web server): ds-data.mjs DS_ATHLETE_KEY
        if (!publishing) {
            publishing = true;
            Promise.resolve().then(() => Common.rpc.updateAthleteData('self', {[DS_ATHLETE_KEY]: data}))
                .catch(e => { if (!publishWarned) { publishWarned = true; console.warn('data through Sauce', e); } })
                .finally(() => { publishing = false; });
        }
        // the status panel
        const s = r.me.state;
        if (s.routeId !== routeId) {
            routeId = s.routeId;
            routeName = null;
            if (routeId != null) {
                Promise.resolve().then(() => Common.getRoute(routeId, {prelude: 'leadin'}))
                    .then(x => { if (routeId === s.routeId) routeName = x && x.name; })
                    .catch(e => console.warn('route name', e));
            }
        }
        // The text: the director's words; in the pen with no call, the event, the card, OBS and the bike one at a time
        // (panel.mjs); with nothing to say, what's off (watching someone else) or the "open the Grid" hint
        const said = allWords(data, wordsHold);
        const card = raceCards.card;
        const ev = mySg && evInfo.sg === mySg && evInfo.value ? evInfo.value : null;
        const inEvent = !!s.eventSubgroupId;
        // practice race on: said wherever the line is free, so it isn't forgotten on a group ride
        const practice = Common.settingsStore.get('practiceRace') ? 'practice race' : null;
        const penText = !data.call && data.self && inPen(r.me) ? cycleText([
            eventText({eventName: ev && ev.eventName, subgroup: ev && ev.subgroup, routeName, routeId, inEvent}),
            cardText({cardName: card && card.name, inEvent}),
            obsState.hidden ? null : obsState.textContent,
            bikeText(BIKES.find(b => b.id === (Common.settingsStore.get('bike') || DEFAULT_BIKE)),
                     WHEELS.find(w => w.id === (Common.settingsStore.get('wheels') || DEFAULT_WHEELS))),
            hint.hidden ? null : hint.textContent, practice]) : null;
        const idle = !penText && !said.text ? (!data.self ? 'watching another rider: no calls' : practice || (hint.hidden ? '—' : hint.textContent)) : null;
        const answer = data.self ? outcomes.update(data.call, r.ds, s.worldTime) : null;
        if (answer) {
            outcome = {...answer, until: Date.now() + OUTCOME.showS * 1000};
            if (Common.settingsStore.get('outcomeChime') !== false) speaker.ding(OUTCOME_TONES[answer.result]);
        }
        if (outcome && Date.now() >= outcome.until) outcome = null;
        const showOutcome = outcome && !penText;
        if (showOutcome) {
            const rest = (said.text || '').split(' · ').filter(w => w && w !== outcome.word);
            const key = `${outcome.result}|${outcome.word}|${rest.join(' · ')}`;
            if (el.word.dataset.outcome !== key) {
                const mark = document.createElement('span');
                mark.className = `outcome ${outcome.result}`;
                mark.textContent = outcome.word;
                el.word.replaceChildren(mark, rest.length ? ` · ${rest.join(' · ')}` : '');
                el.word.dataset.outcome = key;
            }
        } else {
            delete el.word.dataset.outcome;
            setText(el.word, penText || said.text || idle);
        }
        el.word.classList.toggle('quiet', !!(penText || idle) && !showOutcome);
        el.word.classList.toggle('warn', !penText && said.level === 'warn');
        el.word.classList.toggle('alarm', !penText && said.level === 'alarm');
        if (Date.now() - fitCheckAt > 1000 && Common.settingsStore.get('fitWindow') !== false) {
            fitCheckAt = Date.now();
            fitter.fit({growOnly: true});
        }
        // calls sound for you only, not for a rider you are watching (docs/DS-DATA.md). v0.57.0: two lanes, the bends
        // their own; each picks among the calls you can hear (a silent one no longer holds back one you hear)
        const lanes = data.self ? engineCalls(data, r.ds, heard) : {main: null, bend: null};
        for (const [lane, c] of [[announcer, lanes.main], [bendAnnouncer, lanes.bend]]) {
            if (c && c.id === 'swap') continue;   // said as each step comes (above)
            const sound = lane.offer(c, c ? delivery[c.id] : null);
            if (sound && sound.say) {
                speaker.utter(sound.say, {chime: !!sound.tones, tones: sound.tones || undefined, lang: sound.lang || null});
            } else if (sound && sound.tones) {
                speaker.ding(sound.tones);
            }
        }
    }, {persistent: true});   // Sauce pauses a hidden window's subscriptions: with auto-hide, the pen (standing still) hid
    // the window and nothing ran, no auto-record, no OBS, until it showed again (the user, 2026-10-19; Data Tap v0.53.2)
}

/* ----- settings window ----- */

/*
 * The race card section of the settings window: pick a card, then your plan for each item (contest / position / skip
 * a scored segment, use / keep your power-up at an arch that gives one, a note for anything). Saved per card; the
 * meter window uses the card for the route you're racing by itself.
 */
/*
 * The Race card tab's setups (ga-card.mjs): the card's bikes, wheels and kit (or yours, kept per card on this computer),
 * changed from your Garage Attendant garage (its Sauce settings); "Use the card's" drops yours.
 */
async function showCardSetups(card) {
    const box = document.querySelector('#race-card .card-setups');
    if (!box) return;
    const key = cardSetupsKey(card.id);
    let choices = {bikes: [], wheels: {}, setups: []};
    try {
        const [gaBikes, gaHidden, gaWheels, gaSetups] = await Promise.all(['gaBikes', 'gaHidden', 'gaWheels', 'gaSetups'].map(k => Common.rpc.getSetting(k)));
        choices = garageChoices({gaBikes, gaHidden, gaWheels, gaSetups});
    } catch (e) { /* no Garage Attendant: the card's, shown only */ }
    const mine = () => Common.settingsStore.get(key) || null;
    const editor = box.querySelector('.card-setup-edit');
    const lines = box.querySelector('.card-setup-lines');
    const note = box.querySelector('.card-setup-note');
    const opt = (v, label, sel) => `<option value="${Common.sanitizeAttr(v)}"${v === sel ? ' selected' : ''}>${Common.sanitize(label)}</option>`;
    const draw = () => {
        const s = setupsOf(card, mine()) || {bikes: [], kit: null};
        const bikes = Array.isArray(s.bikes) ? s.bikes : [];
        box.hidden = !bikes.length && !choices.bikes.length;
        lines.replaceChildren(...setupLines(card, mine()).map(t => Object.assign(document.createElement('li'), {textContent: t})));
        note.textContent = mine() ? 'Yours (changed here, kept on this computer).' : (card.setups ? "The card's." : 'None on this card: add yours.');
        box.querySelector('.card-setup-reset').hidden = !mine() || !card.setups;
        if (!choices.bikes.length) { editor.hidden = true; return; }
        editor.hidden = false;
        const rows = [];
        for (let i = 0; i < 3; i++) {
            const b = bikes[i] || {};
            const list = choices.bikes.filter(x => !x.hidden || x.name === b.bike);
            const kind = (choices.bikes.find(x => x.name === b.bike) || {}).kind;
            const wheels = (kind && choices.wheels[kind]) || [];
            const fixed = b.bike && !wheels.length;   // a halo (Other), or a list not learned: its wheels as they are
            rows.push(`<label>Card bike ${i + 1}<select data-i="${i}" data-k="bike"${i && !bikes[i - 1] ? ' disabled' : ''}>` +
                opt('', i ? 'no swap' : 'none', b.bike || '') + list.map(x => opt(x.name, x.name + (x.hidden ? ' (hidden)' : ''), b.bike)).join('') + '</select></label>' +
                `<label>wheels<select data-i="${i}" data-k="wheel"${!b.bike || fixed ? ' disabled' : ''}>` +
                opt('', fixed ? 'its own / as they are' : 'as they are', b.wheel || '') + wheels.map(w => opt(w, w, b.wheel)).join('') + '</select></label>');
        }
        rows.push(`<label>Card kit<select data-k="kit">${opt('', 'none (keep what you wear)', s.kit && s.kit.setup || '')}` +
            choices.setups.map(n => opt(n, n, s.kit && s.kit.setup)).join('') + '</select></label>');
        editor.innerHTML = rows.map(r => `<div class="card-setup-row">${r}</div>`).join('');
    };
    editor.onchange = ev => {
        const s = setupsOf(card, mine()) || {bikes: [], kit: null};
        const bikes = (Array.isArray(s.bikes) ? s.bikes : []).map(b => ({...b}));
        const t = ev.target, i = Number(t.dataset.i);
        if (t.dataset.k === 'bike') {
            if (t.value) bikes[i] = {bike: t.value, wheel: null};
            else bikes.length = Math.min(bikes.length, i);   // none: this one and the ones after it go
        } else if (t.dataset.k === 'wheel' && bikes[i]) bikes[i].wheel = t.value || null;
        const kit = t.dataset.k === 'kit' ? (t.value ? {setup: t.value} : null) : s.kit || null;
        Common.settingsStore.set(key, {bikes: bikes.filter(Boolean).slice(0, 3), kit});
        draw();
    };
    box.querySelector('.card-setup-reset').onclick = () => { Common.settingsStore.set(key, null); draw(); };
    draw();
}

async function initRaceCardEditor() {
    const sel = document.querySelector('#race-card select.card');
    const list = document.querySelector('#race-card .card-items');
    const info = document.querySelector('#race-card .card-info');
    if (!sel || !list) return;
    let shipped = [];
    try {
        shipped = await loadIndex(fetchJSON);
    } catch (e) {
        info.textContent = 'The shipped race cards could not be read.';
    }
    let entries = [];
    const fill = (want = null) => {
        entries = cardEntries(shipped, importedCards());
        sel.innerHTML = entries.map(c => `<option value="${Common.sanitizeAttr(c.id)}">${Common.sanitize(c.name || c.id)}` +
            `${c.imported ? ' (imported)' : ''}</option>`).join('');
        // the card you picked last (the user, 2026-10-19: it opened on the first card every time; Rehearse uses it)
        let picked = want;
        if (!picked) try { picked = localStorage.getItem(CARD_PICKED_KEY); } catch (e) { /* storage blocked: the first card */ }
        if (picked && entries.some(c => c.id === picked)) sel.value = picked;
    };
    fill();
    // import / remove (race-cards-live.mjs importCard): a card file from caffecter.com's race card maker or by hand
    const file = document.querySelector('#race-card .card-import-file');
    const removeBtn = document.querySelector('#race-card .card-remove');
    const importStatus = document.querySelector('#race-card .card-import-status');
    const pick = id => {
        try { localStorage.setItem(CARD_PICKED_KEY, id); } catch (e) { /* not kept */ }
    };
    document.querySelector('#race-card .card-import-button')?.addEventListener('click', () => file && file.click());
    file?.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        file.value = '';
        if (!f) return;
        try {
            const [next, msg] = importCard(await f.text(), importedCards());
            saveImportedCards(next);
            const id = next.at(-1).id;
            pick(id);
            fill(id);
            importStatus.textContent = msg;
            await show();
        } catch (e) {
            importStatus.textContent = String(e.message || e);
        }
    });
    removeBtn?.addEventListener('click', async () => {
        const id = sel.value;
        saveImportedCards(importedCards().filter(c => c.id !== id));
        Common.settingsStore.set(cardPlanKey(id), null);
        importStatus.textContent = 'removed';
        fill();
        await show();
    });
    const show = async () => {
        const entry = entries.find(c => c.id === sel.value);
        list.replaceChildren();
        if (removeBtn) removeBtn.hidden = !(entry && entry.imported);
        const box = document.querySelector('#race-card .card-setups');
        if (box) box.hidden = true;
        if (!entry) {
            info.textContent = 'No race cards yet: import one.';
            return;
        }
        let card;
        try {
            card = await loadEntry(fetchJSON, entry);
        } catch (e) {
            info.textContent = String(e.message || e);
            return;
        }
        const plan = Common.settingsStore.get(cardPlanKey(card.id)) || {};
        const save = () => Common.settingsStore.set(cardPlanKey(card.id), plan);
        // the card's setups (card 1.4, ga-card.mjs), yours to change: what the Garage Attendant's Race card buttons put on
        await showCardSetups(card);
        info.textContent = `${card.format ? `${card.format} race · ` : ''}${card.route || ''}${card.distanceKm ? ` · ${card.distanceKm} km` : ''}` +
            '. It speaks only on its own route, in an event. Your plan is saved on this computer.';
        for (const it of card.items) {
            const key = itemKey(it);
            const p = plan[key] || (plan[key] = {});
            const row = document.createElement('div');
            row.className = 'card-row';
            const gives = it.gives && it.gives !== 'XP' ? it.gives : null;
            const what = document.createElement('div');
            what.className = 'what';
            what.textContent = `${it.km == null ? '?' : it.km} km · ${it.name}${it.scored ? ' · points' : ''}` +
                `${gives ? ` · arch: ${gives === 'RANDOM' ? 'random power-up' : gives}` : ''}`;
            row.append(what);
            const pick = (values, current, title, onChange) => {
                const s = document.createElement('select');
                s.title = title;
                s.innerHTML = values.map(v => `<option value="${v}"${v === current ? ' selected' : ''}>${v}</option>`).join('');
                s.addEventListener('change', () => { onChange(s.value); save(); });
                row.append(s);
            };
            if (it.scored && it.kind !== 'finish') pick(PLANS_SEGMENT, planFor(it, plan), 'Your plan for this segment', v => (p.plan = v));
            if (gives) pick(PLANS_ARCH, powerFor(it, plan), 'The power-up you hold at this arch', v => (p.power = v));
            const note = document.createElement('input');
            note.type = 'text';
            note.placeholder = 'note (said shortly before)';
            note.value = p.note || '';
            note.addEventListener('change', () => { p.note = note.value.trim() || undefined; save(); });
            row.append(note);
            list.append(row);
        }
    };
    sel.addEventListener('change', () => {
        try { localStorage.setItem(CARD_PICKED_KEY, sel.value); } catch (e) { /* not kept */ }
        show();
    });
    await show();
}

/* The call delivery grid: one row per call type, a checkbox per way (bound by name like any setting). */
function renderDeliveryGrid() {
    const el = document.querySelector('.call-delivery');
    if (!el) return;
    el.innerHTML = deliveryGridHTML(Common.sanitize, Common.sanitizeAttr);
}

/*
 * The Experimental tab (v0.81.0, PLAN §40): the Language choice (English, a shipped language, or your own: its name and
 * code shown only then). Says which voice Windows has for it, or how to add one, speaks a sample, and shows the review
 * list for any language but English. Words not translated stay English, said by an English voice.
 */
/*
 * Recent recordings (v0.103.1): the recordings this computer keeps 7 days after their save (engine/checkpoint.mjs
 * keepAsSaved), newest first, each with Save again. A page can't know whether a download landed: 2026-12-20 a race's
 * save never reached Downloads while the store still had every line. The list reads the store the DS window writes
 * (same origin); Refresh and the tab's own redraw every 15 s while shown.
 */
function initRecentList() {
    const box = document.querySelector('.recent-list');
    if (!box) return;
    const status = document.querySelector('.recent-status');
    const store = idbStore(CAPTURE_STORE);
    const when = at => new Date(at).toLocaleString(undefined, {weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
    const render = async () => {
        const items = recentList(await store.rides());
        box.replaceChildren();
        if (!items.length) {
            const e = document.createElement('div');
            e.className = 'hint';
            e.textContent = 'No recordings kept yet.';
            box.append(e);
        }
        for (const x of items) {
            const row = document.createElement('div');
            row.className = 'recent-row';
            const text = document.createElement('span');
            text.textContent = `${when(x.startedAt)}${x.minutes != null ? ` · ${x.minutes} min` : ''} · ${x.name}`;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = 'Save again';
            btn.addEventListener('click', async () => {
                try {
                    download(await recoveredBlob(store, x.id), `${x.name}.ndjson.gz`);
                    status.textContent = `${x.name}.ndjson.gz: choose where in the save window (Downloads)`;
                } catch (e) {
                    status.textContent = `Couldn't read ${x.name}: ${e.message || e}`;
                }
            });
            row.append(text, btn);
            box.append(row);
        }
    };
    const redraw = () => render().catch(e => { status.textContent = `Couldn't read the recordings: ${e.message || e}`; });
    document.querySelector('.recent-refresh')?.addEventListener('click', redraw);
    setInterval(() => { if (box.offsetParent) redraw(); }, 15_000);
    redraw();
}
/*
 * Your marks (v0.84.0, PLAN §41 step 2; mark-store.mjs): the marks waiting for a note, newest first. A note is kept as
 * you type (no Save needed); Save file downloads the mark with the note in it and takes it off the list; Discard (a
 * second click within 5 s) deletes it. The Director Sportif window adds marks; each window hears the other through
 * localStorage MARKS_CHANGED_KEY.
 */
function initMarkList() {
    const box = document.querySelector('.mark-list');
    if (!box) return;
    const status = document.querySelector('.mark-list-status');
    const saveAll = document.querySelector('.marks-save-all'), discardAll = document.querySelector('.marks-discard-all');
    const sendAll = document.querySelector('.marks-send-all');
    const sending = () => !!Common.settingsStore.get('markSend');
    const sendOpts = () => ({site: Common.settingsStore.get('caffecterSite') || 'www', install: installId()});
    const sendOne = async id => {
        const r = await list.send(id, sendOpts());
        status.textContent = r.ok ? 'Sent: thank you' : `Not sent: ${r.error}${r.later ? ' (it stays here: try again later)' : ''}`;
        return r;
    };
    const list = new MarkList({store: idbMarkStore()});
    const ping = () => { try { localStorage.setItem(MARKS_CHANGED_KEY, String(Date.now())); } catch (e) { /* ok */ } };
    const label = kind => (MARKS.find(([id]) => id === kind) || [null, kind])[1];
    const when = at => new Date(at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    const day = at => new Date(at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
    const timers = new Map();
    const confirmClick = (btn, text, fn) => {
        let armed = 0;
        const orig = btn.textContent;
        btn.addEventListener('click', () => {
            if (Date.now() - armed > 5000) {
                armed = Date.now();
                btn.textContent = text;
                setTimeout(() => { if (Date.now() - armed >= 5000) btn.textContent = orig; }, 5100);
                return;
            }
            armed = 0;
            btn.textContent = orig;
            fn();
        });
    };
    const saveOne = async id => {
        const f = await list.fileOf(id);
        if (!f) return;
        download(f.blob, f.name);
        await list.remove(id);
        status.textContent = `Saved ${f.name} to Downloads`;
    };
    let rendering = false, again = false;
    const render = async () => {
        if (rendering) { again = true; return; }
        rendering = true;
        try {
            const items = await list.list();
            if (box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' &&
                items.length === box.querySelectorAll('.mark-row').length) return;   // typing: don't redraw under you
            box.replaceChildren();
            if (!items.length) {
                const e = document.createElement('div');
                e.className = 'hint';
                e.textContent = Common.settingsStore.get('markButtons') ? 'No marks waiting.' :
                    'No marks waiting. Switch on Mark buttons above to mark moments from the Director Sportif window (move the mouse over it).';
                box.append(e);
            }
            for (const x of items) {
                const row = document.createElement('div');
                row.className = `mark-row${x.old ? ' old' : ''}`;
                const head = document.createElement('div');
                head.className = 'mark-head';
                const bits = [label(x.kind), when(x.at)];
                if (x.summary.km != null) bits.push(`km ${x.summary.km}`);
                if (x.summary.speedKmh != null) bits.push(`${x.summary.speedKmh} km/h`);
                if (x.summary.call) bits.push(`call: ${x.summary.call}`);
                if (x.summary.ticks === 0) bits.push("no ride data (Zwift wasn't riding)");
                else if (!x.complete) bits.push('cut short (the window closed)');
                if (x.old) bits.push(`deleted ${day(x.deleteAt)}`);
                head.textContent = bits.join(' · ');
                const note = document.createElement('textarea');
                note.rows = 2;
                note.maxLength = 2000;
                note.placeholder = 'What happened? (optional)';
                note.value = x.note || '';
                note.addEventListener('input', () => {
                    clearTimeout(timers.get(x.id));
                    timers.set(x.id, setTimeout(() => list.setNote(x.id, note.value).then(ping), 400));
                });
                const tools = document.createElement('div');
                tools.className = 'mark-tools';
                const save = document.createElement('button');
                save.type = 'button';
                save.textContent = 'Save file';
                save.title = 'Save this mark to Downloads, your note inside, and take it off the list';
                save.addEventListener('click', async () => {
                    clearTimeout(timers.get(x.id));
                    await list.setNote(x.id, note.value);
                    await saveOne(x.id);
                    ping();
                    render();
                });
                const discard = document.createElement('button');
                discard.type = 'button';
                discard.textContent = 'Discard';
                confirmClick(discard, 'Discard? Click again', async () => {
                    await list.remove(x.id);
                    ping();
                    render();
                });
                const send = document.createElement('button');
                send.type = 'button';
                send.textContent = 'Send';
                send.title = 'Send this mark to Caffecter, your note in it (your name, Zwift id and heart rate taken out first), and take it off the list';
                send.hidden = !sending();
                send.addEventListener('click', async () => {
                    clearTimeout(timers.get(x.id));
                    send.disabled = true;
                    await list.setNote(x.id, note.value);
                    await sendOne(x.id);
                    ping();
                    render();
                });
                tools.append(send, save, discard);
                row.append(head, note, tools);
                box.append(row);
            }
            saveAll.hidden = discardAll.hidden = items.length < 2;
            if (sendAll) sendAll.hidden = items.length < 2 || !sending();
        } finally {
            rendering = false;
            if (again) { again = false; render(); }
        }
    };
    saveAll.addEventListener('click', async () => {
        for (const x of await list.list()) await saveOne(x.id);
        status.textContent = 'Saved them all to Downloads';
        ping();
        render();
    });
    if (sendAll) {
        sendAll.addEventListener('click', async () => {
            sendAll.disabled = true;
            let sent = 0, failed = null;
            for (const x of await list.list()) {
                const r = await list.send(x.id, sendOpts());
                if (r.ok) sent++;
                else { failed = r; if (r.later) break; }
            }
            status.textContent = failed ? `Sent ${sent}; not sent: ${failed.error}` : `Sent ${sent}: thank you`;
            sendAll.disabled = false;
            ping();
            render();
        });
    }
    confirmClick(discardAll, 'Discard all? Click again', async () => {
        for (const x of await list.list()) await list.remove(x.id);
        ping();
        render();
    });
    window.addEventListener('storage', ev => { if (ev.key === MARKS_CHANGED_KEY) render(); });
    Common.settingsStore.addEventListener('set', ev => { if (ev.data.key === 'markButtons' || ev.data.key === 'markSend') render(); });
    render();
}

/*
 * Experimental features are switched on in the Experimental tab; their settings sit where they would as real
 * features, shown only while the feature is on (v0.93.0; the user, 2026-12-09: "their setting should be where ever they
 * would be if they were real features, just not visible if the feature is not enabled"). Other languages (the terms
 * accepted) -> the Language tab; Mark buttons -> the Record tab's Marks (sending, right away, Your marks).
 */
function showExperimental() {
    const store = Common.settingsStore;
    const show = () => {
        const lang = store.get(ACCEPT_KEY) === true;
        const head = document.querySelector('#settings header.tabs .tab[data-id="language"]');
        if (head) {
            head.hidden = !lang;
            // switched off while its tab was open: back to Experimental, where the switch is
            if (!lang && head.classList.contains('active')) document.querySelector('#settings header.tabs .tab[data-id="experimental"]').click();
        }
        const marks = document.querySelector('.marks-section');
        if (marks) marks.hidden = !store.get('markButtons');
    };
    show();
    store.addEventListener('set', ev => { if (ev.data.key === ACCEPT_KEY || ev.data.key === 'markButtons') show(); });
}

function initExperimental() {
    const note = document.querySelector('.lang-voice-note');
    const btn = document.querySelector('button.lang-try');
    if (!note) return;
    const synth = globalThis.speechSynthesis;
    const store = Common.settingsStore;
    const review = initPhraseReview();
    const show = () => {
        const lang = languageFrom(k => store.get(k));
        const custom = store.get(LANGUAGE_KEY) === 'custom';
        for (const el of document.querySelectorAll('.lang-custom')) el.hidden = !custom;
        const L = LANGS[lang];
        const voices = synth && synth.getVoices && lang !== 'en' ?
            synth.getVoices().filter(v => String(v.lang || '').toLowerCase().startsWith(L.voice.split('-')[0])) : [];
        const chosen = store.get(LANGUAGE_KEY);
        note.textContent = chosen && chosen !== 'en' && store.get(ACCEPT_KEY) !== true ? 'Tick "Other languages: I understand and accept" in the Experimental tab to switch it on.' :
            custom && lang === 'en' ? 'Give your language its code (two letters, e.g. ca) to start.' :
            lang === 'en' ? '' : voices.length ? `${L.label} voice: ${voices[0].name}${voices.length > 1 ? ` (and ${voices.length - 1} more)` : ''}.` :
            `Windows has no voice for ${L.label} (${L.voice}): the words would be read by an English one. Add one in Windows Settings → Time & language → Speech → Add voices, then restart Sauce.`;
        if (btn) btn.hidden = lang === 'en' || !voices.length;
        review.setLang(lang);
    };
    show();
    if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', show);
    store.addEventListener('set', ev => { if (LANGUAGE_KEYS.includes(ev.data.key)) show(); });
    if (btn) {
        btn.addEventListener('click', () => {
            const lang = languageFrom(k => store.get(k));
            const s = new Speaker();
            if (lang === 'es') {
                s.utter('Sube ahora, tres a cinco kilómetros por hora más rápido. Subida en sesenta segundos.', {lang: LANGS.es.voice});
                return;
            }
            // your own language: a call you translated, else its name
            const x = ['c.move-up', 'w.close-up', 'c.climb'].map(id => sampleOf(id, lang)).find(x => x && x.say.lang);
            s.utter(x ? x.say.text : LANGS[lang].label, {lang: LANGS[lang].voice});
        });
    }
}

/*
 * The phrase review (v0.81.0, PLAN §40 step 3; the user, 2026-12-07: "make a guess at the grid labels and everything
 * else and use the update mechanism for him to review/fix"): every phrase, the English, your text (the shipped one until
 * you change it), ▶ to hear it as a call says it, ↺ to go back to the shipped one. A change is kept in the global key
 * OVERRIDES_KEY at once (the Grid and the Director Sportif window use it); one that drops a {slot} is shown, not kept.
 * "Save my changes to a file": the changes as JSON, sent to us and merged with scripts/lang-merge.mjs.
 */
function initPhraseReview() {
    let lang = 'en';
    const list = document.querySelector('.lang-list');
    const box = document.querySelector('.lang-review'), title = document.querySelector('.lang-review-title');
    if (!list) return {setLang() {}};
    const filter = document.querySelector('.lang-filter'), search = document.querySelector('.lang-search');
    const count = document.querySelector('.lang-count'), status = document.querySelector('.lang-export-status');
    const store = Common.settingsStore;
    const mine = () => ({...((store.get(OVERRIDES_KEY) || {})[lang] || {})});
    const save = m => {
        const all = {...(store.get(OVERRIDES_KEY) || {}), [lang]: m};
        if (!Object.keys(m).length) delete all[lang];
        store.set(OVERRIDES_KEY, all);
        setOverrides(all);
    };
    setOverrides(store.get(OVERRIDES_KEY));
    const speaker = new Speaker();
    const GROUPS = [['tile.', 'Tile names'], ['w.', 'Meter words'], ['surface.', 'Surfaces'], ['note.', 'Tile notes'],
                    ['c.', 'Calls'], ['side.', 'Left / right'], ['frame.', 'Seconds in a call'], ['say.', 'Units, said out']];
    const groupOf = id => GROUPS.find(([p]) => id.startsWith(p)) || ['', 'Other'];
    const render = () => {
        const m = mine(), long = new Set(tooLong(PHRASES, lang).map(x => x.id));
        const q = (search.value || '').trim().toLowerCase();
        const shown = PHRASES.filter(e => {
            const f = filter.value;
            if (f === 'tile' && !e.id.startsWith('tile.')) return false;
            if (f === 'said' && e.id.startsWith('tile.')) return false;
            if (f === 'mine' && !m[e.id]) return false;
            if (f === 'long' && !long.has(e.id)) return false;
            const text = m[e.id] ?? shippedText(e.id, lang) ?? '';
            return !q || e.en.toLowerCase().includes(q) || text.toLowerCase().includes(q);
        });
        count.textContent = `${shown.length} of ${PHRASES.length}${Object.keys(m).length ? ` · ${Object.keys(m).length} changed` : ''}`;
        list.replaceChildren();
        let group = null;
        for (const e of shown) {
            const g = groupOf(e.id)[1];
            if (g !== group) {
                group = g;
                const h = document.createElement('div');
                h.className = 'lang-group';
                h.textContent = g;
                list.append(h);
            }
            const row = document.createElement('div');
            row.className = 'lang-row' + (m[e.id] ? ' mine' : '');
            row.style.display = 'contents';
            const en = document.createElement('div');
            en.className = 'lang-en';
            en.textContent = e.en;
            const idEl = document.createElement('span');
            idEl.className = 'lang-id';
            idEl.textContent = e.id;
            en.append(idEl);
            const input = document.createElement('input');
            input.type = 'text';
            input.value = m[e.id] ?? shippedText(e.id, lang) ?? '';
            input.placeholder = 'not translated: English';
            const play = document.createElement('button');
            play.type = 'button';
            play.className = 'lang-play';
            play.title = 'Hear it as a call says it';
            play.textContent = '▶';
            const undo = document.createElement('button');
            undo.type = 'button';
            undo.className = 'lang-undo';
            undo.title = 'Back to the shipped text';
            undo.textContent = '↺';
            undo.disabled = !m[e.id];
            const note = document.createElement('div');
            note.className = 'lang-note';
            const showNote = text => {
                const bad = text ? phraseProblem(e.id, text) : null;
                row.classList.toggle('bad', !!bad);
                const isLong = !bad && long.has(e.id);
                note.textContent = bad ? `Not used: ${bad}` : isLong ? 'Long to say: a countdown with it may come late' : '';
                note.hidden = !note.textContent;
                return bad;
            };
            showNote(input.value);
            let timer = null;
            input.addEventListener('input', () => {
                clearTimeout(timer);
                timer = setTimeout(() => {
                    const text = input.value.trim(), now = mine();
                    if (showNote(text)) return;
                    if (!text || text === shippedText(e.id, lang)) delete now[e.id];
                    else now[e.id] = text;
                    save(now);
                    row.classList.toggle('mine', !!now[e.id]);
                    undo.disabled = !now[e.id];
                }, 400);
            });
            play.addEventListener('click', () => {
                const s = sampleOf(e.id, lang);
                if (s && s.say.text) speaker.utter(s.say.text, {chime: false, lang: s.say.lang});
            });
            undo.addEventListener('click', () => {
                const now = mine();
                delete now[e.id];
                save(now);
                render();
            });
            row.append(en, input, play, undo, note);
            list.append(row);
        }
    };
    filter.addEventListener('change', render);
    search.addEventListener('input', render);
    const setLang = l => {
        if (box) box.hidden = l === 'en';
        if (title) title.textContent = LANGS[l]?.custom ? `Translate into ${LANGS[l].label}` : `Review the ${LANGS[l]?.label || ''}`;
        setOverrides(store.get(OVERRIDES_KEY));   // your own language is in LANGS by now: its phrases count
        if (l === lang) return;
        lang = l;
        if (l !== 'en') render();
    };
    document.querySelector('.lang-export')?.addEventListener('click', () => {
        const out = exportOverrides(lang, {dsVersion: DS_VERSION});
        if (!out.changes.length) {
            status.textContent = 'No changes yet.';
            return;
        }
        const blob = new Blob([JSON.stringify(out, null, 2)], {type: 'application/json'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `director-sportif-${lang}-${out.at.slice(0, 10)}.json`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        status.textContent = `Saved ${out.changes.length} change${out.changes.length === 1 ? '' : 's'} to ${a.download} (your Downloads folder). Send it to us.`;
    });
    // undo all: a second click within 5 s (no dialogs in Sauce's windows)
    const undoAll = document.querySelector('.lang-undo-all');
    let armedAt = 0;
    undoAll?.addEventListener('click', () => {
        if (Date.now() - armedAt > 5000) {
            armedAt = Date.now();
            undoAll.textContent = 'Click again to undo all';
            setTimeout(() => { undoAll.textContent = 'Undo all my changes'; }, 5000);
            return;
        }
        armedAt = 0;
        undoAll.textContent = 'Undo all my changes';
        save({});
        render();
    });
    return {setLang};
}

export async function settingsMain() {
    Common.initInteractionListeners();
    applyDefaults();
    renderDeliveryGrid();
    document.querySelector('select[name="bike"]').innerHTML = options(BIKES, DEFAULT_BIKE);
    document.querySelector('select[name="wheels"]').innerHTML = options(WHEELS, DEFAULT_WHEELS);
    // the swap bike: '' = keep the bike (the meters don't change at "go")
    document.querySelector('select[name="swapBike"]').innerHTML = '<option value="">Don\'t change the bike</option>' + options(BIKES, null);
    document.querySelector('select[name="swapWheels"]').innerHTML = '<option value="">Same wheels</option>' + options(WHEELS, null);
    // one small form per tab (Sauce's own settings window does the same); each binds its fields to the settings
    for (const id of ['you', 'calls', 'reminders', 'record', 'marks', 'obs', 'look', 'language', 'experimental']) {
        await Common.initSettingsForm(`form#${id}`)();
    }
    initRaceCardEditor().catch(e => console.warn('race card editor', e));
    // the You tab says what's missing by the fields (setup-check.mjs; Zwift's FTP isn't known here: FTP never listed)
    // one box per tab (data-tab), each with that tab's own missing settings
    const missingBoxes = [...document.querySelectorAll('.setup-missing')];
    const showMissing = () => {
        const missing = missingSetup(Common.settingsStore.get(), {zwiftFtpW: 1, bikeIds: BIKE_IDS});
        for (const box of missingBoxes) {
            const t = box.dataset.tab || 'you';
            const mine = missing.filter(m => (m.tab || 'you') === t), text = mine.map(m => m.text).join('. ');
            box.textContent = text ? `${text}.` : '';
            box.classList.toggle('soft', setupSoft(mine));
            box.hidden = !text;
        }
    };
    showMissing();
    Common.settingsStore.addEventListener('set', showMissing);
    initExperimental();
    initMarkList();
    initRecentList();
    showExperimental();
    // opened from "N waiting" (?marks): straight to Your marks, with what to do there (the user, 2026-12-07: "I had no
    // clue what was wanted of me"); waits for Sauce to show the Record tab (hidden, it can't scroll)
    if (new URLSearchParams(location.search).has('marks')) {
        const box = document.querySelector('.mark-list-box');
        const ask = document.querySelector('.mark-list-ask');
        if (ask) ask.hidden = false;
        let tries = 0;
        const go = () => {
            if (!box) return;
            if (!box.offsetParent && tries++ < 40) return setTimeout(go, 50);
            box.scrollIntoView({block: 'start'});
            box.classList.add('attention');
            setTimeout(() => box.classList.remove('attention'), 4000);
        };
        go();
    }
    // Rehearse (OBS tab): asks the Director Sportif window (which holds the OBS link) to run one; its answer comes back
    const rehBtn = document.querySelector('button.obs-rehearse');
    const rehStatus = document.querySelector('.obs-rehearse-status');
    const showObsStatus = () => {
        let st = null;
        try { st = JSON.parse(localStorage.getItem(OBS_STATUS_KEY) || 'null'); } catch (e) { /* none */ }
        rehStatus.textContent = st ? st.text : '';
        rehBtn.textContent = st && st.rehearsing ? 'Cancel rehearsal' : 'Rehearse';
    };
    // Pen test (Reminders tab): asks the Director Sportif window to start or cancel one; its status comes back
    const penBtn = document.querySelector('button.pen-test');
    const penStatus = document.querySelector('.pen-test-status');
    const showPenTest = () => {
        let st = null;
        try { st = JSON.parse(localStorage.getItem(PEN_TEST_STATUS_KEY) || 'null'); } catch (e) { /* none */ }
        penStatus.textContent = st && st.text ? st.text : '';
        penBtn.textContent = st && st.active ? 'Cancel pen test' : 'Pen test';
    };
    penBtn.addEventListener('click', () => {
        try {
            localStorage.setItem(PEN_TEST_KEY, JSON.stringify({at: Date.now()}));
            penStatus.textContent = 'asked the Director Sportif window (keep it open)…';
        } catch (e) {
            penStatus.textContent = 'could not reach the Director Sportif window';
        }
    });
    showPenTest();
    window.addEventListener('storage', ev => { if (ev.key === PEN_TEST_STATUS_KEY) showPenTest(); });
    rehBtn.addEventListener('click', () => {
        const card = document.querySelector('#race-card select.card');
        try {
            localStorage.setItem(REHEARSE_KEY, JSON.stringify({at: Date.now(), cardId: card ? card.value || null : null}));
            rehStatus.textContent = 'asked the Director Sportif window (keep it open)…';
        } catch (e) {
            rehStatus.textContent = 'could not reach the Director Sportif window';
        }
    });
    showObsStatus();
    window.addEventListener('storage', ev => {
        if (ev.key === OBS_STATUS_KEY) showObsStatus();
        if (ev.key === LINK_KEY) showLink();
        if (ev.key === SEND_STATUS_KEY) showSend();
        if (ev.key === GARAGE_STATUS_KEY) showGarage();
    });
    const showLink = initCaffecterLink();
    // what the Director Sportif window's send queue last said (ride-sender.mjs)
    const showSend = () => {
        const el = document.querySelector('.send-status');
        if (!el) return;
        let st = null;
        try { st = JSON.parse(localStorage.getItem(SEND_STATUS_KEY) || 'null'); } catch (e) { /* none */ }
        el.textContent = st && st.text ? st.text[0].toUpperCase() + st.text.slice(1) : '';
    };
    showSend();
    // what the Director Sportif window last said about your garage (garage-send.mjs)
    // aero socks: what the Garage Attendant reads you wear decides, when it has read them (ga-socks.mjs)
    const socksNote = document.querySelector('.ga-socks');
    const showSocks = v => {
        if (!socksNote) return;
        const on = aeroSocksOf(v);
        socksNote.hidden = on == null;
        if (on != null) socksNote.textContent = `the Garage Attendant says ${on ? 'on' : 'off'} (${v.wearing.SOCKS || 'no socks'}); used instead of this box`;
    };
    Common.rpc.getSetting('gaClothes').then(showSocks).catch(() => {});
    Common.subscribe('setting-change', ({key, value} = {}) => { if (key === 'gaClothes') showSocks(value); }, {source: 'app'});
    const showGarage = () => {
        const el = document.querySelector('.garage-status');
        if (!el) return;
        let st = null;
        try { st = JSON.parse(localStorage.getItem(GARAGE_STATUS_KEY) || 'null'); } catch (e) { /* none */ }
        el.textContent = st && st.text ? st.text : '';
    };
    showGarage();
}

/*
 * Record tab, Link to Caffecter (caffecter-link.mjs, the device flow): the code shown, the site opened in your browser,
 * linked once you approve it there. Opened while linked: asks the site whether it still is (unlinked there = here too).
 * Under it, the Zwift ID your account verified on caffecter.com, from the site's answer only (v0.99.0): "not verified"
 * with a button to the site's page; asked again when this window comes back to the front (you verified in the browser).
 */
function initCaffecterLink() {
    const box = document.querySelector('.caffecter-link');
    if (!box) return () => {};
    const btn = box.querySelector('button.link-button');
    const status = box.querySelector('.link-status');
    const codeEl = box.querySelector('.link-code');
    const verifyRow = box.querySelector('.verify-row'), verifyStatus = box.querySelector('.verify-status');
    const verifyBtn = box.querySelector('.verify-button');
    const showVerified = check => {
        if (!verifyRow) return;
        const v = verifiedText(check);
        verifyRow.hidden = !v.text;
        verifyStatus.textContent = v.text;
        verifyBtn.hidden = !v.verify;
    };
    const flow = new LinkFlow({open: url => Common.rpc.openExternalLink(url)});
    let busy = false;
    const show = (text, code = '') => {
        status.textContent = text;
        codeEl.textContent = code;
        codeEl.hidden = !code;
    };
    const showLink = () => {
        if (busy) return;
        const link = readLink();
        btn.textContent = link ? 'Unlink' : 'Link to Caffecter';
        if (!link) showVerified(null);
        show(link ? `Linked to ${link.email || 'your account'} on ${siteUrl(link.site).replace('https://', '')}.` :
            'Not linked. Link it to send your rides to your caffecter.com account (coming next).');
    };
    btn.addEventListener('click', async () => {
        const link = readLink();
        if (busy) {   // Cancel
            flow.cancel();
            busy = false;
            showLink();
            return;
        }
        if (link) {
            if (!confirm('Unlink this Director Sportif from your caffecter.com account?')) return;
            writeLink(null);
            await unlinkSelf(link).catch(() => {});   // offline: it stays listed on the account page, unlink it there
            showLink();
            return;
        }
        busy = true;
        btn.textContent = 'Cancel';
        const s = Common.settingsStore.get();
        await flow.start(s.caffecterSite, s.linkName, st => {
            if (st.state === 'starting') show('Asking caffecter.com for a code…');
            else if (st.state === 'code') show('Approve this code on the page that just opened in your browser (or at caffecter.com/link.html):', st.userCode);
            else {
                busy = false;
                showLink();
                if (st.state === 'linked') { show(`Linked to ${st.email || 'your account'}.`); recheck(); }
                else if (st.state === 'denied') show('Turned down on caffecter.com: not linked.');
                else if (st.state === 'expired') show('The code ran out (10 minutes): press Link to Caffecter again.');
                else if (st.state === 'error') show(`Not linked: ${st.error}`);
            }
        });
    });
    verifyBtn?.addEventListener('click', () => {
        const link = readLink();
        if (link) Common.rpc.openExternalLink(verifyUrl(link.site));
    });
    let lastCheck = 0;
    const recheck = () => {
        const link = readLink();
        if (!link) return;
        lastCheck = Date.now();
        linkCheck(link).then(r => {
            if (readLink()?.token !== link.token) return;
            if (r.linked === false) {
                writeLink(null);
                showLink();
                show('Unlinked on caffecter.com. Link it again any time.');
                return;
            }
            showVerified(r);
        }).catch(() => showVerified({error: true}));
    };
    // back from the browser (verified there): ask again, at most every 10 s
    window.addEventListener('focus', () => { if (Date.now() - lastCheck > 10000) recheck(); });
    showLink();
    recheck();
    return showLink;
}
