# film

## Summary
I built the real opening film: 88.6 s long, skippable, 14 shots, ending on Elias asleep in his flooding cabin with no wake-up shown. I also built the title-screen backdrop. Both acceptance flows pass (title and film), the console is clean on every run, and Node imports all four of my entry files without errors.

How it is built: everything is set up once in build(). The sea stage has the Seascape, the ShipExterior with attachEffects(scene), the Iceberg, 14 passengers, the lookout and the falling ice. The cabin stage has the Cabin, the hero and the FloodWater in a tilted room root. The director is an ordered shot list (shots.js); each shot positions the camera as a pure function of film time. Alongside it is a cue sheet of one-off events (sounds, narration, cards, fades, the impact and shakes) that fire as the playhead crosses them.

The ship's position is the real integral of authored speed and turn-rate curves (ShipPath), computed once into a table. The berg is placed so her starboard bow meets it at the impact point at the moment of impact. After that, a precomputed outward push lets the hull grind along the ice face without passing through it. Actors are driven by cue sheets, so seek(t) restarts each animation clip and advances it to the right point. seek(t) also restores ambience, music and fade, and re-shows a card or subtitle with the time it has left. Only particles, the floating props and sounds depend on what played before.

The film, beat by beat:
1. Card on black (Winter, 1913 / The Northern Sea / 11:40 PM). The sea fades up underneath.
2. The Meridian silhouetted on the glitter road while the camera cranes up, with two lines of narration.
3. An eye-level dolly along the starboard promenade among couples strolling both ways, people leaning on the rail and two talking pairs, with the waltz and the 'deck' ambience.
4. A push in on the C-47 porthole, then a cut inside to the calm cabin with Elias asleep and a line of narration.
5. The crow's nest as a pale fog bank rolls in. The berg resolves out of it, then the sting, a close-up of the lookout pointing, three bells, "Iceberg! Dead ahead!" and the tension music, followed by the berg from his eye line.
6. Low on the water ahead of the ship: she turns, too slowly.
7. The collision. A world-fixed camera at the waterline watches the hull drive into the ice face, with impact, scrape, crack, rumble, heavy shake, spray, lights flickering and the damage showing. From the bridge wing, the berg towers alongside and chunks crash onto the forecastle and into the sea. Back on the promenade, passengers stumble and flinch.
8. Aftermath, wide: engines stopped, steam venting, the ship listing and settling by the bow, the berg astern in the fog, and "Below the waterline...".
9. C-47 flooding: the room tilts to Level 1's starting angle and the water creeps from a dry floor up to FLOOD.timeline[0] (0.3 m), under a flickering lamp. A close-up of Elias still asleep, the last line, then a fade to black and finished.

Title: the camera rides low on the water on the side away from the moon. The ship is in three-quarter view, silhouetted on the glitter road, low and to the left. That keeps her clear of the lettering and the BEGIN button at both 1280x720 and 1920x1080. The ship stays in place (the smoke shows her way), and I checked the composition at both sizes. It uses the 'title' ambience and music; TitleState's hand-over to the cinematic is unchanged.

Safety and cost: skip() fades out in 0.45 s and then sets finished. dispose() releases every set and is guarded, so a pending fade can never touch the game afterwards. I tested a backward seek (from flooding back to calm) and a skip in the middle of the collision; both were clean, with no rumble left over. Draw calls are about 310 on the promenade (most of them the passengers) and about 38 in the collision shots. The headless runs held 58 to 60 fps.

## Files
- src/cinematic/IntroCinematic.js
- src/cinematic/TitleBackdrop.js
- src/cinematic/SeaStage.js
- src/cinematic/CabinStage.js
- src/cinematic/shots.js
- src/cinematic/timeline.js
- src/cinematic/script.js
- src/cinematic/ShipPath.js
- src/cinematic/Actor.js
- src/cinematic/IceFall.js
- src/states/CinematicState.js
- src/states/TitleState.js

