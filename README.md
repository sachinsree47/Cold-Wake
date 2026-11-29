# Cold Wake

A 3D shipwreck story that runs in the web browser. Winter 1958: the liner S.S. Meridian strikes an iceberg at night.
You are a passenger named Ward, asleep in cabin C-47 when it happens. You choose who Ward is (a man or a woman)
and type the first name. Every line, the narrator's and the characters', is a subtitle: there are no voices.

This version (0.3, in progress) contains the title screen, the character and name screen, the opening film and
the first three of five chapters: **Chapter 1, The Cabin** (the cabin, then the flooded corridor),
**Chapter 2, Someone Inside** (the lift shaft, then the grand staircase) and **Chapter 3, The Message** (the
drowned deck, then the wireless room and its roof). Inside a chapter one part runs straight into
the next; the results screen comes at the end of the chapter. The last chapter, **The Flare**, follows the
wireless room: dawn in the last lifeboat against the ice, a flare pistol, a helicopter, and the ending. A boat-deck
chapter ("The Last Boat") was written but cut on the build day for lack of time; its code is in the repository
(`src/level/Level7Boat.js`, `Level8Sea.js`) but nothing in the game leads to it. The story document,
[docs/story.md](docs/story.md), describes the earlier five-chapter outline and lags behind the last chapter.

## Game jam submission: Code Variant, 29 November 2026 (team Brainy Fools)

### What was built when (disclosure)

- **Before the build period.** This game was started before the jam. The engine, the title and character
  screens, the opening film and Chapters 1 to 3 existed, in earlier form, before 9 AM IST on 29 November 2026. A
  first, unplayed version of Chapter 4 also existed.
- **During the build period (29 November, 9 AM onward).** Play-testing and a long list of fixes to the film
  and to Chapters 1 to 3 (the iceberg's contact with the hull, realistic water at the doors and on the stairs,
  the flooded hand-over between parts, film-style action scenes when a task is completed, faces that show pain
  and fear, a score that follows the scene); Part 5's swim replaced by the wardrobe boat; Chapter 4 rebuilt;
  Chapter 5 built; and the special mechanism below, begun after the 3 PM reveal.
- **AI assistance.** The code, and through it every model, texture, animation and sound, was written with an AI
  coding assistant (Claude Code) directed by the team. The design, the play-testing and every decision about what
  stays in the game are the team's.
- **Third-party material.** None beyond the libraries: three.js and Vite. There are no image, model or audio files.

### Special mechanism: Path A, the Domino Protocol

*Being built now (after the 3 PM reveal); this section will be completed with the final implementation.*

**Where:** Part 5, The Drowned Deck. **In one line:** the fuse board decides the passage.

To make the flooded passage safe the player must kill a live cable at the fuse board by cutting three circuits.
Each circuit also runs something the player needs, so every breaker thrown starts a chain through three linked
systems: **power** (the board), **water** (the bilge pump, the rising sea, a watertight door) and **the boat ride**
that follows (light, the door in the way, water shipped into the boat).

- Cut the **bilge pump**: the pump stops, so the sea rises faster, so a junction box goes under sooner, so the
  emergency lamps short out, so the ride is made in the dark.
- Cut the **watertight door's magnet**: the door swings shut, so water backs up behind it, so it has to be forced
  from the boat, so the surge slops water into the boat, so the player has to bail.
- Cut the **passage lamps**: the rest of the board is worked blind, the boy is frightened and his torch wavers,
  and his warnings come late.

The same breaker does different things depending on the state of the ship when it is thrown (the door magnet cut
while the pump still runs gives a small surge; cut with the pump already off, a large one), and only one of the
three can be cut last, so the player has to decide which trouble to carry into the ride.

The middle of the game was rewritten on 28 November 2026: Chapters 2 and 3 are the new ones. In them the mouse
is a hand as well as a way of looking round.

