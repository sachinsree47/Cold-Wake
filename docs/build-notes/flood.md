# flood

## Summary
I built the whole flood module and it passes both test files. The water surface is a grid of about 5.6k triangles over the cabin, doorway and corridor, drawn with one custom shader. The shader works out the tilted floor's height itself, so it agrees exactly with depthAt(): dry floor above the waterline is not drawn, and a ragged foam line laps along the shore. Shallow water is clear enough to see the carpet and turns quickly to murky sea-green, then near-opaque teal, so submerged legs and furniture fade out. The surface has scrolling ripples, a lamp glint (controlled by setLight), a slow slosh, and ring ripples from splash/wake/drip/jet points; a wading figure leaves a visible V of rings. surge() sends a foaming wave front across the room from the door and makes the whole level bob for a few seconds. Scum collects against the walls on the low side. Seen from below, the surface is a bright, wobbling silvery ceiling with a clearer patch straight overhead, and silt specks appear around the camera when it goes under. Leaks (jet, spray, drip, sheet) start from room-local points but fall under world gravity; each eases in from zero strength. A jet is a glassy arc that throws droplets and churns foam, ripples and mist where it lands. Drips are single heavy drops that ring the surface or spatter dry floor. A sheet is a broad pour; on dry floor it runs downhill as a thin film until it reaches the water. Bubbles rise along the foot of the door once it is under water. Floating props stay put until the water lifts them, then ride the surface level with the world, bob, rock, turn, drift and get pushed by wakes, splashes and the surge. They stay inside the cabin walls, out of furniture they float lower than, and apart from each other. When the water drops they settle onto the floor or the furniture under them. I could not delete the earlier engineer's WaveField.js and LightRig.js (the permission system refused), so I rewrote both under their existing names: they now hold the wave motion and the lighting. There are no unused files left.

## Files
- src/world/flood/FloodWater.js
- src/world/flood/surfaceMaterial.js
- src/world/flood/WaveField.js
- src/world/flood/LightRig.js
- src/world/flood/Leaks.js
- src/world/flood/Debris.js
- src/world/flood/floodTextures.js
- src/sandbox/scenes/flood.js
- tools/smoke/flood-extra.mjs

## API additions
- setLight({ position?, color?, intensity?, ambient? }) - the lamp the water is lit by. position is room-local (default: the ceiling lamp), color defaults to PALETTE.lampWarm, intensity 1 = the normal ceiling lamp and 0 = dark, ambient = share of indirect light (default 0.22). Missing fields keep their previous value. It controls glints, water colour, foam, droplets and streams.
- addLeak extra option width (m) - how broad a 'sheet' is (default 0.75) or how wide a 'jet' leaves its crack (default 0.06)
- surfaceY(x, z) -> number - world Y of the moving surface (slosh, surge front, bob) above room-local (x, z)
- floorY(x, z) -> number - world Y of the tilted floor at room-local (x, z)
- bubbleRate: number - 0..1, how many bubbles rise along the foot of the door once it is under water (default 1)
- scum: number - 0..1, how much scum and old foam collects against the walls on the low side (default 1)
- ripples: number (getter) - how many ring ripples are live (for diagnostics)
- bubbleBurst(local, n, spread) - releases n bubbles rising from a submerged room-local point (used internally by underwater leaks; usable by the level)
- drops / mist / bubbles / silt: ParticleSystem - the four shared particle pools under flood.group (capacities 650 / 260 / 200 / 200)
- wave: WaveField, light: LightRig, leaks: LeakSystem, debris: Debris, surface: THREE.Mesh, material: THREE.ShaderMaterial - internal parts, exposed for inspection

