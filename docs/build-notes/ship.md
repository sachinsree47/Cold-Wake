# ship

## Summary
I built the real S.S. Meridian exterior and kept the hull.js / geo.js the previous engineer left (both were sound; I fixed and extended them). The hull is lofted from one half-breadth function: fine entry, near-vertical stem, flare, slight tumblehome, counter stern, rising sheer, raised forecastle and poop, and it runs down to the keel. Its 2048x512 canvas texture has riveted navy plating, a gold sheer stripe, oxide boot-topping, red anti-fouling and four porthole rows, with an emissive map that lights about 40% of the portholes (the C-47 porthole is always lit). The name is gilt-lettered on both bows, and the counter carries "MERIDIAN / PORT HALDEN". The hull has anchors, hawse pipes and a rubbing strake. On deck: planked decks, bulwarks with caps, windlass, capstans, chain links, bollards, hatches, winches, stowed derricks, ladders and rails. The starboard and port A-deck promenade galleries are walkable: 102 m long, 3.2 m wide, 2.61 m clear under the beams. Each has a planked floor, pillars, a balustered rail with a teak cap, an inboard wall with big glowing windows and doors, deck chairs, benches, lifebuoys and ceiling lamps. On the boat deck: eight lifeboats a side under radial davits with falls, three raked crimson funnels (white band, black tops, steam pipes, whistles, stays), cowl ventilators, glowing skylights, deckhouses, wheelhouse, bridge front and wings with red/green running lights. Foremast and mainmast carry the crow's-nest tub with a brass bell, shrouds, stays, a wireless aerial with lead-in, a yard, masthead and stern lights, and an ensign staff with flag. All lighting follows three electric circuits through a shared shader uniform. setLights scales every emissive, sprite and real light. setFlicker browns out and drops each circuit differently. The galleries are lamp-lit by an analytic lamp row in the shaders, so they glow warmly with only three PointLights (six on the whole ship). Effects use core/particles: coal smoke streaming aft or pale steam wisps when stopped, a bow wave, waterline foam and stern churn. There is also a flat foam wake ribbon laid on the sea along the stern's track. All effects live under ship.effects and move to the scene with attachEffects. showDamage reveals a torn, scraped gash at the impact point. The ship is 30 draw calls and about 75k triangles. Both the contract test and my extra test pass.

## Files
- src/world/ship/ShipExterior.js
- src/world/ship/hull.js
- src/world/ship/geo.js
- src/world/ship/kit.js
- src/world/ship/materials.js
- src/world/ship/paint.js
- src/world/ship/structure.js
- src/world/ship/fittings.js
- src/world/ship/effects.js
- src/sandbox/scenes/ship.js
- tools/smoke/ship-extra.mjs

## API additions
- effects: THREE.Object3D - parent of all particle systems and the wake ribbon; child of group until attachEffects()
- attachEffects(parent) - re-parent effects (normally to the scene) so smoke and wake trail a moving ship; clears live particles
- showDamage(k) - 0..1 opacity of the torn, buckled gash at the waterline at impactPoint
- setSea(sea) / opts.sea - anything with getHeightAt(x, z) in world space (the Seascape); the wake ribbon is laid on it
- prewarm(seconds = 10) - run the effects ahead so smoke and wake are fully formed on the first frame
- opts.effects = true - false skips building smoke and water effects (distant or static uses)
- opts.pointLights = true - false skips the six real PointLights
- lights: THREE.PointLight[] - the real lights (at most 6; userData.base is their full intensity)
- lightLevel, flicker, speed - current setLights / setFlicker / setSpeed values
- zoneLevels: THREE.Vector3 - live level of the forward / midships / aft circuits after flicker
- anchors.bowWaterline, sternWaterline - stem and sternpost where they cut the water
- anchors.wellDeckFwd, wellDeckAft - open standing spots on the well decks
- anchors.bridgeWing - end of the starboard bridge wing; anchors.wheelhouse - at the wheel
- anchors.poop - poop deck, facing aft; anchors.mastheadLight - the white masthead lamp
- anchors.boatDeckPort, promenadePort - port-side counterparts of boatDeck and the promenade walk
- Anchor orientation: local +Z is the way a person standing there faces. bowTip, forecastle, crowsNest, bell, bridge, boatDeck, bridgeWing and wheelhouse face the bow; stern and poop face aft; promenadeFwd faces aft along the walk and promenadeAft faces forward; railSpots children face +Z (the sea)

