<!-- Director Sportif — a Sauce for Zwift mod. Copyright (C) 2026 Paul Curtis. SPDX-License-Identifier: GPL-3.0-or-later -->
# Director Sportif

A [Sauce for Zwift](https://www.sauce.llc) mod: a director sportif in your ear. It reads the pack, the road and the race
from Sauce and tells you, in a word or two, what to do now. Its meters show on a display you lay out yourself.

## Two windows (open both)

- **Director Sportif**: the director, the part that thinks. It reads Sauce's data, works out the meters and makes the
  calls. It's one line: **what to do now** (the call and each meter's advice in one place, yellow or red when
  urgent), then the **Record** button ("● 12:03" while recording) and **Mark**. In the start pen the text takes turns
  showing the event, the race card, OBS and your bike. **Keep it open
  while you ride** (it can sit behind Zwift): close it and the meters and calls stop. Its gear holds your bike, CdA,
  FTP and FRC, how each call reaches you, your race card plan, recording and OBS.
- **Director Sportif — Grid**: the display. The slots, sizes and yellow / red thresholds you set with its gear. It
  computes nothing: it shows what the Director Sportif window publishes (described in [`docs/DS-DATA.md`](docs/DS-DATA.md);
  any window of the mod can listen on the same channel).

## The meters

Each shows a number, and a word under it when there's something to do ("back off", "ease off", "block left").

- **Position**: what your spot in the group costs you in watts, against the best spot at your speed (2.5–4.5 m between wheels on a
  fast descent, not on the wheel). Blank behind a rider who gives no draft (a hand cycle): "change wheel".
- **Holding**: watts beyond what keeping your place needs, over 10–12 s. Its word follows the cause: "ease off" when
  you're pushing into the wheel with no room beside, "moving up" while you move up, "easy" otherwise.
- **Pack cost**: the draft Zwift shows you but keeps back: the wheel's box (right behind the rider ahead, holding their
  speed or closing: "box"), about 60–70 W at 40 km/h on the wheel, fading out by a 3.5 m Wheel gap. Only the wheel's
  own draft is cut: the extra from riders further ahead and a van get through.
- **Net draft**: the draft you really get, Zwift's draft less the Pack cost (van included). Off the wheel it matches
  Sauce's draft; tucked in close behind one rider it's about a quarter of it.
- **Blocked**: the watts the wheel's box takes from you now; its word comes a few seconds before you reach the box, so
  you can ease off or step out of its line first.
- **Passing**: the closing speed when you creep up on a rider at the speed that gets you held (1–3 km/h; 3+ goes
  through), or one creeps up on you.
- **Wheel gap**, **L/R**: to your wheel, the rider ahead giving you draft (in line, or a little to the side; the nearest when
  several give about the same). Wheel gap is wheel to wheel; below 0 your wheels overlap, and Zwift cuts your draft for it.
- **Tuck**: the speed still needed for a supertuck; **Tuck drag**: your drag in the tuck against coasting.
- **Surface**: the watts the road under you costs your tires beyond pavement (wood, dirt, cobbles…). Some roads Zwift's map
  calls dirt roll as pavement; the director learns those from your own power and remembers them between rides.