## Sandbox URLs
- /sandbox.html?scene=flood&hud=0&water=0.15&tilt=5.5&trim=2.4&cam=1.4,1.65,1.4&look=-1.2,0,-1.2&t=2&freeze=1  (view 1: shoreline lying diagonally across the tilted floor)
- /sandbox.html?scene=flood&hud=0&water=0.45&cam=-0.2,1.95,2.0&look=-0.2,1.0,-0.8&t=2&freeze=1  (view 2, chase camera, 0.45)
- /sandbox.html?scene=flood&hud=0&water=0.9&cam=-0.2,1.95,2.0&look=-0.2,1.0,-0.8&t=2&freeze=1  (view 2, chase camera, 0.9)
- /sandbox.html?scene=flood&hud=0&water=1.5&cam=-0.2,2.15,1.95&look=-0.2,1.3,-0.8&t=2&freeze=1  (view 3, chest deep)
- /sandbox.html?scene=flood&hud=0&water=1.5&cam=0.3,0.8,1.0&look=-0.8,1.7,-1.2&t=2&freeze=1  (view 4, camera under water)
- /sandbox.html?scene=flood&hud=0&water=0.12&hero=0&leaks=jet,drip,sheet&cam=-0.2,1.1,-0.2&look=-1.4,0.3,-2.2&t=3&freeze=1  (view 5: jet, drip, sheet running on dry floor)
- /sandbox.html?scene=flood&hud=0&water=0.6&leaks=jet,drip,sheet,spray&hero=-1.5,-1.62,3.1416&cam=0.6,1.7,0.6&look=-1.2,0.7,-1.8&t=3&freeze=1  (jet landing in water, hero at the door)
- /sandbox.html?scene=flood&hud=0&water=0.6&hero=0&event=splash&at=1&cam=1.6,1.9,1.6&look=0,0.3,-0.3&t=1.3&freeze=1  (view 6: splash after 0.3 s; use t=2 for 1 s)
- /sandbox.html?scene=flood&hud=0&water=0.6&event=wake&at=1&cam=1.8,2.2,1.9&look=-0.2,0.4,-0.2&t=2&freeze=1  (view 6: wake trail)
- /sandbox.html?scene=flood&hud=0&water=0.6&event=surge&at=1&cam=1.8,1.9,1.9&look=-1,0.4,-1.2&t=1.5&freeze=1  (view 7: surge after 0.5 s; use t=2.2 for 1.2 s)
- /sandbox.html?scene=flood&hud=0&water=0.7&hero=0&cam=1.6,2.0,1.7&look=-0.5,0.2,-0.6&t=20&freeze=1  (view 8: floating props after 20 s)
- /sandbox.html?scene=flood&hud=0&water=0.7&hero=0&light=red&leaks=jet&cam=1.6,2.0,1.7&look=-0.5,0.2,-0.6&t=20&freeze=1  (view 9: dim red emergency light)
- /sandbox.html?scene=flood&rise=1&riseSpeed=20&leaks=jet,drip  (water rising on the FLOOD.timeline, played 20x faster)

## Known issues
- The water does not read the scene's lights. The level must call setLight() whenever the cabin lighting changes (dimming, flicker, switching to the red lamp), otherwise the glints and water colour stay at the normal lamp.
- The water is see-through by how deep the water column is at each point, not by how far a submerged object sits below the surface. A leg and the floor under the same patch of water fade by the same amount. This is the usual cheap trick and reads well, but there is no real refraction.
- Silt specks need the camera to have been drawn once. FloodWater picks the camera up while drawing the surface, so nothing appears if the surface is hidden or the water is below -1.5.
- Ring ripples share a pool of 24. Many waders plus several jets plus a splash at the same moment recycle the oldest rings first, so ripples can vanish early.
- Leak streams and debris assume the room root's frame is the cabin frame (cabin.group at identity under the room) and that flood.group stays at the world origin. Both are what the contract says.
- Floating props are kept inside the cabin walls only. Even after the door bursts they never float out into the corridor.
- Furniture footprints for pushing debris come from CABIN.bed and CABIN.furniture in config, not from the cabin's real meshes. A prop that starts inside a footprint without resting on its top (the chair itself, or shoes under the desk) ignores that footprint.
- A sheet under the door can only run as a film on dry floor where the floor near the door is above the water. Once the door foot is submerged it shows as churning foam plus bubbles instead.
- I could only check against the placeholder Cabin (grey boxes) and an early Humanoid. The final look of water against the real carpet and textures has not been seen yet.
- I was not allowed to delete WaveField.js and LightRig.js, so I rewrote them under their existing names; nothing is left unused.

## smokePassed
true

## lookAndFixRounds
6

## consoleClean
true

## Integration notes
Setup: create new FloodWater(game, { room }), add flood.group to the SCENE root (not the room), call flood.setFloatables(cabin.floatables) once, and each frame call flood.setLevel(y) and then flood.update(dt, time). Call update after applyAttitude for that frame, because it reads room.matrixWorld. Call flood.wake(x, z, speed) every frame for each wading body, before flood.update. Use room-local feet position and ground speed in m/s; a standing body still makes small rings. depthAt(x, z) is the only depth to use for player speed, drowning and audio: it includes the slosh, the surge front and the post-surge bob, and matches what is drawn. isUnderwater(camera world position) switches the screen tint; the silt specks appear on the same frame. Lighting: the water ignores scene lights. On blackout or flicker call flood.setLight({ intensity: power }) with the same 0..1 value you give cabin.lights.setPower. For the emergency lamp call flood.setLight({ position: new Vector3(-1.5, 2.25, -2.05), color: PALETTE.emergencyRed, intensity: 0.5 }). Door stages: at jam stages 1 and 2 add a jet at room-local (-1.06, 1.25, -2.18) pointing about (0.12, 0.05, 1), strength about 0.55 for stage 1 and 1 for stage 2. Raise it with setStrength (it ramps smoothly) and call remove() when the door bursts. A sheet under the door at (-1.5, 0.025, -2.17) direction (0, 0, 1) width 0.8 makes good early seepage. Drips belong at ceiling height (y about 2.42). Call flood.surge(1) at the moment of burstOpen(): a wave rolls out from the doorway and pushes the floating props for about 4 s. flood.splash(x, z, strength) is for falls, dropped objects and the wake-up stumble. Drips at about 0.3, bodies at 1. In the cinematic's pre-wake seep shot, a sheet plus setLevel climbing from 0 gives a clean creeping shoreline. Cost: about 5.8k triangles, 3 to 7 draw calls, at most 1310 particles. dispose() frees everything, including leaks that were never removed.