## Sandbox URLs
- /sandbox.html?scene=ship&cam=0,20,350&look=0,12,0&t=10&freeze=1&hud=0  (broadside starboard; cam=0,20,-350 for port)
- /sandbox.html?scene=ship&cam=190,4,110&look=40,10,0&t=10&freeze=1&hud=0  (three-quarter bow)
- /sandbox.html?scene=ship&cam=40,14.7,8.9&look=0,14.4,8.9&t=10&freeze=1&hud=0  (inside the starboard promenade looking aft; cam=-40,... looks forward)
- /sandbox.html?scene=ship&cam=62.3,28.7,0&look=120,8,0&fov=60&t=10&freeze=1&hud=0  (crow's nest looking over the bow)
- /sandbox.html?scene=ship&cam=68,30.5,6&look=62,27.8,0&t=6&freeze=1&hud=0  (lookout and bell from outside the nest)
- /sandbox.html?scene=ship&cam=95,1.5,45&look=76,2,8&t=10&freeze=1&hud=0  (impact view at the waterline)
- /sandbox.html?scene=ship&damage=1&speed=0&cam=95,1.8,32&look=74,0.5,8&t=4&freeze=1&hud=0&people=0  (showDamage)
- /sandbox.html?scene=ship&cam=-170,16,110&look=-40,12,0&t=10&freeze=1&hud=0  (three-quarter stern with wake)
- /sandbox.html?scene=ship&cam=-130,6,20&look=-96,9,0&t=10&freeze=1&hud=0  (stern lettering and wake)
- /sandbox.html?scene=ship&cam=-160,190,160&look=0,0,0&t=10&freeze=1&hud=0  (aerial)
- /sandbox.html?scene=ship&cam=10,30,40&look=-3,25,0&t=8&freeze=1&hud=0  (funnels)
- /sandbox.html?scene=ship&cam=70,22,26&look=45,17,4&t=8&freeze=1&hud=0  (bridge)
- /sandbox.html?scene=ship&cam=20,19,24&look=8,17,8&t=8&freeze=1&hud=0  (lifeboats)
- /sandbox.html?scene=ship&cam=150,30,170&look=0,12,0&lights=0&t=10&freeze=1&hud=0  (blackout; also &flicker=0.8, &speed=0 vs &speed=1)
- /sandbox.html?scene=ship&move=1&cam=110,40,260&look=110,10,0&t=10&freeze=1&hud=0  (sailing, effects attached to the scene)

## Known issues
- The stand-in Humanoids (someone else's module) can turn the whole frame black at some cameras. One example is /sandbox.html?scene=ship&cam=104,15,22&look=89,12.5,5&t=1&freeze=1: the same view renders correctly with &people=0, and with post=0 the image is fine, so a Humanoid material is very likely writing a NaN pixel that bloom spreads across the screen. The ship meshes themselves had zero-length normals (now repaired) and checked clean in-page.
- In one round the Humanoid module also printed 14 Canvas2D 'willReadFrequently' warnings. They disappeared with &people=0, and later runs no longer showed them. The ship code itself prints no warnings or errors.
- The bow wave and waterline foam are camera-facing particles. Seen from water level they read as soft puffs rather than a sheet of foam. The wake bulk is a flat ribbon, but it is a single fairly uniform stripe seen from high up.
- The wake ribbon follows Seascape.getHeightAt only when the Seascape is passed in through setSea / opts.sea. Without it the wake lies at world y = 0 and big swells can poke through it.
- Analytic gallery lamp light reaches only ship materials. Humanoids on the promenade are lit just by the three real PointLights, so a passenger halfway between two of them looks a little darker than the deck around them.
- The hull texture repeats every 98 m, so the porthole lit/dark pattern repeats once along the ship; a second lit 'C-47-like' porthole also appears at x = -60.
- Aerial wires and stays are 1-pixel LineSegments (same width at every distance). The gilt bow name is small and dim from far off on the shaded starboard side.
- The showDamage gash is subtle on the dark hull and is partly covered by the bow wave while the ship is moving at speed; it is easiest to read with setSpeed(0).

## Requests for shared files
- Humanoid owner (src/characters/**): please check for zero-length normals or NaN in the shaders. A NaN pixel makes UnrealBloom black out the whole frame; it reproduces at /sandbox.html?scene=ship&cam=104,15,22&look=89,12.5,5&t=1&freeze=1, which renders fine with &people=0.
- Optional, core/particles.js: a 'flat' option (quads lying in the XZ plane instead of facing the camera) would let the bow wave and waterline foam read as foam at grazing angles. I did not change it.

## smokePassed
true

## lookAndFixRounds
5

## consoleClean
true

## Integration notes
Construct with `new ShipExterior(game, { sea: seascape })`, or call `ship.setSea(seascape)` later, so the wake ribbon follows the waves. Add `ship.group` to the scene and call `ship.update(dt, time)` every frame. Do not change the group's scale. Its position, rotation and attitude are free (use core/attitude.js).

For a ship that really sails through the scene, call `ship.attachEffects(scene)` once. From then on the module measures the group's velocity: smoke and wake trail naturally, and a cut or teleport clears the effects. If the ship stays at the origin (the ocean or camera moves instead), leave the effects where they are: setSpeed(k) then simulates air and water streaming aft at k x cruise speed. Call `ship.prewarm(10)` after a cut so the smoke plume and wake are already formed. setSpeed eases toward its target over about 3 s; the first update snaps to it.

Lights: setLights(0..1) is a master dimmer for everything electric, including the red, green and white navigation lights. setFlicker(0..1) adds per-circuit brown-outs (forward / midships / aft boundaries at x = 19 and x = -26). Six PointLights sit near characters: three on the starboard promenade, one each at the forecastle, crow's nest and bridge. Opts { pointLights: false } removes them for distant shots.

The cinematic uses bloom { strength 0.8, radius 0.7, threshold 0.7 }, and the ship was tuned under it. Windows and portholes bloom gently.

Promenade dolly: the walk line is z = 8.9 at y = SHIP.deckY.promenade, from promenadeAft (x = -57.5) to promenadeFwd (x = 44.5). It is guaranteed clear from deck level to 2.5 m (tested). The camera at eye height 1.7 m looks good anywhere on it. railSpots holds 10 spots 0.5 m inboard of the rail (rail at z = 10.25, cap at 1.1 m); each child faces the sea, so copy its world position and rotation onto a Humanoid playing leanRail. Deck chairs and benches stand against the inboard wall (z 7.05 to 8.4), lifebuoys hang on every sixth pillar.

Crow's nest: the tub floor is at y = 27 with its centre at the crowsNest anchor (which faces the bow). The mast passes 0.75 m aft of the centre, so a lookout standing on the anchor is clear of it. The bell hangs at the bell anchor, on the starboard rim.

Impact: impactPoint is (78, 0, 8.5); the plating there is at z ~ 7.8, so an iceberg placed against the anchor just touches the hull. Call showDamage(k) after the scrape.

Useful extra anchors for cameras: bowWaterline, sternWaterline, bridgeWing, wheelhouse, wellDeckFwd, wellDeckAft, poop, mastheadLight.

Budget: 30 draw calls, about 75k triangles, plus three particle or ribbon draws for the effects.
