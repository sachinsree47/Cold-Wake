# humanoid

## Summary
I replaced the placeholder Humanoid with a complete procedural people module. Each figure is a joint hierarchy (hips > spine > chest > neck > head, clavicles > arms > forearms > hands, thighs > shins > feet). It carries smooth-shaded lofted segment meshes with rounded, overlapping ends, so joints never open. The head has a modelled jaw, nose and ears, a hair mesh (short, or pinned up with a bun) and optional lathe hats (bowler, homburg, flat cap, wide-brim, peaked cap). Women and overcoats get a skirt / coat-tail mesh that re-wraps the legs every frame, so a stride shows through. All detail is painted on small canvas textures: a cylindrical face with eyes, brows, nose shading, lips and stubble or moustache; garments with plackets, braces, lapels, waistcoats, ties, brass buttons, cuffs, creases and turn-ups; shoes or bare feet with toes. There are separate open-eye and closed-eye face textures. Outfits come from the preset + seed: the hero, crew in navy double-breasted uniform and peaked cap, and passengers from a muted 1913 wardrobe. Geometry, textures and materials are shared through reference-counted caches; dispose() releases them. Animation is procedural: each of the 18 clips is a pose function (FK plus analytic two-bone IK), cross-faded without pops. Planted feet and gripping hands are re-solved on their IK goals during blends. Walk and run use the PLAYER speeds and step lengths exactly, and the extra test confirms planted feet drift under 3 cm. wakeUp is a keyed sequence that ends exactly on idle(0) with the feet on the idle footprints. Budget: 18-20 meshes and about 2.7-2.9k triangles per figure.

## Files
- src/characters/Humanoid.js
- src/characters/body.js
- src/characters/clips.js
- src/characters/rig.js
- src/sandbox/scenes/humanoid.js
- tools/smoke/humanoid-extra.mjs

## API additions
- export GAIT (re-exported from clips.js): gait tables; GAIT.walk / GAIT.run use PLAYER.walkSpeed / runSpeed and stepLengthWalk / stepLengthRun exactly; wade 0.95 m/s, stroll 1.05 m/s (for a 1.78 m figure)
- Humanoid.groundSpeed(name) -> m/s: real ground speed of a gait clip at setSpeed(1) for this figure (scales with height; equals GAIT speed for the hero); 0 for non-gait clips
- Humanoid.preset, Humanoid.seed: as constructed
- Humanoid.female: boolean (only passengers can be women)
- Humanoid.outfit: read-only description the body was built from (top, colours, hat, etc.)
- getBonePosition semantics documented: head = centre of head, chest = mid chest, hips = pelvis centre, handL/handR = palm centre, footL/footR = ankle joint; unknown names fall back to hips
- setEyesClosed semantics documented: true keeps the eyes closed until false; sleep and the first instant of wakeUp close them on their own; figures blink every 2.5-6 s (seeded)
- playOnce(name, { hold: false }) cross-fades back to the last looping clip when the one-shot ends
- rig.js Pose: IK goal recording (feet / hands), mix() keeps goals both poses share, solveGoals() re-runs IK after a blend
- body.js exports (module-internal use): makeOutfit, buildBody, Lease, SkirtMesh, REF_HEIGHT

## Sandbox URLs
- /sandbox.html?scene=humanoid&cam=0,1.6,0.9&look=0,1.55,0&t=1&freeze=1 (hero face)
- /sandbox.html?scene=humanoid&cam=0,2.1,-2.6&look=0,1.3,0&t=1&freeze=1 (gameplay camera from behind)
- /sandbox.html?scene=humanoid&mode=lineup&cam=0,1.3,5.6&look=0,0.95,0&t=1&freeze=1 (hero, passengers 1-6, crew)
- /sandbox.html?scene=humanoid&mode=lineup&yaw=90&cam=0,1.2,4.8&look=0,0.95,0&t=1&freeze=1 (line-up in profile)
- /sandbox.html?scene=humanoid&clip=walk&phases=4&cam=5,1,0&look=0,0.9,0&fov=40&freeze=1 (also clip=run / wade / stroll&preset=passenger&seed=1; along=x&cam=0,1.6,-4.6 for behind)
- /sandbox.html?scene=humanoid&clip=wakeUp&times=0,0.5,1.2,2&along=x&cam=0,2.0,4.6&look=0,0.8,-0.4&fov=55&freeze=1
- /sandbox.html?scene=humanoid&clip=wakeUp&times=2.8,3.6,4.4,5.4&along=x&cam=0,2.0,4.6&look=0,0.8,-0.4&fov=55&freeze=1
- /sandbox.html?scene=humanoid&clip=sleep&cam=0,2.8,-0.6&look=0,0.6,-0.75&t=1&freeze=1 (sleep from above)
- /sandbox.html?scene=humanoid&clip=tryDoor&times=0.3,0.5,0.9,1.2&along=z&gap=1.5&cam=-4.2,1.5,0&look=0,1,0&fov=55&freeze=1 (also clip=ramDoor&times=0,0.08,0.18,0.35 and clip=burstThrough&times=0.25,0.5,0.85,1.3)
- /sandbox.html?scene=humanoid&clip=lookout&preset=crew&seed=2&cam=1.0,1.65,1.6&look=0,1.45,0&t=2&freeze=1
- /sandbox.html?scene=humanoid&clip=point&preset=crew&seed=2&cam=2.2,1.6,1.4&look=0,1.3,0.3&t=1.5&freeze=1
- /sandbox.html?scene=humanoid&clip=leanRail&preset=passenger&seed=3&cam=2.0,1.5,1.2&look=0,1.0,0.1&t=2&freeze=1
- /sandbox.html?scene=humanoid&clip=talk&preset=passenger&seed=4&cam=1.3,1.5,2.4&look=0,1.1,0&t=1.6&freeze=1
- /sandbox.html?scene=humanoid&clip=stumble&preset=passenger&seed=2&times=0.3,0.6,0.9,1.3&along=x&gap=1.1&cam=0,1.4,4.4&look=0,0.9,0&freeze=1

