# Hand-over for the next AI assistant

You are an AI assistant picking up **Cold Wake**, a 3D browser game, on behalf of a new person. The project's
first owner built the opening and the first level with an AI, and is now passing the project to a friend who
will make the further levels with you. This file tells you what exists, how it is put together, and what the
owner asked you to do. `README.md` is the short human-facing version.

---

## 0. Version 0.2 is under way (read this first)

### State on the evening of 29 November 2026 (the jam's build day): read this before anything below

Much of what follows in this file describes the game as it was on 28 November. What is true now:

- **The story as played:** Parts 1 to 6 (three chapters), then a short boarding scene, then Part 9, "The Flare",
  shown as Chapter Four. `src/main.js` registers `level1` to `level7` (not 8) and `level9`. `level7` is
  registered ONLY as the boarding scene: `Level7State` always starts `Level7Boat` at its `board` beat and hands
  on to `level9` through `onNextPart`. The rest of `Level7Boat.js` and all of `Level8Sea.js` are unplayed.
  `CHAPTERS[3]` in `src/config.js` is marked `hidden`; `CHAPTERS[4]` (The Flare) starts at `level7`.
- **Part 5 is `src/level/Level5Boat.js`** (the wardrobe boat), not the swim (`Level5Dive.js`, retired) or the
  fire (`Level5Fire.js`, retired). It carries the jam's special mechanism, the Domino Protocol: see the README
  and the `DOMINO` block of `src/level/script5.js`; the set's side of it is `src/world/drowned/Machinery.js`
  (`set.wtDoor`, `set.pump`, `set.junction`).
- **Part 9 is `src/level/Level9Flare.js`** with its set in `src/world/iceshelf/`. Its story is the owner's new
  one (Ward and Tom arrive in the lifeboat), not the one in section 5 of docs/story.md.
- **Figures** (`src/characters/Humanoid.js`) now have `setExpression(name, amount)`, `setTalking(on)` and a
  `setShiver(k)` that reads at game distance, all applied before the limbs are solved so a gripping hand stays
  on its hold.
- **The score** follows each level's `beat` and `phase` through `src/audio/scenes.js` (`audio.setContext`,
  called from `PartBase._beginFrame`).
- **Tests:** `node tools/smoke.mjs` (level7 and level8 are parked); browser flows `node tools/e2e.mjs --only
  title,profile,level,corridor,lift,stairs,deck,wireless,flare`. The `boat` and `sea` flows belong to the cut
  parts. Several checks wait on real timers and fail on a heavily loaded machine: rerun a failure alone first.
- **The owner's rules grew today** (their words are in docs/story.md section 8 and at the top of that file):
  water must look real; no human figures in water as dressing; a hurt person shows it in face and body; a film
  action scene when a task is completed; every climb with both legs; continuity of water from room to room.
- **Known rough edges at the cut-off:** the wardrobe heave's hand contact in Part 5; the lowering of the boat in
  the boarding scene; The Flare's ice and several of its cameras; nobody has listened to the new score.
- **Git:** the repository is `https://github.com/sachinsree47/Cold-Wake` (branch `main`).

The game is being rebuilt to the change brief `cold-wake-v0.2-brief.md` (a 58 s film and five chapters, era
1958, hero surname Ward). **The sections below still describe v0.1.0 in places**; this list is what has changed
so far. Work packages WP0 to WP9 of the brief are done; chapter 2 (WP13) is being built next, at the owner's
request, ahead of the brief's order.

**The owner has changed the brief in places. Their word wins. Standing decisions (14 November 2026):**

- **The water never stops rising** (chapter 1, and the rule for later chapters unless they say otherwise). It is
  over the knee when the hero wakes (0.5 m), climbs steadily from the first second of control, jumps at the
  porthole and at each stage of the door, and goes on until the cabin is full. Too slow and the hero drowns.
  This replaces the brief's "the water waits for the player" and its stall rule (`level/script.js` WATER,
  `level/WaterDirector.js`).
- **Drowning restarts the chapter** from the waking. Chapter 1 has no checkpoint.
- **No suitcase to jump in chapter 1.** Nothing a hero could jump shows above water that deep, so the barrier is
  gone and the jump is first used in chapter 2. The jump itself (Space) is unchanged.
- **The waking is a fright, not a getting-up**: shaking, feet into the water and snatched back, then standing in
  it with both hands to the head ("What's happening?!") (`characters/clips.js` WAKE_KEYS, `level/IntroCutscene.js`).
- **Subtitles follow the voice**: a line's text goes up when it starts being spoken and comes down when the voice
  has finished (`ui/UI.js` showSubtitle, `audio/voice.js` onStart / onEnd). Lines are spoken in order, none skipped.
- **Voices**: the owner found the first voices "totally AI generated" and the woman's "a girl's". The casting is
  now a deep rough man, a bold grown woman, a warm unhurried narrator (pitch and pace in `audio/voice.js` CAST),
  and the far better "Natural" voices are used wherever the browser has them (Microsoft Edge does). These are
  still the computer's own voices. Real human voices would need recorded audio files, which breaks the
  no-asset-files rule: that is the owner's decision to make and has been put to them.
- **Avatars**: the owner rejected the first woman (short hair, "looks like a man") and both faces. Reworked:
  long hair for the woman, structured faces for both. The "Who are you?" cards were redesigned too. They then
  said "the avatar is still not good": second pass on the faces (larger, livelier eyes; no painted stripe down
  the nose; softer cheeks; fuller lips; a narrower jaw for her; oval ears) and tighter, softer-lit card
  portraits. Not yet seen by the owner.
- **Nothing trembles during play.** The shaking belongs to the waking only: it dies away before control is
  handed over and never comes back (`Level1Cabin._shiver / _shiverTo`). The owner: "stop that trembling after
  the reaction."
- **The waking begins through the hero's eyes** (the owner's idea): eyelids that flutter half open, out of
  focus, at each sound from the door, snap open at the lurch, the view rising as the hero sits up; only then,
  on a blink, the cabin from outside (`level/IntroCutscene.js` LIDS / LOOK, `ui` setEyes, `Humanoid.setFirstPerson`).
- **The collision must look like a collision.** The owner: "you see the ship is into the iceberg". The berg used
  to be built with a cliff overhanging the ship by up to 6 m while only its WATERLINE was kept off the plating, so
  above the water the ice cut 7 m into the hull and stood on the forecastle. Now the ship-facing half of the berg
  leans back behind its own waterline (`world/seascape/Iceberg.js` leanBack, FACE_LEAN), and
  `tools/smoke/film.mjs` checks every ice vertex against the hull form for the whole film. Judge the collision
  from stills taken at NORMAL speed (`.shots/steps/wp6b-impact.json`): at `speed=0.01` the spray, sparks and
  falling ice are not there.
