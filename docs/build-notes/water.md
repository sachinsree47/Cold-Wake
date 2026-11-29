# water

## Summary
The cabin flood now reads as cold, glossy sea water instead of green carpet. I rewrote the surface shader (src/world/flood/surfaceMaterial.js) and made small additions to WaveField, LightRig, FloodWater and the sandbox scene. What changed on screen:
- Output is premultiplied (blend One / OneMinusSrcAlpha), so reflections and glints add light on top of water you can still see through.
- Fresnel: steep views see down to the carpet; grazing views mirror the room.
- The room is reflected from an analytic model: a ray against the cabin box, with dark wainscot below the dado rail, wallpaper above, a highlighted rail, the door, the wardrobe, the plank ceiling with the lamp's warm pool, and a faint moonlit porthole. The reflection blurs with distance and is pushed slightly cold so it reads as sea water, not mud.
- The ceiling lamp, the nightstand lamp and the porthole show as reflected discs with a warm halo, plus a column stretched toward the viewer that breaks into wobbling bars on the ripple crests. The ceiling lamp's mirror point is usually just below the frame, so it is the column that puts the lamp's light streaks on screen from the gameplay camera.
- Murk follows the refracted path: clear for the first few centimetres, quickly murky, near-opaque past about 1 m. The body colour is cold blue-green, brighter in the lamp's pool and lit by the lamps' colour.
- Slow broad swells were added on top of the existing ripples, rings, boils and surge.
- Contact lines: a hair-thin bright meniscus and a ragged, lapping lace of foam where the water meets the walls, the door (around the jambs once it is open), the corridor walls and the furniture. Furniture footprints come from CABIN in config, and each piece only counts while the waterline is within its own height, so submerged or open-legged furniture (bed frame, armchair legs, desk legs) behaves correctly.
- Each wading body gets contact foam matched to the depth (two leg rings, then hips, then neck), a bow bulge and a V wake with cross ripples. This uses a new BODY_COUNT=4 bodies uniform (x, z, heading, smoothed speed) built from the existing wake trackers.
- Lighting: the default is the warm ceiling lamp plus the nightstand lamp, which follows the key's intensity while the key stays warm and switches off when the key turns red. The red emergency lamp gives a dark sea with red streaks, and near darkness keeps a cold fill and the moonlit porthole glint.
- The footstep foam boil was softened.
The public API is unchanged in meaning. Additions: setLight({ bedside }) and flood.doorOpen (surge() sets it).

## Files
- src/world/flood/surfaceMaterial.js
- src/world/flood/FloodWater.js
- src/world/flood/WaveField.js
- src/world/flood/LightRig.js
- src/sandbox/scenes/flood.js
- tools/smoke/flood-extra.mjs

## Known issues
- Performance is not properly measured. On this machine at 1080p, headless frame times were too noisy to separate the water's cost: the same scene read 57.9 fps with water, 58.5 without, then 44.2 with water again. Fully warmed up, the full shader reached about 59 to 60 fps. The fragment shader now adds a box ray test, three lamp glints, about 12 footprint distance checks and a 4-body loop on top of the original 24-ripple loop. It has not been checked on a real integrated-GPU laptop.
- With the camera only a few centimetres above the surface, or at 1.5 m depth where the wainscot is underwater, the grazing mirror is mostly reflected wallpaper and reads a little olive. This is physically plausible, and the cold tint (REFL_TINT) limits it.
- The reflected room is a box: furniture other than the wardrobe and door is not mirrored, and the swinging pendant's reflection stays at the fixed CABIN.anchors.ceilingLamp position.
- Contact lines use config footprints and hand-copied height bands from the cabin's furniture build (bed rails at 0.33 m, armchair base at 0.08 to 0.66 m, desk top). If the cabin builder changes those shapes, the lines will drift. The knocked-over desk chair and the floating props get no contact line.
- Body contact assumes legs side by side across the heading; mid-stride the two leg rings can sit a few centimetres off the real legs. Contact only exists for bodies that call wake() every frame (Level1Cabin does).
- Submerged objects still fade by water-column depth, not by their own depth below the surface (unchanged from the original design).
- From below, the surface is still the original bright silvery ceiling; it was only adapted to premultiplied output and not re-tuned.
- The doorway foam line switches to the jambs only after surge() (or setting flood.doorOpen = true). A door opened any other way keeps a faint line across the threshold.

## checksPass
true

## consoleClean
true

## lookAndFixRounds
7

## notes
Verification: node tools/smoke.mjs flood passes (35 checks). node tools/smoke.mjs flood-extra passes (25 checks; I added 7 covering body upload, heading, body timeout, the bedside auto mode and doorOpen). node tools/e2e.mjs --only level passes with a clean console, and every shot.mjs run printed no errors or warnings.

Look-and-fix shots are in .shots/floodlook/ (r1 to r7 plus e2e/). They cover levels 0.15, 0.35, 0.6, 1.0 and 1.5 from the chase camera, standing eye height toward the door, straight down, red emergency lamp, power off, jet, splash, wake, surge, under water and the waterline. The best views to judge it:
- /sandbox.html?scene=flood&hud=0&tilt=4&trim=1.5&freeze=1&t=4&water=0.6&cam=-1.6,1.66,1.6&look=0.6,0.5,-1.4 (lamp light column and mirrored door and wardrobe)
- the same with water=1.0&cam=-0.2,1.95,1.9&look=-0.2,0.9,-0.8
- light=red&leaks=jet
- the game itself at /?start=level1&nointro=1&mute=1; .shots/floodlook/e2e/04b-wakeup-6s.png shows the low wake-up shot.

The sandbox has a new light=dark option, and a standing hero now calls wake() every frame so his contact rings show.

Main tuning knobs, all in surfaceMaterial.js:
- uShallow / uDeep: body colour
- the 2.8 factor in murk: murkiness
- the fresnel power (4)
- REFL_TINT: how much room reflection shows
- column gain (1.6) and spread (de*de*5.0) in lampGlint: lamp streaks
- the glints * (fres + 0.1) floor: lamp visibility at low fresnel
- fringe width (0.016 + 0.045*ft2.g^2) and meniscus sharpness (90): contact lines

Level1Cabin already calls setLight and wake correctly. With its current setLight calls, the nightstand glow automatically follows the ceiling lamp and goes off under the emergency lamp, so no level change is needed. Next I would profile on a real integrated GPU and, if needed, drop the porthole glint or fold the two lamp lobes into one pass.

## Integration notes

