# level

## Summary
I rewrote Level 1, "Escape from the Cabin", as the full level. The 'level' and 'drown' acceptance flows both pass and the console is clean.

- **Wake-up (14.6 s, letterboxed):** three camera shots inside the room: a slow push-in on Elias asleep, a low shot across the water as the ship lurches (shake, jolt, groan, a jet of water at the door frame) and he wakes, then a shot from behind him as he stands, turns and takes a few steps toward the door. The title card sits lower-left, a skip hint shows, his three thoughts appear as subtitles, and the camera glides into the chase position before control is handed over. The flood clock starts at 0 at that moment. Enter or Esc skips once it has run for a second.
- **Tutorial:** the controls panel with key caps lit from the real input, four objectives ('move' shows "n of 4 directions"; 'run'; 'door'; 'force'), each ticked off with the flash and sound. Until the first two steps are done there is no door prompt, and F at the door gives a short toast instead. After that a "Door" marker sits on the handle while it is on screen, and "Open door" shows within the interact radius.
- **Water:** the flood clock drives the water level, the room tilt and the depth at his feet. Four scripted lurches (25, 70, 130, 190 s) add shake, a short extra tilt, the lamp swinging, a light flicker and a small slosh, and make him flinch. The light goes steady, then flickers, then fails at 90 s with the red emergency lamp at 91 s, and the water is told about every change. The sea climbs the porthole and is over the glass by about 55 s. There is seepage under the door and a ceiling drip from the start. Footsteps splash and use dry, wet or wading sounds by depth. Ambience, flood level and music intensity follow the water and the door fight; the underwater mix and tint switch on when the camera goes under.
- **Breath and drowning:** thoughts at knee, waist and chest depth; the breath meter, danger vignette, heartbeat and gasps when his head goes under; a warning toast pointing to the high side by the door; game over with retry and title.
- **Door:** he walks to the door, tries the handle (two rattles), says "It's jammed.", braces, and the camera eases into an over-the-shoulder view. The mash rules from config are in their own small class. Every accepted press restarts the shove animation, bows the door, kicks the camera, plays a thump at the current progress, pulses the meter and splashes. The camera creeps in as progress builds. Each of the two stages cracks the door more, adds or strengthens a jet through the frame, and gives a line.
- **Escape:** the door bursts (big shake, surge, sounds, leaks removed). A hand-placed shot from inside the cabin shows him stumbling through toward the BOAT DECK sign, then a corridor shot as he turns forward and says a last line. Then fade, sting, and the results screen with time, blows to the door and highest water.
- **Pause:** Esc or P in tutorial, door, mash and escape; nothing advances while paused. Restart, retry and replay skip the wake-up and fade in quickly on Elias standing by the bed.

## Files
- src/level/Level1Cabin.js
- src/level/IntroCutscene.js
- src/level/MashChallenge.js
- src/level/script.js
- src/level/shots.js
- src/states/Level1State.js

## Known issues
- Nobody has listened to the sound timing (every run was muted). The lines and cues are placed by animation timing only, e.g. a splash and wet step at 9.55 s when his feet should reach the water.
- When the water is chest-deep (around 200 s) the chase camera still sits fairly low and the surface fills the lower half of the frame. I raise the pitch toward 0.6 as depth goes from 0.8 to 1.4 m, but the room's ceiling limits how high the camera can go. It reads, but it is not pretty.
- During the mash the meter sits over his legs and lower body; door, man and meter are all readable, but it is not a clean three-way composition.
- In the corridor end shot he turns to +X and looks straight into the lens, so 'looking toward the boat deck' reads as him facing the camera rather than looking past it.
- Water sloshing out of the open door into the corridor is not visible, because floating props never leave the cabin (a flood-module limit noted in its report).
- The ?debug=1 overlay shows only 1 draw call and 0.0k triangles (the renderer counters appear to track the last post pass), so I could not check the draw-call or triangle budget from it. Measured frame rate was 59-60 fps in headless Edge at 1280x720 on this GPU, not checked on an integrated laptop at 1080p.
- Lurch flinches take control away for about 0.9 s if a lurch at strength 0.65 or above (70 s and later) lands during the tutorial. This is intended as feel, but it could surprise a slow player.

## Requests for shared files
- src/core/Game.js (the fps / draw-call overlay): renderer.info is read after the post chain, so it reports 1 call / 1 triangle. Suggest setting renderer.info.autoReset = false, calling renderer.info.reset() once per frame before the scene render, and reading the counts after composer.render(). Reason: the performance target cannot be checked with ?debug=1 as it stands.
- src/player/ThirdPersonCamera.js (optional): a documented, writable minY (or a 'waterY' hint) so the level can keep the lens above the flood surface in deep water. Today I only raise the pitch.

## checksPass
true

## consoleClean
true

## lookAndFixRounds
5

## notes
Most of the views on the brief's look-at list are saved as PNGs in .shots/level1/ (r2-*, r3-*, r4-*, r5-*) and .shots/level1/e2e/. They cover the three wake-up shots, the hand-over, knee-deep wading, the door marker and prompt, trying the handle, the mash at 10%, 50% and 90%, the burst, the corridor end, emergency lighting at 100 s, chest-deep at 200 s, the breath meter, game over, pause and level complete. The steps-*.json files in that folder replay them through tools/shot.mjs.

How the level is put together:
- **Level1Cabin.js:** keeps the placeholder's documented contract and debug hooks exactly. `debug.setTime` also skips the lurches in between, so a jump does not fire them all at once.
- **IntroCutscene.js:** a cue list plus the three shots. It always ends at the same spot (`START_SPOT`), which restarts also use, so the chase camera has room to settle.
- **MashChallenge.js:** the DOOR_MASH rules as plain state. It takes 24 presses with no decay, with stages at presses 8 and 16.
- **script.js:** all tunable data: lurch times, the light and porthole curves, every line of dialogue, the objective texts, the music curve.
- **shots.js:** places a camera shot written in room coordinates into the tilted world, kept above the water.

Scripted beats only wait on the level's own clock, which stops while paused and is released on dispose. After every await the sequence checks that the level is alive and still in its phase, so dying, restarting or quitting mid-sequence is safe.

Level1State changes:
- The restart callback now passes `skipIntro` (the placeholder passed `restart` but checked `skipIntro`, so restarts would have replayed the wake-up).
- It fades in over 0.7 s after a restart and 2.2 s on first entry.
- It stops updating the level once it starts leaving, so no scripted beat (such as the results fade) can start under the fade-out.

Timing a first-time player should see: hand-over at 14.6 s with the water at 0.3 m. The tutorial takes 10-20 s, and the door fight 10-15 s. Escape lands around 40-70 s with the water knee-deep on the door side; the e2e run shows "Knee-deep (0.63 m)" at 1:00. Drowning needs depth over 1.6 m at his feet, which happens on the bed side only after about 180 s and on the door side after about 250 s, so nobody fails by surprise.

What I would do next: listen to the full mix, maybe add a short beat where the door shoves back at each stage, and frame the chest-deep camera better.

## Integration notes