- **Objects must behave logically with the water** (the owner, after playing chapter 2: "the objects interaction
  has to be logical"). The rule for every later chapter: when the water changes what a thing would do, the game
  must show that, never ignore it. In chapter 2:
  a case on the floor blocks and is jumped, a case afloat is shoved along and swung aside by the hero, who is
  held back while doing it (`Level2Corridor._updateLuggage`, `PlayerController.drag`) - it is never walked
  through; the surge at the stairs brings the sea up once, not at every failed try; the lunge is W and F DOWN
  together (holding W and pressing F counts); the climb scene follows the depth (in deep water the tally is not
  read out and the hero hauls out from the surface, filmed from the landing); a steam pipe under water vents
  nothing; the steward is not shown if the water has reached the foot of the stairs; a full corridor is full to
  the ceiling everywhere (`WATER2.full`), so nobody floats for ever in it.
- **The walk must be smooth.** Knee-deep water used to flip the hero between the walk and an exaggerated
  crouching wade. Now the walk itself grows heavier with the depth (`Humanoid.setWade`, `clips.js` walkIn), the
  deep-water gait takes over only above mid-thigh (`PLAYER.wadeDepth` 0.72) in a slow cross-fade that keeps the
  feet in step, and the wade is an upright balance, not a crouch.

**The owner reshaped the game on 18 November 2026 (this replaces the brief's five chapters):**

- **Five chapters of PARTS.** What the brief calls a chapter is now a part; a chapter is two parts played
  straight through (the last has one), with the results screen after the chapter's last part only. Ten minutes
  of play or more, "more story, more actions". The whole story, with every key, is in `docs/story.md`: read it
  before building a part. In `config.js`: `PARTS` (1..9, states `level1`..`level9`), `CHAPTERS` (five, each
  with its `parts` and the state of its first part), `partInfo(n)`.

  | Chapter | Parts | States | Built |
  |---|---|---|---|
  | 1 The Cabin | 1 The Cabin, 2 The Flooded Corridor | `level1`, `level2` | yes |
  | 2 Someone Inside | 3 The Lift, 4 The Waterfall | `level3`, `level4` | yes (27 Nov 2026) |
  | 3 The Message | 5 The Drowned Deck, 6 The Wireless Room | `level5`, `level6` | yes (rebuilt 28 Nov 2026) |
  | 4 The Last Boat | 7 The Last Boat, 8 Cold Water | `level7`, `level8` | no |
  | 5 The Flare | 9 The Flare | `level9` | no |

  How a part hands over: the level's `onNextPart` (set by its state when the next part's state is registered)
  is called from `_complete()` instead of showing results; the next state is entered with `{ carry: true }`
  (no chapter card). `core/progress.js`: `beginPart(chapter, first)`, `recordPart(chapter, part, figures)`
  returns the chapter's total so far, which the last part shows.
- **Subtitles only: no voices.** "The narrator is not going to say anything. There is only going to be subtitle
  of the dialogues and the narrator." The speech code is still there but off (`DEBUG.voice`, `?voice=1` turns
  it on; two e2e flows use it). Do not turn it back on by default. Everything above about voices is history.
- **Tom**, a boy of nine, follows the hero from Part 3 to Part 7 and carries the only light in dark places.
- **"Make the graphics good and also make the movements logical"** (27 Nov 2026) is the standing bar for every
  new part: look at stills of every beat before calling it done.

**THE MIDDLE OF THE GAME IS BEING REWRITTEN (28 November 2026). READ THIS BEFORE THE NOTES BELOW IT.**

The owner played the Chapters 2 and 3 described below and rejected them: over in two minutes each; "we're using
only buttons like A, S, D, W, Shift and F"; the Part 5 smoke clock could not be beaten in ten tries; Tom's head
too big; the stair water "not even looking like water running down"; Tom saved "by words" with no hand on him;
a dry hall under a pouring staircase; and "the fire putting out while a ship is drowning is not even logical".
They approved a new storyline for Chapters 2, 3 and 4 (`docs/story.md` has it in full; Chapters 1 and 5 are
unchanged) and said "Yes, build it", a chapter at a time, playing each before the next is begun.

- **What is new in the code (all of it for the rewrite):**
  - **The mouse is a hand.** `core/Input.js`: `input.pointer { x, y, down, pressed, released, dx, dy }`,
    `setPointerMode('aim' | 'look')` (in 'aim' the left button belongs to a task and no longer turns the camera),
    `simulatePointer(x, y, down)` for tests. A task snapshot carries `down.M / pressed.M` and three analogue
    values the LEVEL sets from the picture: `pick`, `aim`, `pull` (`tasks/Task.js`).
  - **Five hand tasks** (`src/tasks/`, tests in `tools/smoke/tasks-ch2.mjs`): `ReachTask` (click the next hold),
    `StrikeTask` (hold to wind up, let go on the mark), `GripTask` (take hold, haul by stroking the mouse, never
    let go), `CueTask` (a ride: one answer to each thing that comes), `SwingTask` (catch, pump, let go).
  - **The hand's HUD** (`ui/aim.js`): `ui.setCursor`, `ui.setSpots`, `ui.setRing`.
  - `PartBase`: `_hand(on)`, `_project(x, y, z)`, `_pointerAt(x, y, z, radiusPx)`.
  - `Humanoid` (being extended by a background builder): `setHandTarget / setFootTarget` (world-space IK),
    `mount(name)`, `setArmPose(name)`, and about twenty-five new clips (ladder, kneelReach, axeReady, hang ...).
- **Chapter 2 as rewritten (finished and tested on 28 Nov; the owner has not played it yet):**
  `level/script3.js` + `Level3Lift.js` ("The Lift Shaft") and `level/script4.js` + `Level4Stairs.js` ("The
  Waterfall"); Node playthroughs `tools/smoke/level3.mjs` (124 checks) and `level4.mjs` (103); browser flows
  `node tools/e2e.mjs --only lift` and `--only stairs`, which play both parts with a REAL mouse and keys and
  write a still of every beat (`--out dir`). The sets: `world/lobby/**` (the deep shaft: its header is the
  contract), `world/stair/**` (flooded hall, `Floaters`, `Flight2` that breaks, `chandeliers.swinger`, `Vista`,
  the water rewritten in `StairWater.js` / `StairPool.js` / `water/`), `world/props/Parrot.js`, `FireAxe.js`.
  - **In the shaft the hero is not walked by the PlayerController.** The level places the figure itself
    (`_rig`), drives hands and feet with `setHandTarget` / `setFootTarget`, and uses its own camera (`_side`).
    Back in the lobby it calls `_unrig`.
  - **The shaft is too small to put a camera in.** Every position inside it has a wall, the hoist ropes, the
    guide rail or the falling water in front of the lens (four were tried). The pictures that work are from
    OUTSIDE the well's bow wall, which is see-through from outside: level with the climber for the ladder; high
    and well to starboard (`z = halfZ + depth + 0.3`) for the roof, so the sight lines pass to starboard of the
    ladder and the guide rail; beside the rail for the brake.
  - **Tom on the hero:** his figure is parented to `hero.mount('shoulders')` or `mount('back')` and plays
    `rideShoulders` / `piggyback`; the hero's arms are laid over any gait with `setArmPose`. Held by the wrist:
    his clip `dangle` has its origin at his own right wrist, which the level puts at the hero's
    `mount('handR')`. Against the hip: `hugSide` at `HUG` (exported from `characters/clips.js`) in the frame of
    a hero playing `holdChild` or `gripReach`.
  - **The swing's numbers are in `script4.js` SWING, not in `STAIRCASE.swing`** (whose `landDeg: 45` the set was
    checked against but which a hanging body cannot use: the far steps rise faster than the ring). The hero
    catches the ring at -12 degrees standing on the near lip, pumps to 22, and comes down on hands and knees on
    the far steps.
  - **Fair clocks:** the car fills in about 270 s (Part 3) and the hall goes over the hero's head in about 140 s
    of wading (Part 4); both tests assert the range. Tune clocks against a slow player, never a fast one.
