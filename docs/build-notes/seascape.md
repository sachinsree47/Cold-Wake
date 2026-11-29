# seascape

## Summary
I built the full night seascape and the iceberg. I kept and checked the previous engineer's wave model, ocean and sky, then wired them into the contract file and finished them. The ocean is one nested-grid mesh, about 64k triangles: 0.6 m cells under the camera, doubling with each ring, plus a flat apron out to about 8 km. It snaps to the camera in 4.8 m steps. Six directional trochoid-style waves run from a 104 m swell down to 5.4 m chop, about +/-0.85 m at scale 1, and the GPU and getHeightAt evaluate the same formula. Shading is per pixel: analytic wave normals plus four scrolling painted ripple layers, a Fresnel reflection of the sky, a scatter term on wave faces turned toward the moon, and a moon-glitter road that breaks into separate sparkles near the camera and blends into a smooth road toward the horizon. FogExp2 fades the water into the sky's horizon colour, so there is no horizon seam. The sky is a dome drawn on the far plane: the zenith grades down to a horizon band that is the fog colour itself, with a moon halo, a Milky Way band with a dark rift, and thin cloud streaks low on the horizon. About 4,000 crisp twinkling point stars sit on top. The moon is a painted gibbous disc that only ever adds light. Moonlight is a DirectionalLight from moonDir with a dark-blue HemisphereLight fill. setFog moves the scene fog, the background and the horizon band together; thick fog fades the stars and dims the moon. The iceberg (new file Iceberg.js) is five merged, flat-shaded lumps: a massive cliff-sided plinth, an off-centre leaning summit with a sheer overhanging cliff facing local -X, a second spire, a shoulder and a low flat shelf, with a wave-cut notch at the waterline. It uses vertex-colour albedo (whiter tops, blue walls, deep-blue undersides, veins, a wet foot) over a painted ice texture with strata and hairline cracks. It also has a one-draw-call waterline skirt: a turquoise underwater mass plus foam and slush that ride the exact rendered swell. Seven bobbing growlers are instanced. The whole berg is about 2.75k triangles and identical for a given seed. createIceChunk makes a jittered icosphere sliced by cleavage planes. IceField is an optional brash-ice field.

## Files
- src/world/seascape/Seascape.js
- src/world/seascape/Iceberg.js
- src/world/seascape/Ocean.js
- src/world/seascape/Sky.js
- src/world/seascape/waves.js
- src/world/seascape/paint.js
- src/sandbox/scenes/seascape.js
- tools/smoke/seascape-extra.mjs

## API additions
- sea.moonLight: THREE.DirectionalLight - cool moonlight from moonDir (castShadow off)
- sea.ambient: THREE.HemisphereLight - dark blue sky / near-black sea fill
- sea.waveScale: number - current wave scale (read only; set with setWaveScale)
- sea.fogDensity: number, sea.fogColor: THREE.Color - current fog settings (read only; set with setFog)
- sea.maxWaveHeight: number (getter) - highest crest the current wave scale can reach (about 1.0 m at scale 1)
- sea.getSurfaceAt(x, z, time = sea.time, out = {}) -> { height, dx, dz } - height plus slopes, for tilting floating objects
- sea.ocean (Ocean) and sea.sky (Sky) - the parts (mesh, materials, uniforms), for special cases
- sea.skyUniforms - shared sky uniforms (uHorizon is the fog colour)
- attach(scene) also sets scene.userData.seascape = sea (removed again by dispose), so ice finds its sea automatically
- Iceberg opts.sea: Seascape - optional explicit sea for wave clock and scale
- berg.body, berg.skirt, berg.growlers - the body Mesh, the waterline skirt Mesh (underwater mass plus foam), the InstancedMesh of growlers
- berg.material, berg.skirtMaterial - the shared ice Lambert material and the skirt ShaderMaterial (uGlowColor / uFoamColor uniforms can be retinted)
- berg.contour: Float32Array - waterline radius in 72 directions
- berg.waterlineRadius(angle) -> number - local distance from the origin to the waterline (angle measured from local +X toward +Z)
- berg.time - the berg's own wave clock (used when a time is passed to update or when there is no sea)
- Iceberg.update(dt, time?) is optional: without a time it follows opts.sea or the scene's Seascape
- export IceField: new IceField({ seed = 3, count = 60, radius = 30, size = [0.25, 1.1], sea? }) with group, floaters, update(dt, time?), dispose() - a brash-ice field bobbing on the swell
- Iceberg and IceField are also exported from Seascape.js (re-exported from Iceberg.js)

## Sandbox URLs
- /sandbox.html?scene=seascape&cam=-40,2,60&look=-490,195,-730&t=2&freeze=1&hud=0  (view 1: low, along the glitter road to the moon)
- /sandbox.html?scene=seascape&cam=-150,30,120&look=-600,40,-700&t=2&freeze=1&hud=0  (view 2: 30 m up, toward the moon)
- /sandbox.html?scene=seascape&cam=-150,30,120&look=300,10,900&t=2&freeze=1&hud=0  (view 2: 30 m up, away from the moon)
- /sandbox.html?scene=seascape&cam=-60,80,90&look=-40,0,40&t=2&freeze=1&hud=0  (view 3: 80 m up, looking steeply down)
- /sandbox.html?scene=seascape&cam=450,80,500&look=0,0,0&t=2&freeze=1&hud=0  (wide title-style shot: ship on the glitter road)
- /sandbox.html?scene=seascape&berg=1&fog=0.004&cam=0,27,0&look=250,12,0&t=2&freeze=1&hud=0  (view 4: iceberg from 250 m at 27 m height, fog 0.004)
- /sandbox.html?scene=seascape&berg=1&cam=175,2,-25&look=250,12,0&t=2&freeze=1&hud=0  (view 5: iceberg close at water level)
- /sandbox.html?scene=seascape&berg=1&cam=330,4,130&look=250,12,0&t=2&freeze=1&hud=0  (view 6: iceberg backlit by the moon)
- /sandbox.html?scene=seascape&berg=1&brash=1&cam=150,70,90&look=250,0,0&t=2&freeze=1&hud=0  (iceberg from above: underwater mass, foam, growlers, brash ice)
- /sandbox.html?scene=seascape&waves=0.2&cam=-150,30,120&look=-600,10,-700&t=2&freeze=1&hud=0  (view 7: wave scale 0.2)
- /sandbox.html?scene=seascape&waves=1.2&cam=-40,3,60&look=-300,0,-300&t=2&freeze=1&hud=0  (view 7: wave scale 1.2)
- /sandbox.html?scene=seascape&ride=11&from=-60,2,30&dir=1,0,-0.6&t=2&freeze=1&hud=0  and the same with t=3  (view 8: camera moving at 11 m/s, frames one second apart)

