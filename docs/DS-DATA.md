# The Director Sportif data object, v1 (agreed 2026-10-16)

Step 1 of `docs/DS-DISPLAY.md`. What the Director Sportif (DS) publishes and a display reads. Nothing is built yet;
the words get tried on a real ride and may change.

## Rules

- **One object per tick** (each Sauce `nearby` update, ~1 per second), for the rider the meters are for (you, or
  the rider you watch).
- **Values are numbers; states are short codes; words come from the vocabulary below.** No numbers or names in a
  word. No sentences anywhere in the object: explanations live in the DS window's tooltips and help.
- **Metric units in the data** (W, m, km/h, kJ, m²). The display converts to imperial when Sauce's
  `/imperialUnits` is on, and chooses ft or m for left / right.
- **Nothing to read: watt meters read 0, the others blank** (the user, 2026-10-16: like Sauce's draft gauge, which
  doesn't say nobody is here). Alone, your spot costs 0 W and you lose 0 W to blocking, so Position, Holding, Pack
  cost and Blocked publish 0. Gap, Left / right and Tuck publish null (shown "-"): for them 0 means something
  (touching the wheel, dead in line, fast enough to tuck). Either way the state still says why (`alone`,
  `settling`, ...) for anyone who wants it; no word is shown for it.
- **Active words for advice** (the user: "back off", not "too close"). Meters that advise (Position, Holding,
  Blocked, Passing, Tuck) say what to do; meters that describe (Pack cost, Gap, Left / right) say what is.
- **Versioning:** `v: 1`. Adding a meter, state or field keeps v1 (displays ignore what they don't know). Renaming
  or removing anything, or changing a unit, makes v2.
- **Privacy:** your own heart rate only; nothing about other riders except what a meter is about (no names, no
  IDs in the object).

## The object

```js
{
  v: 1,
  ts: 1792154400000,          // wall clock ms of this tick (a display blanks after 5 s without one)
  self: true,                 // false = the meters are for a rider you watch (calls only sound for you)
  meters: {
    position: {value: 12, state: 'too-close', level: 'warn'},
    holding:  {value: -8, state: 'holding', level: null},
    ...                       // one entry per meter below, always present (value null when there is none)
  },
  basics: {power: 245, speed: 41.2, draft: 63, cadence: 88, heartrate: 151, grade: -0.012},
  call: {id: 'moveUp', state: 'move', word: 'move up', in: 25, for: null, priority: 80} | null,
}
```

**level**: `null` (fine) | `'warn'` (yellow) | `'alarm'` (red), from the DS's own ranges (today's tile defaults,
below). A display may override them with the rider's own thresholds.

## How it travels

- **To the Grid on the same PC:** a BroadcastChannel (`director-sportif/v1`, ds-data.mjs CHANNEL), instant. It only reaches
  pages in the same browser, so Sauce's windows on the PC.
- **To any other device (v0.103.0):** the DS also puts the object on your own athlete data
  (`rpc.updateAthleteData('self', {dsData})`, ds-data.mjs DS_ATHLETE_KEY), so it rides Sauce's `athlete/self` and your
  `nearby` entry to a page opened from Sauce's web server (a phone on the home Wi-Fi). About 1.5 KB a tick. A display uses
  it only while the channel is silent, and only while its `ts` keeps changing (the PC's clock, so not compared with the
  display's); the DS clears it when its window closes. Recordings leave it out (capture.mjs).

## The meters

Common states, used by every meter with nothing to read: `alone` (no group) · `settling` (just teleported)
· `coasting` (under 30 W in a group; Position also on a fast descent, 45+ km/h and 2%+ down, v0.60.1) · `warming` (filling the window) · `draftless` (you get no draft at all: 0 W on a
wheel for 10 s at 25+ km/h (v0.60.1; not while a burrito is out, estimated gaps count half), a TT bike in a group or a time trial; Position, Holding, Pack cost, Blocked and Passing, and their
calls, plus move up, habits and the finish's wheel calls, v0.40.0) · `no-map` (a road Sauce has no map for, its gaps all
0, until the road is measured from your own riding: the pack meters, Gap and L/R; v0.50.0, word "no map") · `none`
(nothing to show here). No word is shown for them (except `no-map`); the value is 0 (watt meters) or blank (the rest).
Once measured, Gap is `approx` (from the road completion, ~0.3 m off at 5–15 m).

| Meter (key) | Value | Unit | States → word | Level (warn / alarm) |
|---|---|---|---|---|
| Position (`position`) | watts your spot saves short of the ideal spot at your speed (0 = nothing to gain; v0.31.0, was vs the best-placed rider in your group), 10 s | W | `good` stay · `sit-in` sit in (front of the group) · `split` split (v0.75.0, PLAN §34: the bunch leaving you: drawing away over 30 s while you ride under it, a hole opening in a surge, the hole in front of your wheel or the next, or losing the group you rode with; shown when alone too; extra `split: {kind, startWt, fresh}`, the call only while `fresh`) · `gapping` gap (v0.75.0: your wheel gap past the seat and growing; was "gap opening") · `shatter` (the riders ahead split up; no word since v0.75.0) · `leaving` (the riders ahead ride away; v0.75.0, no word) · `dropping` (losing group; a split since v0.75.0, not made) · `too-close` back off · `boxed` drift back (boxed in: to the back, where there's room) · `close-up` close up (gap too big) · `off-back` close up (10 m+ behind the wheel ahead for 3 s: off the back, a spoken gap call; v0.60.0) · `closing` (v0.80.0: close-up or off-back while the Power level says hold, less or coast: you're already closing; no word) · `find-wheel` find a wheel · `unsteady` hold a wheel (less draft than your gap gives: the wheel moving about, or off its line; v0.37.0) · `no-draft` change wheel (the wheel gives no draft) | 7 / 28 W (the field's quartiles in two races) |
| Holding (`holding`) | power beyond what keeping your place needed, 10 s (pair) / 12 s (3+; 20 s before v0.67.0) | W | `hold` hold (within the band) · `easy` easy (over the band: pushing for nothing) · `blocked` ease off (over the band because you're blocked: the same word as Blocked) · `moving-up` moving up (over the band while moving up: the price of the move, not waste) · `drifting` drifting (under the band) | 20 / 40 W |
| Pack cost (`pack`) | watts of Zwift's draft your spot doesn't really give; since v0.68.0 Zwift's box as a draft cut (pack-box.mjs: in line behind a rider, holding or closing, full 1.0–2.25 m center to center, none from 5.25 m; the draft between 8% and 34% of your air drag, v0.69.0: draft beyond one wheel's and a van's boost get through); before v0.68.0 × mass × speed² + a draft discount | W | `box` in a wheel's box · `edge` its edge · `room` room (clear of the box) · `front` front · `group` in the group · `pair` with one (value null). Before v0.67.0 also `tight`, `crowded` and `boxed` (gone) | 25 / 40 W |
| Net draft (`net`, v0.69.0) | the draft you really get: Zwift's draft (a van's boost in it) less Pack cost's box cut, never below 0; a pair too | W | `ok` (no words) | none |
| Contact (`bump`, v0.90.0) | watts lost steering into the rail or a rider (Zwift's red shield), measured; `kj` this ride | W | `none`, `contact` (no words) | none |
| Altitude (`alt`, v0.96.0) | your altitude, Zwift's own | m | `ok` (no words) | none |
| To the top (`totop`, v0.96.0) | meters of climbing left to the top of the climb you're on (altitude.mjs: the "top in N" crest, from your route up to 25 km ahead or Zwift's map); `inM` the road to it; blank off a climb or under 5 m | m | `none`, `climbing` (no words) | none |
| Blocked (`blocked`) | since v0.67.0: the box's watts now, 5 s (pack-box.mjs: in line within about a bike length behind a rider, holding or closing); the state is said BEFORE you reach the box (closing, ≤ 3 s to it, seen 2 ticks) or while pushing into it, once per wheel per 20 s and 30 s apart; `blocked-left` / `blocked-right` no longer occur (the spike watch is gone, docs/PLAN.md §26). Before v0.67.0: watts lost to blocking spikes, 10 s | W | `clear` (no word) · `stepping` (no word, v0.68.1: already moving toward the free side at 0.3 m/s+, so no call) · `step-left` / `step-right` step left / right (held on the wheel in line: the free side, half a meter gets the watts back) · `blocked` ease off (the same with no room to step) · `blocked-left` / `blocked-right` drop back (stuck alongside a rider on that side) | 10 / 30 W |
| Passing (`passing`) | closing speed on the rider (0 with nobody closing) | km/h | `too-slow` go harder (you, closing 1–3 km/h: 3+ goes through; 1–5 / 5+ before v0.67.0) · `go-wide` go wide (you, in line with them) · `drop-back` drop back (you, glued to their wheel) · `rider-left` block left · `rider-right` block right · `none` | — |
| Gap (`gap`) | to your wheel: the rider ahead giving you the most draft (v0.60.1, wheel-pick.mjs: share by gap × a sideways factor, the pack one up to 1.5 m aside while your draft is good, a lone pair's 91 / 66 / 40% otherwise; a rider beside you is none; the wheel you're on kept within 80% of the best), wheel to wheel (center to center less a 1.5 m bike; below 0 = overlapping; null beyond 25 m; v0.51.0) | m | `wheel` (blank) · `beside` beside (none in line) · `no-wheel` no wheel · `no-draft` no draft | level (v0.57.0, ds-data.mjs gapLevel): `alarm` pushing into the wheel (Blocked `blocked` / `step-*`), `good` 3–4 m (v0.68.0, was 2–3.5), `warn` under 2 m or over 6 m (was 1 / 5) |
| Left / right (`side`) | you to the right (+) or left (−) of the wheel | m | `inline` (blank) · `beside` beside · `no-wheel` (blank) | — |
| Tuck (`tuck`) | km/h still needed to tuck (0 when fast enough; blank off a descent) | km/h | words in a race only (v0.51.0): `soon` supertuck in N (gaining speed, tuck speed within 15 s; the word with its seconds is in `tuck.word`, `tuck.inS`) · `stop` coast (fast enough: stop pedaling) · `build` (no word: short of tuck speed, or not a race) · `rest` (no word: fast enough, not a race or not known yet) · `tuck` tuck (in it) · `draft` in draft · `frame` no tuck (TT / MTB, or no draft at all on a wheel: a TT bike whatever the setting) · `none` | — |
| Group (`group`) | riders in your group, you included | riders | — | — |
| CdA (`cda`) | the air drag area the meters use | m² | `model` (bike × your size) · `yours` (your own CdA) · `guessed` (height or weight hidden) | — |
| Position level (`level`, v0.73.0) | `alongM`: you against the best seat behind your wheel (+ = closer, forward; the seat = wheel gap 3 m, in its line, for now); also `sideM` (+ = right of its line), `ring`, `boxed` | m | `inner` (wheel gap 2–4 m, ±0.6 m) · `outer` (still drafting: overlap to the danger line 8.5 m, ±0.8 m, ±1.6 m level with the seat) · `outside` · `free` (v0.74.1: no wheel, nothing to lose: `ring` inner on your line, the seat a bend's inside when it pays; also `free: true`) · `no-wheel`; no words (a silent tile); `bend: true` while the seat is a bend's inside (bendCue, held through the bend); v0.75.0: `split: {kind, rateMps}` while the bunch leaves you (the seat = the back of the bunch ahead), `tone` (the dot's color from the Power level: `hold` · `more` · `jump` · `ease`) | `alarm` while boxed (pack-box share ≥ 0.5), `good` in the inner ring |
| Power level (`powerLevel`, v0.73.0) | `diffW`: the power that brings you to the seat, minus yours, to 10 W (0 under the 20 W noise); `targetW` for research only (a display never shows it) | W | `ok` (no word) · `jump` jump (over the jump line: the higher of 50% of Pmax and FTP) · `coast` coast (0 W) · `no-wheel`; v0.75.0: while split the target is the bunch (never under your power, no `coast`), shown alone too | none |