- **Two tests are parked:** `tools/smoke/level7.mjs` and `level8.mjs` (the first Chapter 4 levels, never run to
  the end; one of them loops for ever against the finished sets). `node tools/smoke.mjs` with no names leaves
  them out (`PARKED` in `tools/smoke.mjs`); name them to run them. Take them out of `PARKED` when Chapter 4 is
  rebuilt. The browser flows `boat` and `sea` in `tools/e2e.mjs` are for the same unregistered levels: run the
  others with `--only title,profile,level,drown,sound,corridor,lift,stairs,dive,wireless,film`.
- **Chapter 3 as rewritten (finished and tested on 28 Nov; the owner has not played it yet):**
  `level/script5.js` + `Level5Dive.js` ("The Drowned Deck") and `level/script6.js` + `Level6Wireless.js` ("The
  Wireless Room", with the roof); Node playthroughs `tools/smoke/level5.mjs` (123 checks) and `level6.mjs` (154);
  browser flows `node tools/e2e.mjs --only dive,wireless` (real mouse and keys, a still of every beat). The
  sets: `world/drowned/**` (header of `DrownedDeck.js` is the contract) and `world/wireless/**` (room: hatch,
  skylight, flood; `WirelessRoof.js`: the roof, the ship, the night, the wire, the mast). `Level5Fire.js` and
  `world/galley/**` are the rejected fire: nothing imports them any more (`tools/smoke/galley.mjs` still tests
  the old set).
  - **New shared pieces:** `level/Diver.js` (a swimmer: W A S D relative to the camera like walking, Space up,
    Shift down, a lifebelt's lift; the level tells it where there is air with `airAt`; it gives the chase camera
    a `proxy` to follow); `tasks/FuseTask.js` (click switches of a board; wrong ones spring back, `stay` ones
    do not), `tasks/TurnTask.js` (hold the button and circle: the level feeds the cursor's angle in `snap.turn`),
    `GripTask.loose(kind)` (a hold torn away by the level), `MorseTask({ key: 'M' })` (the mouse button);
    `ui.setBuddy(value, name)` (a second breath meter); tests `tools/smoke/tasks-dive.mjs`. Eighteen clips and a
    mount (`beltBack`) in `characters/` (swimUnder, gaspPocket, holdBelt, liftEdge, pinned, climbOut, wireHaul,
    tieOff ...: the WP26 section of `Humanoid.js`'s header has every convention).
  - **Air is the set's to say.** `set.water.airAt(x, z)` is the height of the water's surface where there is air
    over it, else null: the open gap under the deck head, the trapped air of the lay-light well and the galley
    hood (down to the level of the recess's highest lip), the open stair well. The set draws its silver patches
    from the same function, so what the swimmer breathes is what the player sees. Do not compute air in the
    level.
  - **Where the lens is decides the look.** `Level5Dive._lens()` puts the chase camera above the water only in
    the open gap with room for it; in a pocket the swimmers' heads are up in it and the lens stays below. Fog,
    tint, muffled sound, the camera's arm (1.9 m under water) and its pitch go with that. The room is 7 degrees
    down by the bow, so "level" in the room's frame already looks down the slope: the surface camera's rest
    pitch is negative.
  - **Light the two of them yourself.** The drowned deck is dark by design; a `glow` PointLight goes with the
    pair (behind and above under water; UNDER the surface when they swim at it, or it is a white blob in the
    water; beside the lens for the two faces in the stair well). The torch casts no shadow in this level: under
    the strap of a swimmer's lifebelt it would be shadowed by the swimmer's own arms.
  - **`setWetLevel` above about 1.45 m is harmless but pointless** (only clothes are wettable). A face that
    renders black is a face nothing is lighting, not a wet one.
  - **The stair of the drowned deck is in its own well to port** (the set builder's decision, kept): nothing of
    the deck above stands over the passage, so the 2D walk colliders never catch a walker on the wrong deck.
  - **Part 6's hero changes world twice:** `_toRoof()` / `_toRoom()` swap the PlayerController's and the camera's
    `collision`, the ground height (`ROOF_Y`), fog and background, and show or hide `wireless.roof`. The climb is
    two shots and a cut (rungs from below, then `climbOut` on the roof along `climbOutOrigin`).
  - **The wire is not clicked.** Its end moves too fast: a click on it was luck in the first test with a real
    mouse. The button held with the cursor in its path closes on it (`_updateWire` turns that into the task's
    press). Keep that in mind for anything fast: let the player place a hand, not time a click.
  - **`GripTask` pays key taps out over several frames now** (`_bank`): a tap is one frame long and the old
    per-frame cap made S (and W at the hatch) worth almost nothing. The mouse's pace is unchanged.
  - **`debug.calm(true)`** in Part 6 stops the level's own gusts AND arcs; `debug.gustNow()` and `debug.arc()`
    then make one on demand. Without it a browser flow fails at random.
  - **Never round-trip a source file through PowerShell `Get-Content` / `Set-Content`:** it re-encodes UTF-8 as
    ANSI and adds a BOM (it mangled the Morse strip's dots and dashes). Use the Edit tool, or a Node script.
  - **Not tuned by a person:** `SEA`, `BREATH`, `SWIM`, `WARDROBE` (script5); `HATCH`, `GUST`, `WIRE`, `TIE`,
    `BATTERY`, `ARC` (script6). The tests assert that the longest stretch between air pockets is well inside
    Tom's breath at a slow swim, and that the message fits in two thirds of the batteries at a steady pace.
  - **Still rough:** the collapse reads as a heap of boards; the gap under the deck head near its end is a flat
    green picture; in the stair well Ward shows only a head and Tom's hands break the surface apart from him;
    the wreck that comes through the skylight is hard to read from inside; the lifeboats seen from the roof are
    small.
- **Chapter 4:** approved in outline only. Its levels and sets written on 27 and 28 November (never played,
  never registered in `main.js`) are to be reworked to the new outline.
- Everything from here down to the end of the Chapter 3 notes describes the FIRST versions. The shared pieces
  (PartBase, Companion, Torch, the older tasks) are still in use; the levels they describe are gone.

**Chapter 2, "Someone Inside" (Parts 3 and 4), built 27 November 2026. Rejected by the owner on 28 November.**

- **Shared pieces** (use them for Parts 5 to 9):
  - `level/PartBase.js`: the plumbing every part from 3 on extends (level clock, `_wait`, the subtitle queue
    with `_say(text, duration, urgent, who)` for other speakers, composed shots, pause, key strip, health,
    `_hurt`, `_danger`, `_die`, `dispose`). A part supplies `PLAYING`, `PAUSABLE`, `setGroup`, `gameOver`.
  - `level/Companion.js`: Tom. He does not path-find: he walks in the hero's footsteps (a trail of points),
    `distance` metres of trail behind, a circle against the set's colliders and against the hero.
    `follow / stay / hold(clip) / walkTo / teleport`, `ground`, `waterDepth`, `lookAt`.
  - `level/Torch.js`: his torch. A shadow-casting SpotLight (`normalBias` 0.002, or the lift gate's straps
    throw no shadow) plus a small shadowless spill light so whoever holds it is seen. `place(pos, aim)` or
    `carry(humanoid, room, aim, dt)`. There is NO visible beam cone: a hollow additive cone read as a paper
    wedge with bright edges and was removed. Strength is set per situation (46 across the lobby from the
    cage, 17 in the hand, 6 under the staircase's chandeliers: on white water a step away more only glares).
  - `characters`: preset `'boy'` (`body.js` makeOutfit, `outfit.child`). SINCE 28 NOV he has his OWN skeleton
    (`rig.js` CHILD_RIG, `makeRig('c')`): 1.32 m, about 6.5 heads tall, slim limbs, a narrow trunk, a rounder
    lower face. (Before that he was the common skeleton scaled down with a much enlarged head, `CHILD_HEAD`,
    which the owner rejected: "the Tom head is so big and his body is small".) Jacket, knickerbockers, knee
    socks, cap. Test `tools/smoke/tom.mjs`.
  - **A floor with height.** `PlayerController.ground = (x, z) => y` (and `groundY`); `Companion.ground`;
    `ThirdPersonCamera.floorAt` and it follows `target.groundY` closely. Collisions stay 2D, so a set with
    height gives every collider the full height. Give `ground` a CONTINUOUS function: for the stairs that is
    `stairWalkAt(x)` in `world/stair/profile.js` (a line up the middle of the treads), not the stepped
    `stairHeightAt` (the feet would hop 17 cm at every nosing).
- **Part 3, "The Lift"**: `world/lobby/` (contract in `Lobby.js`), `level/script3.js`, `level/Level3Lift.js`,
  `states/Level3State.js`. Beats `arrive gate crank fit wind open out leave`; checkpoint `wind`. Two waters,
  both on the clock: the shaft under the cage (lost at Tom's chest) and the stairwell behind the hero (floods
  the lobby after the rescue if they stand about). The winding is an `AlternateTask` (hold F, A / D) whose cue
  is the ship's lurch: Shift is the brake. While Tom is in the cage his figure is a child of `lift.cage` and
  the torch is placed in the middle of the car, behind both lattice gates. The handle really is carried: the
  set's crank object is moved to the hero's hand each frame until it is fitted.
- **Part 4, "The Waterfall"**: `world/stair/` (contract in `GrandStair.js`; the walking surface in
  `profile.js`), `level/script4.js`, `level/Level4Stairs.js`, `states/Level4State.js`. Beats `hall flight1
  landing flight2 tom top exit`; checkpoint `landing`. The pool in the hall is the clock. A surge is announced
  (`SURGE.warn`) and then launched with `stair.water.surge()`; the level reads `water.surges` each frame and
  either lets it pass a hero holding a banister (Shift within `STAIRCASE.railReach` of a rail) or washes the
  hero to the foot of that flight. Debris comes with every second announced surge (never the first), down a
  named lane; high on the second flight it is never sent down the hero's own side (there is no time to
  cross). Tom's fall is scripted once (`CATCH`, then the `PULL` task); a missed hand puts him on the half
  landing and the hero cannot climb past `CATCH.at + 1.4` without him. The chandelier: `CHANDELIER`; the set
  calls `chandeliers.top.onImpact`. `debug.calm(true)` stops the level's own surges (tests send their own).
- **Cutscenes hide the HUD.** In Parts 3 and 4 a letterboxed scene switches the HUD and the controls panel off
  and back on (`Level3Lift._cinema`): the panels used to lie over the bars.
- **Frame rate** in the test browser on the build machine: Part 3 47 to 54 a second, Part 4 about 60
  (`.shots/steps/p3-look.json`, `p4-look.json` also take a still of every beat).
- **Known gaps**: no clips of their own (they borrow `gripHandle`, `pullHandle`, `tryDoor`, `ramDoor`,
  `braceWave`, `knockdown`, `tread`); "F takes his hand" from the first draft of the story is not built; the
  wet trousers take a hard white highlight from the torch at close range; the spray ignores scene lights; the
  flood sheet over the lobby floor is a flat dark surface; none of the timings (`SHAFT`, `WELL`, `WIND`,
  `POOL`, `SURGE`, `CATCH`, `CHANDELIER`) has been tuned by a person playing.

**Chapter 3, "The Message" (Parts 5 and 6), built 27 and 28 November 2026. Not yet played by the owner.**

- **New shared pieces:**
  - **Staying low.** `PlayerController.crouch` (set by the level every frame; `isCrouched`): the hero goes bent
    double at 0.66 of a walk, cannot sprint or jump. `Companion.crouch` likewise. Clips `crouchWalk` / `crouch`
    (`characters/clips.js`, GAIT.crouchWalk: 1.25 m/s, a sleeve over the mouth).
  - **Two more poses:** `hose` (a low braced stance; `Humanoid.setAim(yawDeg, pitchDeg)` swings the trunk and
    hands with the jet, `setAct(k)` is the kick) and `keyDesk` (bent over a desk, the right hand on the key;
    `setAct(k)` is the key going down). Test `tools/smoke/crouch.mjs`.
  - **Two task rules** (`tasks/`, test `tools/smoke/tasks-ch3.mjs`): `MorseTask` (a short press is a dot, a long
    one a dash; groups; a wrong mark resends the group; `shock()`, `lock()`, `skipTo(group)`; `toMorse(text)`)
    and `SprayTask` (W A S D steer a stream onto a target that wanders; Shift braces; time on it fills the
    meter, time off it drains some).
  - **A lower camera.** `ThirdPersonCamera.targetHeight` and `restPitch` are per instance now. Part 5 brings
    the camera down under the smoke and levels it (`Level5Fire._applyWorld`): up in the smoke layer the
    picture is nothing but brown, which is how the first stills came out.
  - **Tom to one side.** `Companion.side` (metres to the left of the hero's track): with a low camera behind
    the hero he otherwise stands in the middle of the picture.
  - **HUD:** `ui.setCharge(k | null)`, a battery meter in the breath meter's place (`ui/hud.js`, ICON_BATTERY).
    The breath meter doubles as the smoke meter in Part 5.
  - **Sounds:** sfx `cough`, `keyTap`, `arc`; loops `fire`, `hose`, `spark` (`audio/sfx.js`, `loops.js`). The
    key's note is the `spark` loop opened and shut with `setLoopVolume` mark by mark (one-shots cannot follow
    a held key).
- **Part 5, "The Fire"**: `world/galley/` (contract in `GalleyPassage.js`), `level/script5.js`,
  `level/Level5Fire.js`, `states/Level5State.js`. Beats `smoke hose valve spray through door wireless`;
  checkpoint `spray` (the valve open). THE SMOKE IS THE CLOCK: its floor (`smokeFloor`) comes down from
  `GALLEY.smoke.floorStart` to `floorEnd` over `SMOKE.seconds`; a mouth above it drains the breath meter, then
  health. Shift is not a sprint in the smoke: it is staying low. The smoke bites only while the player can act
  (phase `roam`, and `spray`, whose stance is low): while the level holds the hero at the reel, the wheel or
  the door they hold their breath, or a scripted pose would kill them. The nozzle is really carried
  (`hose`: hook / hand / floor / spray; `_placeHose` gives the set the hand position and the aim every frame)
  and only as far as the hose reaches (`set.hose.reach`). The fire is a `SprayTask`; when it is down there are
  `FIRE.back` seconds to get through, and a second go starts part done (`FIRE.again`).
- **Part 6, "The Wireless Room"**: `world/wireless/` (contract in `WirelessRoom.js`), `level/script6.js`,
  `level/Level6Wireless.js`, `states/Level6State.js`. Beats `enter sos position reply leave`; checkpoint
  `position` (SOS out). THE BATTERIES ARE THE CLOCK (`charge`, `BATTERY.seconds`; the lamps fade with them).
  For each group Hale taps it first (`_startDemo`: `keyTap` sounds, the strip fills in), then `MorseTask` runs.
  The message is `MESSAGE` in script6: SOS, then the position ringed on the set's chart to the nearest degree
  (a test checks the two agree). Arcs: `ARC` (warned for over a second with `set.arcWarn`; a hand on the key
  during the arc is `morse.shock()` and a hurt). The sending is filmed from one composed shot over the
  shoulder (`SEND_SHOTS`), not the chase camera. `debug.sendGroup()` sends the group in hand for tests.
- **Frame rate** in the test browser on the build machine: Part 5 45 to 60 a second, Part 6 46 to 61
  (`.shots/steps/p5-look.json`, `p6-look.json` also take a still of every beat). The galley's builder measured
  its sandbox about a tenth slower than the lobby's on a busy machine: re-measure on a quiet one.
- **Known gaps**: Hale has no pose of his own for the crushed hand or for tapping (he leans on the ledge,
  `leanRail`, and the taps are heard); the flames at full fill two thirds of the doorway, not all of it; the
  characters are not tinted by the smoke they stand in (`set.injectSmoke(material)` exists for it and is not
  used); the valve is turned with the same hand-on-a-handle pose as the lift's crank; none of the timings
  (`SMOKE`, `SPRAY`, `FIRE`, `KEY`, `TAP`, `BATTERY`, `ARC`) has been tuned by a person playing.
- **A trap worth remembering:** background set builders do not survive the end of a session. Chapter 3's
  two sets were half built when one ended; they were resumed from their saved transcripts with SendMessage. Until
  a set's main file exists, do NOT register the state that imports it in `main.js`: the whole game stops
  loading.

Done (each with contract tests in `tools/smoke/` and stills in `.shots/`):

- **Fixes and controls** (WP1, WP2): Esc/P pause everywhere, the film included; pausable UI timers; pause on
  window blur; the resolution scaler reads the raw frame time and steps back up (`core/perf.js`); a crash
  overlay; Shift sprints and braces, Space jumps, F is the hands, Enter skips.
- **Jump** (WP3): `player/movement.js`. The floor is always y = 0; only boxes flagged `jumpable`
  (`core/collision.js`) can be cleared, when the FEET are above their top, and the feet ride `PLAYER.jumpTuck`
  above the height of the jump (the jump clip draws the knees up).
- **Profile** (WP4): `core/profile.js`. The player picks the man or the woman and types a first name; strings
  carry tokens (`{first}`, `{his}` ...) resolved with `fill()` when shown. Nothing the player reads may hard-code
  "Elias", "he" or "his".
- **Voices**: `audio/voice.js` speaks the narrator and every subtitle with the browser's speech synthesis (no
  asset files). The hero's voice is a woman's or a man's to match the chosen character. Nobody has listened to
  it in a test: a person must.
- **Avatars and shadows** (WP5): `characters/` rebuilt (`head.js`, `hair.js`, `hands.js`, `extras.js`,
  `geo.js`). Two hero variants on ONE skeleton, hands with fingers and a grip, faces with mouth states, a
  lifebelt, a wet line, a contact shadow under every figure. The cabin's ceiling lamp casts a real shadow.
  Not yet done: the emergency lamp does not cast one, and no deck / sea set has a shadow light.
- **Systems** (WP7): `tasks/` (seven task rules, plain state), `core/health.js`, `core/progress.js`
  (checkpoints, flags), the prompt strip (`ui/MashMeter.js`), `level/Interactables.js`, the objective marker's
  edge arrow (`level/marker.js`).
- **The film** (WP6): `cinematic/timeline.js` and `shots.js` re-timed to 58 s; the ship stops and settles by
  the bow; a distress rocket (`cinematic/Rocket.js`).
- **Chapter 1, "The Cabin"** (WP8): `level/Level1Cabin.js`, `level/script.js`, `level/WaterDirector.js`,
  `level/IntroCutscene.js`. The events follow the BEATS (knock, explore, wardrobe, porthole, door, force1-3,
  escape); the water also follows the clock (see the owner's decisions above). New in the set (`world/cabin/`):
  the wardrobe's opening door and the lifebelt inside (`Wardrobe.js`), the porthole's cracks and shards, the
  split wedge, the chalk marks, the photograph as its own object. With the lifebelt on the hero floats in deep
  water (`PlayerController.floatDepth`) until the ceiling stops them. Debug hooks
  `info / teleport / skipTo / winTask / setWater`.
- **Chapter flow** (WP9): `CHAPTERS` in `config.js`; the title has Begin and Chapters; the chapter list starts the
  film or any chapter whose state is registered in `main.js` (the others are listed as "In the making"); the
  results screen puts Continue first when the next chapter exists; `?start=<state>` starts anywhere.
- **Chapter 2, "The Flooded Corridor"** (WP13), first playable: `world/corridor/` (the set, contract in
  `Corridor.js`), `level/script2.js` (beats, water, tasks, lines), `level/Level2Corridor.js`,
  `states/Level2State.js` (registered as `level2` in `main.js`, so chapter 1's results offer Continue and the
  chapter list starts it). The flood water takes a room layout (`world/flood/layout.js`: `cabinLayout()`,
  `corridorLayout()`; `new FloodWater(game, { room, layout })`), which was brief trap T11. The corridor is
  trimmed 5 degrees by the bow, so one water level gives deep water forward and a dry floor aft; after the
  mistake the level rises at `riseFor(WATER2.chase)` and the waterline climbs the slope behind the hero.
  Checkpoints `wedge` and `firedoor` (`start({ checkpoint })`). Tests: `tools/smoke/corridor.mjs`,
  `tools/smoke/level2.mjs`, and the `corridor` flow of `tools/e2e.mjs`.
  Known gaps: no clips of its own yet (it borrows `kick`, `pullHandle`, `brace`, `ramDoor`, `knockdown`,
  `braceWave`, `tread`); the hero will not walk aft past the knocking (a soft stop and a line, mine), and before
  the mistake the cart is left alone with a line (mine); when floating cases are jammed against the cart the
  hero squeezes past with some overlap; `WATER2.chase` is the brief's starting value and has not been tuned by
  a person playing.
  A trap worth remembering: the corridor first ran 40 percent slower than the cabin although it draws less.
  The cause was not the pixels: `CorridorLights` hid a real light (`visible = false`) whenever its intensity
  reached zero, and every such toggle changes the scene's light count, which makes three.js pick new shader
  programs for every material. Lights now stay visible and only their intensity goes to zero. NEVER toggle
  `light.visible` during play in any set. Measure with `.shots/steps/wp13-perf.json` (chapter 2) and
  `wp8-perf.json` (chapter 1): both give about 44 frames a second in the test browser on the build machine.

Other departures from the brief's letter (mine, each because its numbers contradict each other):

- A surge at the door must be braced (hold Shift), not merely waited out: otherwise Shift does nothing there.
- The cabin's water falls to 0.9 m when the door bursts (it empties into the corridor).
- A jumpable box is cleared when the FEET are above its top, and the feet ride `PLAYER.jumpTuck` above the
  height of the jump (the clip draws the knees up). By the brief's own formula a jump in shin-deep water is
  otherwise too low to clear anything that shows above it.

(In the list above "chapter 1" and "chapter 2" are the brief's names: they are now Parts 1 and 2, the two
halves of chapter 1.)

Not done: Parts 7 to 9 (chapters 4 and 5), the graphics tiers of the brief's section 9, the final pass.
The owner has said the waking, the water and the avatar ("kind of good") are all right, and has not yet played
Parts 3 to 6.

Tests: `node tools/smoke.mjs` (38 files), `node tools/e2e.mjs` (eleven flows: title, profile, level, drown,
sound, corridor, lift, stairs, fire, wireless, film), `npm run build`. All pass as of 28 November 2026.

---

## 1. What the owner asked you to do

1. **Read the whole codebase before you change or propose anything.** All of it: every file under `src/` and
   `tools/` (about 30,000 lines in about 125 files; a reading order is in section 6). Then run the game and
   play it through once (section 4). Almost every mistake a newcomer could make here comes from breaking a
   rule the existing code already follows.
2. **After that, work for your user. The game is hers to change as she wants.** Story, title, names, art
   style, mechanics, the film, the existing level: nothing is locked. Everything below describes the current
   state, not a specification. Where her wishes and this document disagree, she wins. Ask her what she wants
   to make before you build, offer options, and let her choose.

Two properties of the project were deliberate. Keep them unless she decides otherwise, and tell her the
trade-off if she wants to change them:

- **Everything is original.** No real ships or people, and nothing taken from existing games or films (names,
  characters, art, music, levels). The owner named a well-known 2002 open-world game only as a yardstick for
  visual quality.
- **There are no asset files.** Every model, texture, animation, sound and piece of music is generated in
  code. That keeps the build near 1 MB and lets an AI edit all of it. Importing real models or audio is
  possible, but it adds loaders, file size and licensing questions.

---

## 2. The original brief

What the first owner asked for, condensed:

- A game about a shipwreck. The player is a passenger who must escape a sinking ship and reach a nearby island.
- Fully 3D, running in a web browser, with graphics in the class of an early-2000s open-world console game.
- An opening cinematic: passengers travelling city to city on a large liner; it strikes an iceberg and starts
  to sink; the hero is asleep in his cabin.
- Gameplay starts when he wakes and finds the room slowly filling with water.
- **Level 1, Escape from the Cabin:**
  - show the controls on screen: `W A S D / Arrow keys` move forward, backward, left and right; `Space` moves
    faster / runs; `F` interacts with objects and opens doors
  - first teach the player to move around the cabin
  - then the door: it is stuck from the accident, and the player must press `F` repeatedly to force it
  - when the door opens, the level is complete
- Scope of the first version: up to and including Level 1. That is what exists now.

The rest of the journey (out of the ship, to the island) has not been designed. That is your user's to invent.

---

## 3. What exists today (version 0.1.0)

| Part | State |
| --- | --- |
| Title screen | Done. The liner under way on a moonlit sea behind the title. |
| Opening film | Done. About 88 s, skippable with Enter. Nine beats: title card, the liner at speed, passengers on the promenade, the hero asleep, the lookout sights the iceberg, the turn, the collision, the aftermath, the flooding cabin. |
| Level 1 | Done. Wake-up cutscene, controls tutorial, rising water on a tilting floor, the jammed door forced by hammering F, escape into the corridor, results screen. Also pause, drowning with retry, replay. |
| Level 2 onward | Not started. The results screen names the next chapter "The Flooded Corridor" and marks it "coming soon"; that name is a placeholder. |

**Verified:** all contract tests pass (`node tools/smoke.mjs`), all four automated playthrough flows pass
(`node tools/e2e.mjs`), the production build works, and repeated play does not leak memory. Frame rate was
55 to 60 fps at 1080p on a laptop with an integrated AMD GPU.

**Not verified:**

- **Nobody has listened to the sound.** Every effect, ambience and music track is synthesised and was checked
  only by measuring the rendered signal. Some of it may sound wrong. Ask your user to listen early.
- Only Chromium (Edge) was used. Firefox and Safari are untested.
- Weaker GPUs and phones are untested. There are no touch or gamepad controls.

**Choices the first AI made that no one has confirmed.** All are easy to change:

- the title "Cold Wake", the ship "S.S. Meridian", the hero "Elias Ward", the places and the year
  (`GAME` and `STORY` in `src/config.js`)
- a fail state: the water drowns the hero after about four and a half minutes, with a retry
- mouse-drag to look around, a pause menu (Esc or P), and M to mute

---

## 4. Run, test, build

Needs Node.js 20.19 or newer (22 recommended). The tests also need Microsoft Edge or Google Chrome installed;
no browser is downloaded.

```bash
npm install
npm run dev            # then open http://localhost:5173
npm run build          # static site in dist/
node tools/smoke.mjs   # contract tests under Node, no browser, about 20 s
node tools/e2e.mjs     # headless playthrough: title | level | drown | film, about 4 min
```

Other tools you will use constantly:

- `node tools/shot.mjs "<url path>" out.png` renders a real frame in a headless browser and saves it. With
  `--steps file.json` it presses keys, waits, evaluates JavaScript and takes screenshots (the step format is
  at the top of `tools/lib/harness.mjs`). **Look at your own screenshots.** This project was built by
  rendering, looking and fixing, and that is the only way to judge 3D work you cannot otherwise see.
- `/sandbox.html?scene=<name>` shows one module alone: `audio`, `cabin`, `flood`, `humanoid`, `player`,
  `seascape`, `ship`, `ui`. Add a scene for anything new you build (`src/sandbox/scenes/example.js` is the
  template).
- URL parameters (`src/core/debug.js`): `?start=title|cinematic|level1`, `?nointro=1`, `?t=40` (seek the
  film), `?speed=0.01` (near-freeze for a still), `?mute=1`, `?hud=0`, `?debug=1` (fps, draw calls, triangles).
- In the page, `window.__game` exposes the running game: `stateName`, `paused`, `ui.state`, `input`, `stats`,
  `state.level`, `state.film`. The automated tests drive the game through it.

---

## 5. How it is built

**Stack.** three.js 0.187 with `WebGLRenderer`, Vite 8, plain JavaScript ES modules. No framework and no
TypeScript. Post-processing is RenderPass, UnrealBloom, OutputPass, with no tone mapping.

**Coordinates** (full statement at the top of `src/config.js`; obey it everywhere):

- Y is up. Ship-local and cabin-local frames are parallel: `+X` toward the bow, `+Z` to starboard.
- A character faces its local `+Z`. Heading is `rotation.y`: 0 faces `+Z`, `PI` faces `-Z`.
- The cabin's origin is the centre of its floor. The door is in the `-Z` wall, the porthole in the `+Z` wall.

**`src/config.js` is the blueprint.** Dimensions, anchor positions, tuning numbers, story facts and palette
live there so that independently written modules agree. Change numbers there, not in the modules.

**The `game` object** (`src/core/Game.js`) owns the renderer, the loop and the state machine, and carries the
shared services: `game.input`, `game.audio`, `game.ui`, `game.shake`, `game.events`, `game.time`. A state is an
object with `enter`, `update`, `exit` and a `scene` and `camera`. States are registered in `src/main.js`.

**Modules and contracts.** Each folder below has one main file whose header comment documents its whole
public interface. Other code depends only on what the header promises. The headers are authoritative; this
document is only a map.

| Folder | Main file | What it is |
| --- | --- | --- |
| `src/world/seascape/` | `Seascape.js` | Night ocean (waves match on CPU and GPU), sky, moon, fog, moonlight; the iceberg and ice chunks |
| `src/world/ship/` | `ShipExterior.js` | The liner's exterior with named anchors, lights, smoke and wake. It has a walkable promenade but **no colliders** |
| `src/world/cabin/` | `Cabin.js`, `CabinDoor.js` | Stateroom C-47, its door with jam stages, lights, loose props, colliders, and a stretch of corridor |
| `src/world/flood/` | `FloodWater.js` | The rising water surface, leaks, splashes, floating debris. Written for the cabin specifically |
| `src/characters/` | `Humanoid.js` | Procedural people (hero, passengers, crew) with named animation clips |
| `src/player/` | `PlayerController.js`, `ThirdPersonCamera.js`, `movement.js` | Camera-relative movement, collision, the chase camera |
| `src/audio/` | `AudioEngine.js` | Every sound, ambience and music track, played by name |
| `src/ui/` | `UI.js` | Title, menus, subtitles, cards, HUD, the mash meter. It mirrors what is on screen in `ui.state` |
| `src/cinematic/` | `IntroCinematic.js` | The film: a shot list and a cue sheet (`shots.js`), times (`timeline.js`), words (`script.js`) |
| `src/level/` | `Level1Cabin.js` | Level 1 as phases: `intro`, `tutorial`, `door`, `mash`, `escape`, `complete`, `dead`. Data in `script.js` |

**Ideas worth understanding before you extend anything:**

- **The tilting room.** The level tilts a "room root" as the ship lists, while the flood surface stays level
  with the world, so the water is deeper on the low side. The maths is in `src/core/attitude.js`. Gameplay
  positions are room-local.
- **Collision is simple on purpose.** `src/core/collision.js` is a list of axis-aligned boxes. The player is a
  circle sliding on **one flat floor at y = 0**. There is no gravity, jumping, stairs, slopes or swimming yet.
- **Movement is free of rendering code.** `src/player/movement.js` uses only plain numbers and objects, so it
  could run on a game server later. The owner's early research was about 5 to 10 player multiplayer with an
  authoritative server; nobody has asked for it, but that is why this file is written the way it is.
- **Animation clips are pure functions** of time (`src/characters/clips.js`). One-shots return promises.
  The sleeping pose and the door poses are tied to the set through `SLEEP` and `DOOR_POSE` in config.
- **The film is deterministic.** `seek(t)` gives the same picture as playing to `t`. Only particles and sound
  depend on history.
- **Scripted sequences survive teardown.** After every `await`, level and film code checks that it is still
  alive and in the same phase, so restart, quit and skip are safe at any moment. Keep that habit.

---

## 6. Reading order

1. `README.md`, then this file.
2. `src/config.js`, all of it.
3. `src/core/`, starting with `Game.js`.
4. `src/main.js` and `src/states/`.
5. The header comment of each main file in the table above.
6. `src/level/` in full. `Level1Cabin.js` is the best example of how the modules are used together.
7. `src/cinematic/` in full.
8. The implementation of each module.
9. `tools/`. `e2e.mjs` shows the behaviour the game is expected to have and the hooks tests rely on.
10. `docs/build-notes/` last. Those are the original builders' hand-over notes; see the warning in that folder.

---

## 7. Rules the code follows

Keep these unless your user takes the project in a direction that needs something else.

1. **The header comment is the contract.** If you change a public interface, change the header and the
   module's contract test in `tools/smoke/` in the same step.
2. **Every source file imports cleanly under Node** (that is how the contract tests run). No DOM access at
   module top level, no CSS or asset imports from JavaScript (CSS is linked from the HTML files), shaders as
   template strings.
3. **Textures come from `makeCanvasTexture`** (`src/core/textures.js`), **particles from
   `src/core/particles.js`**, and anything that affects shape or layout uses the seeded `RNG`, never
   `Math.random()`.
4. **three.js r187 facts:** `THREE.Clock` is deprecated (time is passed in), `PCFSoftShadowMap` is gone, lights
   use physical units, colours and canvas textures are sRGB. Use Lambert, Phong or `ShaderMaterial`. When
   unsure about an API, read `node_modules/three/src` instead of guessing.
5. **Draw calls matter.** Merge static geometry by material and instance repeated parts. Current cost: title
   about 46 draw calls, the promenade shot about 175, the level about 80.
6. **`dispose()` releases everything.** State changes were measured to be leak-free; keep them so.
7. **Test by looking and by playing.** Screenshot what you build. Add an automated flow for each new level.
8. **Tests describe intended behaviour, not law.** When your user changes how the game should behave, update
   the tests to the new intent. Do not weaken a check just to make it pass.

---

## 8. Where to change common things

| To change | Edit |
| --- | --- |
| Title, ship, hero, places, year | `GAME`, `STORY` in `src/config.js` |
| Film narration and timing | `src/cinematic/script.js`, `timeline.js`, `shots.js` |
| Level 1 dialogue, objective text, lurch times, light failure | `src/level/script.js` |
| Flood speed, drowning, door difficulty, tutorial thresholds | `FLOOD`, `DOOR_MASH`, `TUTORIAL` in `src/config.js` |
| Walk and run speed, camera distance and feel | `PLAYER`, `CAMERA` in `src/config.js` |
| Key bindings | `DEFAULT_BINDINGS` in `src/core/Input.js`; the on-screen text is `CONTROLS_HELP` in config |
| Look of the HUD and menus | `src/ui/ui.css` |
| A new sound | `src/audio/sfx.js`, plus the name list in `AudioEngine.js` and its contract test |
| A new animation clip | `src/characters/clips.js`, plus `HUMANOID_CLIPS` |
| The cabin's furniture or layout | `CABIN` in config, then `src/world/cabin/build/`; the flood's contact lines in `src/world/flood/surfaceMaterial.js` copy some furniture heights by hand |

---

## 9. Adding the next level

A path that fits the existing structure. Adapt it to what your user wants.

1. **Agree the design with her first:** where it takes place, the goal, what is new to learn, how it can be
   lost, how long it lasts.
2. **Build the set** as a new module under `src/world/`, with a header contract, colliders, named anchors, a
   sandbox scene and a contract test. Level 1 ends in the corridor outside the cabin; a short stretch of it
   already exists (`src/world/cabin/build/corridor.js`, `CABIN.corridor` in config), with a BOAT DECK sign
   pointing toward the bow.
3. **Write the level** as `src/level/<Name>.js` on the pattern of `Level1Cabin.js` (phases, a data file,
   `debug` hooks for tests), and a state on the pattern of `src/states/Level1State.js`.
4. **Register the state** in `src/main.js`, and add its name to the `?start=` list there.
5. **Connect it.** The results screen (`ui.showLevelComplete`, built in `src/ui/menus.js`) offers "Play again"
   and "Title screen" and shows a "Coming soon" tag. Add a continue action and call `game.setState(...)`.
6. **Add an automated flow** for the level in `tools/e2e.mjs`.

**What the engine cannot do yet, and a new level will probably need:**

- vertical movement: stairs, slopes, falling, jumping, climbing, swimming
- a general way to interact with objects (the door is special-cased inside `Level1Cabin.js`)
- characters that act on their own (the film's passengers follow cue sheets; there is no AI)
- colliders for the ship's exterior and decks
- water outside the cabin for gameplay (`FloodWater` assumes the cabin's shape; the ocean in `Seascape` has
  `getHeightAt` and is ready for floating or swimming)
- saving progress, checkpoints, a settings screen

---

## 10. Known issues and loose ends

Sound

- Unheard, as noted above. The builders were least sure of the crowd and panic voices, the gasp and the scrape.
- The first key press stalls the page for about a second while the audio engine starts. It normally lands on
  the title screen's Enter.

Picture

- The hero's hands are mittens and his hair is a single cap.
- Seen from very close, the ship's lit portholes bloom into orange blobs, and the foam at her waterline reads
  as white half-domes. Both come from sprites in `src/world/ship/`.
- The hull texture repeats along the ship. The moon blooms into a blob in narrow zoom shots.

Level 1

- The mash meter sits over the hero's legs.
- The door marker disappears when the door is off screen; there is no edge-of-screen pointer.
- Floating props never leave the cabin, so nothing washes out through the open door.

Interface and engine

- `UI` has no public way to hide a title card or dismiss a toast early. The code clears a card by showing an
  empty zero-length one.
- The adaptive resolution in `Game._trackPerf` steps down when the frame rate stays under 38 and never steps
  back up.
- The allocation check in `tools/smoke/player-extra.mjs` is a fragile heuristic.

---

## 11. How this was made

One lead AI wrote the foundation (`src/config.js`, `src/core/`, the tools and the contract tests). Separate
AI builders then implemented each module behind its contract in parallel, reviewing their own screenshots,
and a QA round broke and fixed the integrated game. So coding style differs a little from folder to folder;
the header contracts and `config.js` are what hold it together.

The builders' notes are in `docs/build-notes/`. They were written before QA, which then changed these things:

- Cabin: a collider for the swung-open door leaf (tag `doorOpen`).
- Camera: its height limit follows the space the hero is in, and `waterLevel` keeps the lens above deep water.
- Characters: passengers and crew are merged into fewer meshes; `groundSpeed(clip)` drives stride speed.
- Interface: larger, brighter subtitles.
- Engine: the mix is suspended while the tab is hidden; `?debug=1` counts draw calls over the whole frame.
- Film: reframed porthole shot, a fuller collision, a closing shot that shows the water; skip silences the film.
- Level 1: a new hand-over spot and corridor ending, P pauses the wake-up, shorter lurch staggers, clearer hints.

Where a note and the code disagree, the code is right.

---

## 12. Your first session

1. Read everything (section 6).
2. `npm install`, `npm run dev`, and play from the title screen to the results screen. Then let the water win
   once.
3. Run `node tools/smoke.mjs` and `node tools/e2e.mjs` so you know they pass before you touch anything.
4. Tell your user, in plain words, what the game is now and what it cannot do yet.
5. Ask her what she wants: the next level, changes to this one, a different story. Then build that.