## Known issues
- The rendered surface fades each wave out with distance from the camera, but getHeightAt does not. Chop (8 m and 5 m waves) is gone from the mesh beyond about 20-45 m (the normals still carry it), the mid waves beyond about 90-190 m, and the swells beyond about 350-760 m. An object floated with getHeightAt far from the camera can sit up to about 0.3 m off the drawn water, which cannot be seen at those distances; near the camera they match.
- The iceberg's waterline skirt has 3-6 m vertex spacing. If the camera comes within about 40 m of the berg, the fine chop on the ocean can poke through the turquoise and foam band in places. It is lifted 7 cm and uses polygon offset to limit this.
- The moonlight does not cast shadows (castShadow is off; the shadow camera would have to follow the ship).
- The ocean fragment shader (6 analytic waves, 4 ripple texture reads, sky gradient) is the most expensive pass in exterior scenes. I have not profiled it on an integrated GPU; the triangle count is about 66k for ocean, sky and lights.
- With the cinematic's bloom (strength 0.8, threshold 0.7) the moon becomes a glowing disc and its painted craters only show at wide fields of view. At very narrow fields of view (zoom shots) it blooms into a large white blob.
- The default fog colour (PALETTE.fogSea) is very dark, so a dense fog bank reads as darkness rather than pale mist. For a ghostly bank, call setFog with a lighter colour, for example 0x1c2a3a.
- The brash-ice pieces (IceField, 0.25-1.1 m) are hard to see from more than about 100 m away.
- The sandbox stand-in hull is plain dark Lambert, so its side facing away from the moon renders almost black. That is the stand-in's colour, not the lighting; the ship module's textures will change it.

## smokePassed
true

## consoleClean
true

## lookAndFixRounds
5

## Integration notes
LIGHTING AND SCENE: attach(scene) installs FogExp2 (density 0.0016, colour PALETTE.fogSea), sets a matching background and sets scene.userData.seascape = this. Call sea.update(dt, camera) every frame with the camera you render with, so the ocean is re-centred under it. The sky ignores camera translation, so it never needs moving. Lights: sea.moonLight is a DirectionalLight 0xb8cbef at intensity 2.0, coming from moonDir (-0.45, 0.42, -0.79): high over the port quarter of a ship heading +X, about 25 degrees up. sea.ambient is a HemisphereLight at 1.6. A white superstructure reads as cool grey-blue; warm emissive windows clearly dominate. The glitter road appears when the camera looks toward -X/-Z (along moonDir flattened onto the water). For a classic title or wide shot, put the camera on the side away from the moon (for example (450, 80, 500) looking at the ship) so the hull is silhouetted on the glitter. For bloom I tuned against strength 0.8, radius 0.7, threshold 0.7, which is what the cinematic and the title already set.
FOG BANK: setFog({ density, color }) keeps the scene fog, the background and the sky's horizon band in step. Up to about 0.006, the stars fade, the moon dims and the horizon haze climbs higher. Ramp the density over a few seconds for the fog bank; it is cheap to change every frame.
WAVES: getHeightAt(x, z, t) returns world y; getSurfaceAt(x, z, t, out) also gives slopes dx, dz (normal = normalize(-dx, 1, -dz)), handy for tilting floating debris. maxWaveHeight is about 1.0 m at scale 1. setWaveScale(k) scales the shader and the CPU height together: 0.2 is a glassy night, 1.2 is choppy. Even at 0 there is enough ripple left to break the moon into glitter.
ICEBERG: new Iceberg({ seed, height = 26, radius = 34, sea? }). Its origin is at the waterline. The menacing sheer, overhanging cliff faces local -X (toward a ship coming along +X); a flat shelf runs out to local -Z. Rotate group.rotation.y to aim the cliff at your camera. The berg is about 65-70 m across. waterlineRadius(angle) gives the local distance to the waterline, useful for placing the impact point. The foam, the underwater mass and the growlers follow the sea by themselves: through opts.sea, or else the Seascape attached to the scene being rendered. So berg.update() is optional; update(dt, time) with a time pins its clock to that value. The berg does not bob. It looks best lit side-on, or backlit as a rim-lit silhouette (camera beyond the berg, looking toward the moon).
ICE CHUNKS: createIceChunk(size, seed) returns a Mesh about size metres across, centred on its origin, with its own geometry and material; the caller disposes both. For many falling chunks, reuse a few seeds and consider instancing them.
IceField({ seed, count, radius, size: [min, max], sea? }) is an InstancedMesh of brash ice that bobs on the swell without needing update calls.
DISPOSAL: sea.dispose() frees everything, detaches the group, removes the scene's FogExp2 and unregisters the scene userData entry. berg.dispose() and field.dispose() likewise.