## Known issues
- The end of the porthole push (around 32-33.5 s) is moody but a bit abstract: up close, the lit portholes bloom into soft orange blobs on dark plating. I widened the final framing and added a cool fill light (SeaStage.fill) so the plating reads, but the shot is still the weakest in the film.
- The lit portholes in the foreground of the waterline collision shot also bloom into large orange spots, a side effect of the ship's glow sprites at close range.
- Cheats a director would allow: the berg is moved well astern for the aftermath wide (setBergAstern), and in the crow's nest the berg is about 190 m away, hidden by a fog bank that thins on cue rather than by distance. Both happen across cuts, so nothing pops on screen.
- The spray and ice dust where the berg grinds along the hull read best in the first second after impact and are modest after that. The falling chunks are faceted low-poly lumps and read as small blue blocks from the bridge-wing camera.
- The drifting shoe in the flooding cabin is not clearly featured. The water spreading across the carpet reads well in the low wide shot, but the close-up on Elias does not show the water.
- The promenade shot costs about 310 draw calls, mostly from the 14 passengers (18-20 meshes each). The headless runs held 58-60 fps on this machine's GPU, but I have not measured it on an integrated laptop GPU.
- The ?debug=1 overlay shows '1 calls' because it reads renderer.info after the last post pass. I measured draw calls by rendering the scene once by hand.
- SeaStage and IceFall import halfBeam and deckY from src/world/ship/hull.js. Those are pure functions but not part of ShipExterior's documented header API, so the hull owner should keep their signatures stable.
- The narration and Lookout subtitles are quite small and dim at 720p. That is the UI's subtitle style, not something set by the film.

## Requests for shared files
- src/core/Game.js: the ?debug=1 overlay reports renderer.info after the composer's last pass (always about 1 call / 0 triangles). Suggested change: in Game.render(), before composer.render(), set renderer.info.autoReset = false and call info.reset(); read the stats after the RenderPass, or sum them over the frame. The overlay would then show the scene's real draw calls and triangles.
- src/world/ship (owner): if hull.js is ever restructured, please keep halfBeam(x, y) and deckY(x) exported. The cinematic uses them to keep the iceberg against the plating and to land ice chunks on the forecastle.
- Optional, src/core/shake.js: an apply(camera, { offsetScale, angleScale }) option would let distant exterior cameras reuse the shared shake. IntroCinematic._shake re-implements the same noise with per-shot scales for now.

## checksPass
true

## consoleClean
true

## lookAndFixRounds
7

## notes
To review the film, use ?start=cinematic&mute=1&t=<s>&speed=0.01 (add &hud=0 for clean frames). Shot start times are in src/cinematic/timeline.js:
- 0 voyage (card until 5.5)
- 17 promenade
- 29.5 porthole
- 33.5 calm cabin
- 41.5 crow's nest (sighting at 49.4)
- 54 turn
- 60.4 waterline collision (impact at 61.0)
- 63.6 bridge wing / forecastle ice
- 66.4 promenade lurch
- 69.4 aftermath
- 78.5 cabin flooding
- 87 fade-out; ends at 88.6

Best views: about 20 s (promenade with a rail-leaner in the foreground), 49-51 s (the berg out of the fog, then the lookout pointing), 61.4 and 61.9 s (two frames 0.5 s apart confirm the hull motion and the shake), 63.8 s (berg alongside the bridge wing with chunks in the air), 74 s (listing ship, steam, berg astern), 81 s (water creeping across the carpet).

Timings and tuning are kept in a few places:
- Shot frames and the cue sheet: shots.js.
- All text, built from STORY (number words and the card time of 11:40, twelve minutes before impact): script.js.
- Speed, turn, fog and the crowd layout: tables at the top of SeaStage.js.

I did not change TitleState; its contract and hand-over were already right. CinematicState no longer fades in by itself, because the film drives every fade from its cue sheet.

Level hand-over: the last film frame uses attitudeAt(0) for the room tilt and water at FLOOD.timeline[0], so it matches Level 1's first frame. Level 1 still calls cabin.setState('flooding') itself.

Next steps I would take:
- Rebuild the end of the porthole push as a cross-dissolve, or as a shot from inside looking out through the porthole.
- Add a second spray emitter at the waterline that keeps running through the scrape.
- Give the flooding shot a slow pan onto the floating shoe.
- Trim passenger cost by hiding figures beyond about 25 m from the camera.

## Integration notes