- **FRC**: your reserve above FTP, from your power ("low", "empty").
- **Contact**: lit while you steer into a rider or the road edge without moving across (Zwift's red shield), with the
  watts it costs you (measured against your own riding a moment before) and the total for the ride.
- **Altitude**: Zwift's altitude where you are. **To the top**: the meters of climbing left to the top of the climb
  you're on, and the road to it under the number. A short flat bit on the way up isn't the top. Blank off a climb.
- **Position level** (a drawing, never spoken): where to go and how hard to pedal. You are the mark in the middle; steer
  to the dot, the best seat behind your wheel (wheel gap 3–4 m, in its line). Forward is up: dot up, move up; dot left,
  move left; when the seat is off the tile the dot waits at that edge. The ring lights up when you are there: do
  nothing. The dot's color and the number under it are the power: white and no number, hold; orange, add (+30);
  blue, take off (−40); "jump" when the gap grows too far to close steadily, "coast" to drift back. Gray with no
  wheel. It keeps its wheel for 3 s while that still gives half the best draft, so it doesn't jump with every wheel
  change. When the bunch is leaving you (a split, races only) the seat becomes the back of the bunch, so the dot jumps
  to the top. "Jump" starts at a share of your max power (settings, You tab: Jump over, 50%; never under your FTP).
- **Draft bar** (a drawing): your net draft against the most you could get at your size and speed, as a bar filled from the
  middle out. Lay it over Zwift's blue draft bar to see how much of Zwift's draft you really keep. Shown on a TT bike
  too (a team time trial's draft).
- **Power level** (a drawing): the same power on its own, as a tube: the dot up for more power, down for less, with
  the number under it.
- **Director**: the one call to act on now. Plus a word slot per meter, and power, speed, draft, cadence, heart rate
  and grade.

Watt meters read 0 with nothing to read (alone); distance meters go blank.

## The calls

Each kind reaches you the way you pick in the settings: a chime (its own sound), your computer's voice, or both; the
windows always show it. Times are in seconds, never meters.

- **The pack**: "go harder", "drop back" (your pass), "block left" / "block right" (in a race, a rider creeping up beside you),
  "ease off"
  (about to enter the wheel's box with no room beside; with room, nothing: stepping out saves about 0.1% of a race).
- **Climbs**: "climb in 90", "move up" 60–45 s before it, "hold spot" or "stay in line"; "steep in 20 for 30",
  "over top in 15". From your route: it works alone, from the start.
- **The finish**: "top ten in 120", "get a wheel", "last wheel, be ready", "jump in 20", "you can go", "dig in" (a rider
  closing fast), "keep going"; power-ups by Zwift's names ("VAN in 25", "AERO now"): advice only, never fired for you. A feather you
  hold gets its own call before a climb: "FEATHER in 20", then "FEATHER now" at the steepest part. An anvil you hold gets one before a
  descent: "ANVIL in 20", then "ANVIL now" where 15 seconds of it drop you the most (the top of the steepest, fastest part; it does
  nothing on the flat). How the anvil works: caffecter.com/anvil.html.
- **The race card** for the route you're racing: "sprint in 70", "sprint line in 25", "use VAN in 35", your notes.
- **Segment cards**: from a card with a plan ([caffecter.com](https://www.caffecter.com/members/segment.html), members' beta), "go in 10", then the plan's own words at each effort ("go, 730", "empty it"). In an event on the card's route, when you contest the segment, and in a free ride on any route that reaches it: there each pass records itself as a short file (setting Record segment passes), and a U-turn card calls the turn. Set your lead times on the Calls tab: about 1.5 s to react, plus how long your U-turn button takes. Hear the voice later than the window shows a call (earbuds, a mixer, Bluetooth)? Set **Audio delay** on the Calls tab (1 for a second; negative, say -0.5, if the spoken numbers come out too low): spoken countdowns then say the number you'll have when you hear it. A standing-start card says "stop" at its spot; wait there (brakes on) and it says "go" when the riders coming up behind will meet you at the banner, or "wait" with nobody coming. Advice only: the turn and the jump are yours.
- **The road**: "dirt in 15 for 40"; in a race, "supertuck in 6" while you gain speed and "coast" when you're fast enough to supertuck; bends: "left in 6" (be on the left by the bend, 6 s on) when the
  inside is open and moving over gains ground after the draft it costs (alone too, and in the finish), nothing when you're on the
  inside already; each bend its own call, so two bends the same way are both said.
- **Gap and split**: "gap" is you and your wheel (your wheel gap past the best seat and growing: close it). "Split" is
  the bunch leaving you: drawing away over half a minute while you ride under their power (a climb where it looks
  fine), or a hole opening in a surge with the riders beyond it going faster. In races only, said once per split; the Position level
  shows it after. While it's on: no "back off" or "coast", and the Power level asks for what keeps you with the bunch.
- **Which calls you hear** is yours, call by call, on the Calls tab (a chime, the voice, both or neither). A fresh install
  doesn't speak "ease off", "drop back" or being passed: they stay on screen, and the Wheel gap tile
  turns red when you push into the wheel ahead (green in the good seat, 3–4 m; yellow under 2 m or past 6 m).
  While you move up through the group (1 km/h or more faster than it), the director never says "ease off" or "drop back".
  Bends have their own timing: turn them on and you hear every one.
- **Did it work?** After "block left / right" and "ease off" the word turns green with a high chime when it worked, magenta with a low chime when it did not. "Worked" means clear of the wheel (ease off), or the rider now in line behind you (block). You only get an answer if you tried: steered the way it said, or for ease off lowered your power. Turn the chime off in the Calls tab.
- **One way at a time:** the line never sends you forward and back at once. The call goes first, then the meters in order, and a word pulling the other way stays off the line.
- **Habits**, now and then: "use edge", "sit in", "get in line", "ease off", "give room" (under a meter off the wheel).

On a bike that gets no draft (a TT bike in a group ride, or any bike in a time trial) the pack calls go quiet by
themselves after 20 s on a wheel with no draft: no "gap" or "drop back" for a draft you don't get.

**Time trials and races of truth** (a time trial, a race with drafting off, or you on a TT bike): no sprint coaching;
AERO is called for the fastest 15 seconds before the next arch or the line ("AERO in 40", "AERO now"), and you hear
"2 minutes", "1 minute" and "30 seconds to go".

## The start pen

- **Reminders** (settings, Reminders tab; all off until you tick them): bike, wheels, race card, heart rate, jersey and
  up to 8 of your own. Each time you enter the pen they're asked in turn ("bike: Tron, Zipp 858?") and you answer with
  the Yes button. Answered them all in an earlier pen entry of the same event? "Yes to all".
- **Start calls**: "start in 10 seconds" (Calls tab, Start call; 0 turns it off) and "ramp up power" at 5 seconds, on
  Zwift's own countdown.
- **Pen test** (Reminders tab): makes it look as if you're in a start pen, with the start in 2 minutes, so you can check
  your reminders, the start calls, recording and OBS before a race. It "races" 30 seconds and then leaves the event; the
  recording is never sent anywhere.

## Install

1. Install [Sauce for Zwift](https://www.sauce.llc).
2. Download `director-sportif-<version>.zip` from the [releases](../../releases/latest) and unzip it into your
   `Documents\SauceMods` folder (create it if it isn't there; with OneDrive, the Documents folder OneDrive keeps).
3. Quit Sauce fully (from the tray) and start it again.

## Help

- **The guide**: install, every call and meter, the Grid, recording, race cards and OBS, at
  [caffecter.com/guide.html](https://www.caffecter.com/guide.html).
- **Something not working?** [Troubleshooting](https://www.caffecter.com/guide/troubleshooting.html) first, then
  [tell us](https://www.caffecter.com/contact.html).
- **What's new**: every release, and every change to the Zwift model behind the numbers, newest first, at
  [caffecter.com/news.html](https://www.caffecter.com/news.html).

## Use

Settings ▸ Mods in Sauce: enable Director Sportif, then open **Director Sportif** and **Director Sportif — Grid**.
Right-click a window to show its title bar; the gear opens its settings. A manifest change (a new version) needs a full
Sauce quit.

### First setup (two minutes)

1. **Choose how you hear the calls.** Out of the box the main calls are spoken (the gap, your pass, blocked, move
   up, steep, the finish, power-ups, race card, surfaces) and a few kinds chime. Director Sportif's gear ▸ **Calls**:
   tick **Voice** and / or **Chime** per kind. Bends and habits are off to start with; a chime alone suits being
   passed. Some calls are for races only (block left / right, supertuck); tick **Practice race** to hear them on
   group rides and free rides too, to practice (the window says "practice race" while it's on). On a free ride
   with a route, the end of the route (each lap) is the finish line for the finish calls. Tick **Bridge button** for a
   **Bridge** button in the window: press it when you want to go across to the riders up the road, and the director
   says when and where it costs you the least FRC (a climb ahead is cheap, a descent dear), the watts to hold on the
   way, and "made it" (the button turns itself off). Tick **Swap button** for a **Swap** button, to practice a bike
   swap (or coach a real one): press it and the director says "coast to a stop", "swap now" once you've stopped (press
   your own swap key then), and "go go go" after **Swap: go after** seconds. At "go" it switches its bike to **Swap
   to** (and **Swap wheels**), so the meters use the right drag, and the next swap goes back. With OBS connected and
   not already recording, the press starts OBS recording and it stops 10 s after "go". Your own key does the swap:
   nothing is sent to Zwift. Swap with a **Stream Deck** key (no stop needed in a free ride)? Add one step to its
   multi-action: a web request (a plugin that sends GET requests, such as API Ninja; Stream Deck's own Website action
   opens a browser tab) to `http://localhost:1080/api/rpc/v2/updateAthleteData/InNlbGYi/eyJkc1N3YXAiOjJ9` (for your
   other swap key, `eyJkc1N3YXAiOjN9` at the end). Sauce's web server must be on (its default port, 1080). Each press
   switches the director's bike the same way, so the meters keep the right drag.
2. **Tell it about you.** Gear ▸ **You**: your **bike** and **wheels** (Sauce doesn't say which you ride: the meters
   use them for your drag), and your **FTP** and **FRC** (for the FRC meter and the finish calls; left blank, your
   Zwift profile's FTP and 15 kJ).
3. **Lay out the Grid.** It starts with Position, Pack cost, Blocked, Wheel gap and L/R, numbers only (the words are on the
   Director Sportif window). Its gear adds, removes and orders slots, shows a meter's word under it if you want it
   there, and sets the yellow / red ranges. Place it over Zwift, or capture it in OBS.

Then ride: the meters fill once you're in a group, and the Grid says "waiting for the Director Sportif window" whenever
that window is closed.

## Recording

Record (or record every event, or all the time) saves your ride to your Downloads folder as
`ds-capture-<date>.ndjson.gz`: you in full, other riders as positions, draft, power, weight and height under random
ids, never their names, Zwift ids, heart rate or FTP. What's in it and the format: [`docs/RECORDING.md`](docs/RECORDING.md). The file stays on your
computer unless you take it somewhere, for example to [caffecter.com](https://caffecter.com/report.html) for a ride report.

With **Record every event** on, each event gets its own file, even when you pressed Record in the warm-up: that file
ends when the event's own starts (5 minutes before the start). A recording you start in an event runs until you stop it.
No file is saved (no save window) from the start pen to the finish: files that end in between are kept safe and saved
once you finish or leave the event.

Watching a race without riding (a broadcaster's PC)? The recording notes the watched rider's place in the event too, so
a ride report can match it to that rider's own file.

## Burritos

In a race where everyone gets a burrito (it takes the draft from the riders in a cone behind whoever fires it, for
20 s), the Director Sportif sees each one fired: "burrito, move over" when one goes off just ahead of you, and "burritos
done" once nearly everyone has used theirs. The Grid's **Burritos** field counts the riders ahead of you who still hold
one: near the front, fewer of them can catch you. The cone is short (measured over 45 burritos in a race): from 1 to
8.5 m behind the rider who fired it, and a quarter of that distance to either side (±0.5 m at 2 m back, ±2 m at 8 m).
Riding a lane to the side of the wheel, or 9 m or more back, keeps your draft.

## Teammate heart rate

Some races disqualify a rider with no heart rate, or halve their points. In a race, the Director Sportif checks
you and the riders in your race who carry your team tag (the "(Dinos)" or "[Dinos]" in a Zwift name): one with no
heart rate for 20 s gets a call, "Nick: no heart rate", in the pen (time to pair a strap) or in the race, and a red
banner in the Director Sportif window that stays until you press **I know Nick has no HR**. Until you do, the call
comes again every 2 minutes. Once you have, a teammate is done for the event: you tell them, the rest is up to them. Your
own warning comes back only if your heart rate returns and then drops out again, until you have pressed **I know**
three times. A heart rate back gets one call, unless you already acknowledged that rider. Only whether a signal is there is read; nothing about it is kept, and the recording has no names.
Turn it off in the Calls tab (Teammate HR).

## Race cards

A race card is the course of one race, written down: where the scored sprints and KOMs are, the climbs, the arches
and which power-up each gives, the finish. With a card, the director calls what's coming on that course: "sprint in
70", "sprint line in 25", "use VAN in 35", "position only", your own notes. Without one, it still calls the road it
can see (climbs, surfaces), just not the race's own segments.

**Included:** the Zwift Racing League 2026/27 Round 1 races, weeks 3–6 (Urumaze, Figure 8 Reverse TTT, Green to
Screen, Spiral Summit), from Zwift Insider's race guides. New cards come with new releases.

**Using one:** nothing to do on race day. In an event, the Director Sportif window picks the card for the route
you're on by itself (a card only speaks on its own route, since its distances are race distances on that route). In
the pen, the Director Sportif window shows which card it's using ("card: …", or "no race card").

**Your plan** (the gear ▸ **Race card** tab): pick a card, then for each item:

- a scored sprint or KOM: **contest** (called as a sprint, with "ease off" once your place is safe), **position**
  (be up there, no sprint), or **skip** (called as "skip it");
- an arch that gives a power-up: **use** or **keep** the one you hold;
- a **note**, said shortly before you get there ("sit in, the KOM matters more").

Your plan is saved on this computer only; the cards themselves hold only course facts. The title card and the
YouTube chapters (OBS, below) use the card too.

**A card for any race:** make one at [caffecter.com/race-card.html](https://www.caffecter.com/race-card.html) (pick the
route and laps; every sprint, KOM, climb and arch comes at its race km; add which segments score and what each arch
gives), then in the **Race card** tab press **Import a card** and pick the file. Imported cards are used like the
included ones; **Remove** takes one out again.

**Writing a card by hand:** a card is a JSON file (the included ones are in `pages/src/engine/race-cards/`) with an
`id`, a `name`, the `route` (Zwift's exact route name: the card only speaks on that route) and `items`. Each item
has `km` (race distance from the start), `kind` (`sprint`, `kom`, `climb`, `arch` or `finish`), `name`, and where it
applies `lengthKm`, `grade`, `scored` and `gives` (the power-up an arch gives). The included cards are the examples.
Keep a card to course facts.

## OBS (if you record or stream your races)

**Why:** the Director Sportif knows when the race starts and ends, so it can run OBS for you:

- **Never miss the start.** OBS starts recording with the race and stops after it: no clicking OBS in the pen, no
  three-hour file because you forgot to stop it. A recording you started yourself is never stopped.
- **YouTube chapters, ready to paste.** When OBS stops, a `ds-video-<time>-youtube-chapters.txt` lands in your
  Downloads: the start, each climb and sprint from the race card, 1.5 km to go, your jump, the finish, timed to
  your video.
- **A title card.** The video can open on a card (the event, the course, your plan) for 10–30 s in its own OBS scene,
  then cut back to your scene.
- **Moments in your video.** Your ride recording notes when OBS started recording or streaming, so a moment in the
  ride (your sprint, a move up) can be found at the right second of your video.

**Set up** (OBS 28 or newer has what's needed built in):

1. In OBS: **Tools ▸ WebSocket Server Settings**: tick **Enable WebSocket server**, keep port 4455, and set a password.
   **Show Connect Info** shows the address and password.
2. In the Director Sportif window's settings (the gear), **OBS** tab: tick **Connect to OBS**, then fill in the
   address (`ws://127.0.0.1:4455` when OBS runs on the same computer) and the password. The password stays in the
   window's settings on your computer.
3. Tick **Record OBS with the race** and pick a **Title card** length (or none). The title card needs Sauce's web
   server on (Sauce's settings); its OBS scene and source are made the first time.
4. Press **Rehearse** (outside an event, with OBS not recording): the window shows the title card, starts OBS, records
   90 s and stops, and saves the chapters file. Check the video before race day.

OBS can be closed or started later: the Director Sportif retries every 30 s and a missing OBS never breaks a ride.

**On stream:** capture the **Director Sportif — Grid** window in OBS (its window title never changes, so a window
capture keeps finding it). With two Grids open, give each its own **Window name** in its Look settings (e.g. "DS Grid
2"): OBS tells windows apart by title. For a clean overlay, turn on **Solid background** in the Grid's Look settings and key out
the color.

## Develop

- `npm test` runs the headless tests (meter engine, data object, calls, the Grid's slots, route and race cards).
- `npm run dev-link` installs this folder into SauceMods as a junction. Changes need a window reopen; a manifest
  change needs a full Sauce quit.
- `npm run build` writes a release copy to `dist/`; `npm run release` also zips it (`dist/director-sportif-<version>.zip`).

The meters in `pages/src/engine/` come from measured Zwift pack physics. Pack cost is Zwift's box rule and a crowd cost
(`engine/pack-box.mjs`, `engine/pack-cost.mjs`), both measured on race recordings; the draft-by-gap curve
(`engine/gap-curve.mjs`) is a crude table shaped by your place in the group.

## License

GPL-3.0-or-later. See `LICENSE`.