## Known issues
- Hands are mittens with a thumb. At face-camera distance they read as flat paddles: no finger curl or pointing finger, so 'point' reads through the straight arm only.
- Hair is a single cap mesh with a hard hairline edge (a slight 'bowl cut' look up close); there are no stray-strand cards.
- The deltoid caps still bulge slightly above the trapezius line from straight in front (much reduced from the first pass).
- The wakeUp leg swing (about 2.9-3.7 s) uses slerp between key poses. Hips staying above the mattress is tested, but the heels are not checked per vertex and may graze the mattress top by a centimetre or two mid-swing.
- In brace / ramDoor the right shoulder only reaches the door plane at impact (ramDoor t ~0.17-0.22). In the resting brace there is a gap of a few centimetres between shoulder and door, and the hands carry the contact.
- burstThrough is played in place. In group-local space the feet step but the hips come back over the origin, so it only reads right if the level moves the group forward about 1-1.5 m between roughly 0.3 s and 1.1 s.
- ramDoor re-trigger rule: a press during the drive window (clip time 0.09-0.2 s) lets the current hit land instead of restarting from the wind-up. The earlier promise resolves at once, so every press still resolves.
- Gait strides are authored in rig space, so a shorter passenger walking at setSpeed(1) moves at groundSpeed(clip), not at GAIT speed. Use groundSpeed() for passengers.
- Blinks are seeded, so the same seed blinks at the same times; e.g. the crew seed 2 sandbox shot at t=2 lands mid-blink.
- All figure meshes cast and receive shadows. With 14 passengers in the cinematic the shadow pass may be worth trimming for distant figures (traverse and set castShadow = false).
- Women's skirts are always ankle-length, with dark stockings underneath; the stumble steps are mostly hidden by the skirt (the deformable hem still shifts).

## Requests for shared files
- src/core/textures.js: create the 2D context with getContext('2d', { willReadFrequently: true }) in makeCanvasTexture. paintNoise reads pixels back, and Chrome warns ('Multiple readback operations using getImageData...') as soon as a painter calls it twice on one canvas. I avoided it in my module by drawing grain with fillRect, but other modules using paintNoise more than once per canvas will trigger the same console warning.

## smokePassed
true

## consoleClean
true

## lookAndFixRounds
6

## Integration notes
Placement: the group origin is the floor point between the feet, facing local +Z. Clips never move the group; the hips move inside it.

Level / sleep and wake: put the hero at CABIN.anchors.bedStand with rotation.y = PI, then play('sleep', { fade: 0 }). Await playOnce('wakeUp', { fade: 0 }) (5.5 s). It ends exactly on idle(0) with the feet on the idle footprints, so hand over with play('idle') at any fade.

Level / movement: pick walk, run or wade from speed and water depth (wade above PLAYER.wadeDepth), then call setSpeed(actualGroundSpeed / hero.groundSpeed(clip)). For the hero, groundSpeed('walk') = PLAYER.walkSpeed and groundSpeed('run') = PLAYER.runSpeed, so feet stay planted at setSpeed(1). Clamp the multiplier to about 0.5-1.6. Calling play() again with the same name only updates opts.speed and does not restart. Use wadeIdle when standing in deep water.

Level / door: stand the hero at CABIN.anchors.doorStand with rotation.y = PI. Sequence: playOnce('tryDoor') (1.3 s, right hand grips DOOR_POSE.handle), then play('brace'), then playOnce('ramDoor') on every F press (overlapping calls are fine, all promises resolve). The one-shot holds its last pose, which equals the brace pose, so play('brace', { fade: 0.15 }) after the mashing stops is seamless. Finish with playOnce('burstThrough') (1.4 s) and move the group from doorStand toward corridorExit between about 0.3 and 1.1 s of the clip.

Camera: getBonePosition('head', v) is the head centre, useful for camera look-at, breath and drown checks. The 'handR' palm centre suits handle or particle attachment.

Cinematic: build passengers with new Humanoid({ preset: 'passenger', seed: i }); the seed fixes sex, height, build, colours and hat. Available behaviours:
- play('stroll') while moving the group at p.groundSpeed('stroll'). Hands go behind the back, into pockets, or clasped in front for women.
- play('leanRail') with the group 0.35 m behind a 1.1 m rail, facing it.
- play('talk') for pairs.
- playOnce('stumble') or playOnce('flinch') at the collision. Both end close to idle; add { hold: false } to return to the previous loop automatically.

Lookout: new Humanoid({ preset: 'crew', seed }) with play('lookout'), then playOnce('point'), which thrusts the right arm dead ahead and holds. For a moving shot, setEyesClosed(true/false) forces the eyes.

Each figure is about 18-20 meshes and 2.7-2.9k triangles; identical outfits share textures and every build shares geometry. Call dispose() on every figure. The sandbox scene (?scene=humanoid) has single, lineup, phases=N and times=a,b,c modes and draws the SLEEP mattress, DOOR_POSE door and knob, and a rail prop for leanRail.
