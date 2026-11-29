# cabin

## Summary
I built the whole Level 1 set: stateroom C-47 and the C-deck corridor, procedural and in the cabin-local frame, keeping to the CABIN numbers. The room has red patterned carpet with a border and a worn centre rug, mahogany wainscot with a dado rail, rosebud-motif cream wallpaper, a crown moulding, and a white tongue-and-groove ceiling with two beams, painted pipes and a valve. The +Z hull wall is riveted white plate with frames, a riveted doubler ring and a brass porthole, a hinged deadlight swung open, dog clamps and a small radiator. Furniture: brass bed (flat lying area at exactly 0.62, pillow at pillowX, blanket thrown over the foot rail), wardrobe with a mirror door and a LIFE BELTS box, nightstand with shaded lamp, alarm clock at 11:55, tumbler and book, writing desk with gallery, pigeonholes, blotter, letters, inkwell, pen and framed photo, bentwood chair, armchair, labelled steamer trunk, and a washstand with marble top, basin, jug, towel rail and mirror. Also an overcoat and scarf on the hooks, a framed sea painting, a light switch and a caged emergency lamp. The corridor has white panelled walls, a mahogany handrail, lino and runner, pipes and a cable tray, two caged lamps (B is unreliable), doors C-45/46/48/49, a C-47 plate on our door, a BOAT DECK sign with a forward arrow opposite our door, a deck plan and a fire bucket, and both ends fade to black. The door is a real panelled leaf with a lever and escutcheon. It shudders and the handle works on rattle; on shove the leaf bows and jumps outward (shader bow) with dust and paint flakes. Stage 1 cracks and splinters the casing, stands 2.5 degrees ajar and shows a light leak; stage 2 splits the panels, adds longer splinters, a hanging handle, 7 degrees ajar and a brighter leak. burstOpen swings to 100 degrees with bounces and flying splinters. The 'door' collider blocks until burstOpen. Lighting: a downward spot in a swinging pendant (the ceiling gets a painted glow pool so it never blows out), a bedside spot, a red emergency point light and a hemisphere fill that falls to a cold, still-readable blue at power 0. The corridor is lit mostly by a per-pixel painted lamp light in its own materials, so nothing leaks through the cabin walls, plus two short downward spots. Fittings glow in proportion to power and bloom. There are calm and flooding moods and poses, jolt (pendant swings, painting knocks askew, dust sifts down), 10 floatables, and a porthole shader for sea below, at and above the glass (bubbles). The set is 67 meshes and about 31k triangles. The earlier engineer's GeoBatch.js was kept, extended and is used everywhere; there are no orphaned files.

## Files
- src/world/cabin/Cabin.js
- src/world/cabin/CabinDoor.js
- src/world/cabin/CabinLights.js
- src/world/cabin/materials.js
- src/world/cabin/paint.js
- src/world/cabin/build/GeoBatch.js
- src/world/cabin/build/room.js
- src/world/cabin/build/furniture.js
- src/world/cabin/build/corridor.js
- src/world/cabin/build/porthole.js
- src/world/cabin/build/props.js
- src/sandbox/scenes/cabin.js
- tools/smoke/cabin-extra.mjs

## API additions
- Cabin.state: 'calm' | 'flooding' - the last setState (the cabin starts 'calm'; opts.state sets the initial one)
- Cabin.setCeilingVisible(bool) - hides the cabin and corridor ceilings and the pendant lamp (plan views)
- Cabin.outsideSea (getter) - current outside sea level (cabin-local y) seen through the porthole
- Cabin.corridor / Cabin.corridorCeiling / Cabin.ceiling / Cabin.chair / Cabin.painting - Groups for the corridor set and the movable dressing
- Cabin.fx = { dust, chips } - the cabin's ParticleSystems (children of cabin.group)
- Cabin.mats - the material set (internal, released by dispose)
- floatables[i].poses = { calm, flooding } - pose table; setState moves the props into a pose and updates restY
- CabinLights.setCorridorPower(0..1) - the corridor lamps (separate circuit; lamp B always flickers a little)
- CabinLights.setMood(state) / kick(strength) - used by setState / jolt
- CabinLights.power / flicker / emergency / corridorPower - current settings (read-only)
- CabinLights.main / bedside / emergencyLight / ambient / hallLights / pendant / bowlMat / shadeMat / emGlobeMat / hallMats - the real lights, the swinging lamp group and the glow materials
- CabinDoor.jamStage - 0..2, 3 once burst; setJamStage(0) resets the damage (restart)
- CabinDoor.angleDeg (getter) - leaf angle in degrees
- CabinDoor.handle / lever / leak / spill / frameDamage / leafDamage - handle pivots, the light-leak strips and the staged damage groups
- Module exports: Cabin.js re-exports CabinDoor and CabinLights