Everything is generated in code with [three.js](https://threejs.org/): models, textures, animation, sound and
music. There are no image, model or audio files.

**Continuing this project with an AI assistant?** Give it [AI_HANDOFF.md](AI_HANDOFF.md) first. It explains
what exists, how the code is organised, and how to add the next level.

## Run it

Requires Node.js 20.19 or newer (22 recommended).

```bash
npm install
```

```bash
npm run dev
```

Then open the address Vite prints (normally http://localhost:5173) in Chrome, Edge or Firefox on a desktop or laptop.

To make a build you can host anywhere as static files:

```bash
npm run build
```

The result is in `dist/`.

## Controls

| Key | Action |
| --- | --- |
| W A S D / Arrow keys | Move forward, backward, left and right |
| Shift (hold) | Sprint. Hold it to brace when the game tells you to |
| Space | Jump |
| F | Hands: use objects, grip, open doors |
| Mouse drag | Look around |
| Mouse, in some tasks (from Chapter 2) | Your hand: click to take hold of a thing, hold the button to keep hold, stroke the mouse toward you to haul, hold and let go to swing an axe |
| Esc or P | Pause (in the film too) |
| M | Sound on / off |
| Enter | Start, confirm, skip the film |

## Chapter 1, part one: The Cabin

1. It begins behind your own eyelids. While you sleep someone knocks, hammers something under your door, chalks
   a mark on it and goes; each sound drags your eyes half open for a moment. A lurch wakes you: you sit up, and
   your feet go down into water over the knee.
2. Wade to the wardrobe by the forward wall for the lifebelt (Shift goes faster).
3. The wardrobe door has swollen shut: hold F on the handle and pull three times with S. Then F takes the lifebelt.
4. The porthole cracks and blows in. Hold Shift before the wave reaches you, or be knocked down.
5. Get to the cabin door and try it with F. It is jammed, and the lights go out.
6. Force it: alternate A and D; from the second stage add W to kick the foot of the door; finish with A and D
   together. When a surge comes through the frame, stop and hold Shift.
7. Outside: what was holding the door, and what is written on it.

The water never stops rising. Take too long and the cabin fills: you drown and start again from the waking. With
the lifebelt on you float in deep water, until there is no air left under the ceiling. The photograph on the
desk can be taken with F.

## Chapter 1, part two: The Flooded Corridor

1. The BOAT DECK sign points toward the bow, and every step that way is deeper. At the end a steel door is shut
   and chalked FLOODED. DO NOT OPEN.
2. On the way back something knocks inside cabin C-49, which is wedged like yours was. F at its door: hold F and
   rock the wedge with A and D, then hold Shift and pull twice with S.
3. That was a mistake. Hold Shift when the door goes. From then on the water climbs the corridor behind you and
   the lamps die one by one: run aft (Shift and W).
4. Jump the cases while they stand on the floor (Space); once the water has lifted them, shove through them. Put
   a shoulder to the linen cart (hold Shift and W in front of it). Wait for the steam to stop. At the fire door
   press F, then S, F, W, each within a second.
5. At the foot of the stairs the water takes your legs: W and F together for the banister (holding W and
   pressing F counts).

A retry takes you back to the last checkpoint: before the wedge, or before the fire door.

## Chapter 2, part one: The Lift Shaft

1. The lobby at the top of the stairs is dark, and something is banging far down the lift shaft. F at the gate.
   A boy, Tom, is in the lift car two decks down, with the sea pouring in on it. The gate is locked.
2. F at the red case on the far wall takes the fire axe. F at the gate again, then **the mouse is your hands**:
   put the ring on the lock, hold the mouse button to wind the axe up, let go to bring it down. Twice.
3. Climb down the shaft: click the next hold below you (two holds is as far as you can reach). Tom's torch
   follows your hand, so look before you trust a rung: some are rusted through. When the water swells, hold the
   mouse button and cling until it has passed.
4. On the car's roof: put your hand on what Tom holds up through the hatch, hold the mouse button, and stroke the
   mouse toward you again and again to haul it up. First a parrot in a cage; then Tom. Do not let go of the button.
5. Three blows of the axe on the brake, between swells of the water.
6. The ride up the shaft on the roof: hold Shift in the falling water, F when Tom slides for the edge, hold S
   under the joist. Then the car jams, the rope goes, and it falls: Space as the ring closes, to jump out
   through the gate.
7. The doors to the grand staircase are chalked WATER BEYOND. F, take the bolt with the mouse and drag it across,
   then hold Shift.

The car fills the whole time Tom is in it: take too long and the water reaches him. Miss the jump and the car
takes you down with it. A retry begins on the ladder, on the roof, or back in the lobby.

## Chapter 2, part two: The Waterfall

1. The hall is already waist-deep, with the furniture afloat, and the staircase is pouring into it. Wade to the
   stairs with Tom on your shoulders; walk into what floats and it is shoved aside.
2. The outflow stops you short of the stairs. F at the banister's post on the right; then take the rail with the
   mouse (hold the button) and stroke the mouse toward you, hand over hand, up the drowned steps.
3. On the stairs a surge is announced a second before it comes: get to a banister at either side and hold Shift
   until it has gone past.
4. A surge takes Tom's feet. Put your hand on his (the ring) and hold the mouse button: you have his wrist. Hold
   him through the next surge and stroke the mouse toward you to haul him in.
5. On the half landing something big comes down: Shift at a banister. It takes the middle out of the second
   flight.
6. The chandelier hangs low over the gap. F at the edge (Tom climbs on your back); click as it swings to you;
   hold the mouse button; press D as it swings forward and A as it swings back to pump it higher; let go over
   the far steps.
7. The top landing, and what can be seen from it. Then F at the doors.

The sea standing in the hall rises the whole time, faster the higher you are. A retry begins on the half
landing, before the swing, or on the top landing.

## Chapter 3, part one: The Drowned Deck

1. The passage runs downhill into the sea, and a broken cable is spitting sparks into it: the water is live.
   Wade in now and you are thrown back out, hurt.
2. F at the fuse board on the left-hand wall. **The mouse is your hand:** click a switch to throw it. A card
   beside the switches says which three circuits feed this passage (its last figure is washed out; put the
   cursor on a switch to read its label, and work out which the third must be). A wrong switch starts something
   somewhere else in the ship.
3. The lamps go out with one of the three. The boy cannot swim, and a wardrobe lies awash at the water's edge.
   F at it; then **hold the mouse button on its edge and push the mouse away from you, again and again** (or tap
   W) to heave it over on to its back. It floats: it is the boat.
4. **Hold W** to wade behind it and push it through the first doorway. At the waist Ward climbs in.
5. **Hold the mouse button to paddle. Move the mouse left and right to steer.** (W paddles too; A and D steer.)
   What is afloat is shoved aside when you run into it.
6. A doorway: go through its middle, and **hold Shift to get your heads down**, or a head meets its top.
7. Where the ceiling comes down too low to kneel, the two lie on their backs: **hold the mouse button and stroke
   the mouse toward you** to walk the boat along the ceiling with your palms.
8. Under the glazed light in the ceiling: **hold the mouse button on the glass to draw the paddle back, let go to
   strike.** Three blows. Ward lifts the boy out through it.
9. The boat is swept from under Ward: **hold the mouse button on the rim and stroke the mouse toward you** to haul
   out. Do not let go.
10. F at the door marked WIRELESS.

The sea creeps up the passage the whole time. Afloat that is the clock: the ceiling comes down to meet the water,
and the boat has to be under the glazed light before there is no room left to reach it. A retry begins with the
cable dead, aboard the boat, or under the glazed light.

## Chapter 3, part two: The Wireless Room

1. Hale, the operator, is pinned by the hand under a steel hatch. F at the hatch; then **hold the mouse button on
   its edge and push the mouse away from you, again and again** (or tap W) to heave it up. Stop and it sinks
   back; let go and it drops on him.
2. The set works, but the aerial's wire has torn off its post on the roof. F at the rungs under the skylight.
3. On the roof the wind comes in gusts, each announced a second ahead: **hold Shift** to get down until it has
   passed, or be blown toward the rail.
4. F where the loose wire whips past. **Hold the mouse button and put your hand (the cursor) in its path:** it is
   caught as it comes into your hand. Keep the button held and **stroke the mouse toward you** to haul it to its
   post (Shift in a gust, or it is torn away). Then **hold the button and circle the mouse round the post**,
   three turns, to make it fast.
5. Back down: F at the key. Hale taps each letter on the desk first (the strip shows its dots and dashes). Then
   send it with **the mouse button: a click is a dot, a held click is a dash.** First S O S, then the ship's
   position, 4 2 N 5 0 W. A wrong mark and that letter is begun again.
6. When the set flickers and crackles, take your hand off the key until it has arced, or take the shock.
7. After the reply: F at the door.

At the key the batteries run down fast (the meter at the top, and the lamps): the position has to be out before
they are flat. A retry begins with the hatch off, with the wire fast, or with SOS already sent.

`?mute=1` in the address turns all sound off.
## Project layout

```
src/
  config.js        shared blueprint: cabin and ship dimensions, tuning, story facts, coordinate conventions
  core/            game loop, renderer and bloom, input, particles, collision, ship attitude and flood maths
  states/          title, cinematic and level states
  cinematic/       the opening film and the title backdrop
  level/           the parts: Level1Cabin (+ its wake-up cutscene), Level2Corridor, Level3Lift, Level4Stairs,
                   Level5Boat, Level6Wireless, their script data, and what they share (PartBase, Companion = Tom, Torch)
  tasks/           the rules of the key tasks (hold and tap, alternate, sequence ...), free of rendering code
  world/seascape/  night ocean, sky, iceberg
  world/ship/      the liner's exterior
  world/cabin/     stateroom C-47, its door and the corridor
  world/corridor/  the C deck corridor (part 2)
  world/lobby/     the B deck lift lobby (part 3)
  world/stair/     the grand staircase (part 4)
  world/drowned/   the flooded A deck passage, the wardrobe that is a boat, the deck above (part 5)
  world/wireless/  the wireless room and the roof over it, with the ship and the night round it (part 6)
  world/flood/     rising water, leaks, floating debris
  characters/      procedural people and their animation clips
  player/          movement (free of rendering code, so it can run on a server later) and the chase camera
  audio/           synthesised sound effects, ambience and music
  ui/              title screen, menus, subtitles, HUD
  sandbox/         development viewer for single modules (open /sandbox.html while the dev server runs)
tools/
  smoke.mjs        contract tests that run under Node:            node tools/smoke.mjs
  e2e.mjs          automated playthrough in headless Edge/Chrome: node tools/e2e.mjs
  shot.mjs         screenshots and scripted interaction:          node tools/shot.mjs "/?start=level1&nointro=1" out.png
docs/build-notes/  the original builders' hand-over notes for each part (historical)
AI_HANDOFF.md      briefing for an AI assistant taking the project further
```

The tests use the Microsoft Edge or Google Chrome already installed on the machine; nothing is downloaded.

Each module's main file starts with a comment describing its public interface.

## Handy URL parameters

- `?start=title|cinematic|level1|level2|level3|level4|level5|level6` boot straight into a state (level1 to level6 are parts 1 to 6)
- `?gender=f&name=Ada` play as the woman, with a first name
- `?nointro=1` start the level without the wake-up cutscene
- `?t=40` start the film at 40 seconds
- `?mute=1` start muted
- `?debug=1` show frames per second, draw calls and triangles