## Sandbox URLs
- /sandbox.html?scene=cabin&shot=plan&t=1&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=bed&t=1&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=door&t=1&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=game&t=1&freeze=1&hud=0  (also game-fwd, game-aft, game-hull)
- /sandbox.html?scene=cabin&shot=doorgame&door=1&t=1.5&freeze=1&hud=0  (door=0|1|2|shove|rattle|burst; gameplay camera 2 m behind doorStand)
- /sandbox.html?scene=cabin&shot=doorclose&door=burst&t=0.2&hero=0&freeze=1&hud=0  (mid-swing; t=2.5 for settled)
- /sandbox.html?scene=cabin&shot=doorclose&door=shove&t=1.5&hero=0&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=through&door=burst&t=2.5&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=corridor-fwd&door=burst&t=2.5&freeze=1&hud=0  (and corridor-aft)
- /sandbox.html?scene=cabin&shot=game-fwd&state=calm&t=1&freeze=1&hud=0
- /sandbox.html?scene=cabin&shot=game&power=0&emergency=1&t=1&freeze=1&hud=0  (power=0.3, flicker=1, corridor=0..1)
- /sandbox.html?scene=cabin&shot=porthole&t=1&freeze=1&hud=0  (sea=1.6 halfway, sea=2.4 underwater)
- /sandbox.html?scene=cabin&shot=desk&t=1&freeze=1&hud=0  (nightstand, washstand, wardrobe)
- /sandbox.html?scene=cabin&shot=bed&water=0.6&t=2&freeze=1&hud=0  (with the FloodWater module)
- /sandbox.html?scene=cabin&shot=game&jolt=1&t=2&freeze=1&hud=0

## Known issues
- No real-time shadows: contact shadows and corner occlusion are baked into vertex colours, so props moved by FloodWater do not cast shadows.
- The door's light leak is an additive strip just in front of the latch edge plus a soft floor spill. It reads well from the gameplay camera, but it is an effect, not real light through the gap, and it shows from any angle while the leaf is ajar.
- At 100 degrees open, the leaf's hinge edge cuts about 1.5 cm into the corridor-side hinge casing (hard to see).
- Particles (dust, flakes, splinters) have no floor collision. Their short lifetimes hide most of the sinking, but a few splinters drop through the carpet.
- The blanket hangs over the foot rail in both states, because the lying area must stay flat. In the calm cinematic shot the sleeping hero is therefore uncovered.
- setOutsideSea values between about 0.25 m under the porthole centre and the lower glass edge show the distant horizon view (physically right, but no visual change in that range).
- At power 0 with no emergency lamp the room is dark blue and readable but quite dim. The fill floor is set by the 0.3 hemisphere intensity in CabinLights.update if the level wants more.
- The emergency lamp blooms strongly when the camera is close to the door.
- The corridor is lit mainly by a shader term in its own materials: other modules' lights add to it, but scene fog and the level's bloom settings change how bright it reads. It was tuned with the bloom used by Level1Cabin (strength 0.35, radius 0.5, threshold 0.85).
- Cabin.dispose() also disposes the shared cached canvas textures (cabin:*); a Cabin built later re-uploads them automatically.
- makeMaterials creates a full set of 16 material objects for each of the room, corridor and ceiling sets; the unused ones are never compiled but do exist.

## Requests for shared files
- src/core/textures.js: paintNoise reads the canvas back with getImageData, which makes Chrome log a 'willReadFrequently' warning once a canvas has been read several times. It also ignores canvas transforms and clips, so it noises the whole canvas instead of the current region. Suggestion: create canvases in makeCanvasTexture with getContext('2d', { willReadFrequently: true }), or have paintNoise draw a noise layer with drawImage. I did not use it; the cabin painters use their own read-back-free version.

## smokePassed
true

## consoleClean
true

## lookAndFixRounds
8

## Integration notes
ORDER: call cabin.setState('calm'|'flooding') BEFORE flood.setFloatables(cabin.floatables) and before the water reaches the props. setState moves the floatables into that state's pose and updates restY; after that the cabin never touches them. The cabin starts 'calm'. Level1Cabin's order (setState('flooding') then setFloatables) is already right.

DOOR: setJamStage(1|2) on each mash stage (it plays its own crack burst of dust and splinters when the stage goes up) and shove(0.5..1) on every F press. Each shove bows the leaf, jumps it 1-2 degrees outward, briefly brightens the light leak and puffs dust. rattle() is for the first try at the handle. burstOpen() disables the 'door' collider immediately: the leaf reaches about 100 degrees in about 0.25 s, bounces and settles within about 1.5 s (isOpen once settled), so the hero can walk out at once. For a restart, setOpen(0) plus setJamStage(0) restores the intact, shut door. getHandlePosition() is about 2 mm from the config handle point, on the cabin-side lever. Since the leaf swings out, the handle moves with it.

LIGHTS: lights.setPower / setFlicker / setEmergency as contracted. The corridor has its own setCorridorPower (default 1; lamp B always flickers a little; the light leak through the crack follows it). At power 0 a cold blue fill remains. Call jolt(strength 0.5..2) on each lurch of the ship; it swings the pendant, and the main light really swings with it. The cinematic's calm shot should use setState('calm') with power 1.

PORTHOLE: setOutsideSea(localY): null is the normal waterline far below (distant horizon with moon glints); around PH.y (1.6) the waterline slaps across the glass; above PH.y + radius it is murky water with bubbles. Feed it the outside sea level in cabin-local y (for example from the ship's sinking depth).

COLLISION: walls (tag 'wall'), furniture (tagged by name; low pieces are low boxes), 'coat', 'door', 'corridor', and camera-only 'floor' / 'ceiling' boxes. The corridor is closed at x = -7 and x = 5; both ends are painted black so the passage reads as continuing.

RENDERING: everything is a child of cabin.group (particles included), so it tilts with the room root. Materials are Lambert/Phong with vertex colours and take scene fog normally. Bloom was tuned with strength 0.35, radius 0.5, threshold 0.85. setCeilingVisible(false) is useful for overhead debug views.
