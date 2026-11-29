# player

## Summary
The player module is real now and the contract test passes. src/player/movement.js holds all locomotion as allocation-free functions over plain data, so it can run on a server later. It does camera-relative intent, accel/decel, a capped smooth turn and sub-stepping of long frames. Sliding removes only the velocity component going into an obstacle, which is stable in concave corners. Outside corners of furniture and door jambs deflect him instead of stopping him (corner rounding; without it a run clips the desk chair in the contract test). Water slows him per waterSpeedCurve, and starts, stops and turns get heavier with depth. Gait, wade and step flags use hysteresis. Scripted walks always land exactly on target and can never hang; scripted turns are eased. PlayerController is the thin layer: it reads input, calls movement.js, drives the Humanoid (clip choice plus setSpeed matched to real ground speed; idle while pushing into a wall) and keeps stats and 'step' events exactly as documented. walkTo, face, playAction and clearAction never hang, and rapid ramDoor restarts all resolve. teleport resets all smoothing. ThirdPersonCamera solves in room-local space with its own allocation-free sphere cast against the CollisionWorld boxes plus floor and ceiling limits. The arm pulls in instantly and eases out. There is an over-the-shoulder offset (camera to his right, so the door stays visible past his right shoulder in the mash pose). When he is cramped the view rises toward eye level, swings to the more open shoulder, and steepens only where a steeper arm actually finds room. A line-of-sight fallback collapses the shoulder if a corner would hide his head. With no room at all the lens sits at his head and the hero is hidden (fadeTarget / onFade). The camera swings in behind travel (faster sideways, rate-limited, never while he walks toward the lens), pauses 2 s after a mouse drag, lets pitch drift back, re-frames automatically on teleports, and supports snap, blendFromCurrent and enabled. It keeps world up and calls game.shake.apply last.

## Files
- src/player/movement.js
- src/player/PlayerController.js
- src/player/ThirdPersonCamera.js
- src/sandbox/scenes/player.js
- tools/smoke/player-extra.mjs

## API additions
- PlayerController.state - the movement.js state object (plain data: moving, running, wading, blocked, bump, footfalls, foot, speed, gvx/gvz ...)
- PlayerController.isScripted (getter) - a walkTo or face is in progress
- PlayerController.isBlocked (getter) - pushing into an obstacle this frame
- PlayerController.cuts - incremented by every teleport; ThirdPersonCamera watches it to re-frame
- PlayerController 'bump' event -> { speed } when he runs into a wall or furniture faster than 1.2 m/s (for shake / thud audio)
- PlayerController.walkTo opts.run - show the run gait (default pace becomes runSpeed)
- PlayerController.playAction opts.then - looping clip held as the action once the one-shot ends, e.g. playAction('ramDoor', { then: 'brace' })
- PlayerController.dispose() - resolves anything pending and drops listeners
- ThirdPersonCamera constructor opts: fadeTarget (Object3D hidden while the lens is within ~0.5 m of his body), onFade(alpha) callback, shoulder = 0.32 (m to the camera's right), minY = 0.12 / maxY = CABIN.height - 0.1 (hard lens limits)
- ThirdPersonCamera.heroAlpha / armLength / squeeze / isBlending (getters)
- ThirdPersonCamera.dispose() - shows the fadeTarget again and lets go of the player
- ThirdPersonCamera auto re-frame: when the followed object's numeric `cuts` changes, it re-frames instantly behind the hero but keeps any running blendFromCurrent
- movement.js exports: MOVE_DEFAULTS, createMoveState, resetMoveState, speedMultiplier, inertiaMultiplier, intentFromInput, locomotionClip, locomotionRate, stepMovement, makeWalkScript, stepWalkScript, makeTurnScript, stepTurnScript

## Sandbox URLs
- /sandbox.html?scene=player&hud=0&pose=mash&water=0.5&t=1.5&freeze=1  (door-mash framing: door and handle past his right shoulder)
- /sandbox.html?scene=player&hud=0&pose=bed  (live keyboard control from the bedside; WASD/arrows, Space, mouse-drag look)
- /sandbox.html?scene=player&hud=0&pose=doorway&door=open&t=1.5&freeze=1
- /sandbox.html?scene=player&hud=0&pose=door&door=open&water=0.5  (walk W then A through the doorway into the corridor)
- /sandbox.html?scene=player&hud=0&pose=cornerNE&water=0.9&t=1.5&freeze=1  (chest-deep wadeIdle, camera over the bed)
- /sandbox.html?scene=player&hud=0&pose=wallW&water=1.3&t=1&freeze=1  (back to a bare wall: eye-level view, hero hidden)
- /sandbox.html?scene=player&hud=0&pose=cornerSW&t=1&freeze=1
- Other params: pose=centre|wallN|wallS|wallE|cornerNW|cornerSE|corridor, x=&z=&h=, tilt=, water=, fade=0, walk=x,z; window.__sandbox.info() returns position, clip, arm, squeeze, heroAlpha, local camera position and stats

## Known issues
- The open door leaf has no collider in the Cabin (placeholder), so in the corridor both the hero and the camera can pass through the swung-out leaf. The sandbox adds a stand-in box when door=open; with it the arm is short (about 0.8 m) while he walks toward -X past the leaf.
- With his back flat against a bare wall or in a tight corner there is no camera position behind him. The lens sits at his head and the hero is hidden through fadeTarget.visible (a hard toggle with hysteresis). A real material fade only happens if the owner implements onFade(alpha).
- Holding A or D makes him curve: the camera swings in behind sideways travel (capped at 1.2 rad/s, about a 1.6 m circle at walking pace). Mouse-dragging pauses the swing for 2 s.
- Instant pull-ins mean the camera can move up to about 0.5 m in one frame when the arm suddenly meets something (measured largest move over a 100 s random walk: 0.48 m). This is by design per the brief.
- Heap growth is under 64 bytes per frame, which comes from V8 boxing numbers; there are no object or Vector3 allocations in the per-frame path (asserted in player-extra).
- As a safety net a one-shot action is released 0.5 s after humanoid.duration(clip). If a real Humanoid clip runs longer than its reported duration, its tail would be cut.
- wade playback rate assumes the 'wade' clip is authored for 1.0 m/s ground speed (MOVE_DEFAULTS.wadeSpeed); I have not checked this against the real Humanoid's wade cycle.
- stepMovement uses a module-level scratch object, so it is not re-entrant (never an issue in a single-threaded loop; matters only if a server ever runs it concurrently in one isolate).
- Console messages not caused by my code: a Canvas2D 'willReadFrequently' warning from another module's texture painting, and once a transient 'mulberry32 is not defined' boot error inside src/characters/body.js while its owner was editing. The sandbox now falls back to a stand-in capsule if the Humanoid constructor throws, and to a flat plane if FloodWater fails.

## Requests for shared files
- Cabin (src/world/cabin, owner's module): add a collider for the swung-open door leaf (blocksPlayer and blocksCamera, e.g. tag 'doorOpen', enabled once openAmount > 0.5), so neither the hero nor the camera passes through the leaf in the corridor. The sandbox shows the box I used: hinge at hingeX on the corridor face, rotated maxOpenDeg.
- Cabin: please keep the floor and ceiling boxes (cabin and corridor) in the CollisionWorld with blocksCamera = true. The camera also has minY / maxY safety limits, but maxY defaults to CABIN.height - 0.1 = 2.35, which is above the corridor ceiling (2.3).
- core/collision.js: raycast() and cameraDistance() allocate per call (array literals in loops plus a temp object). I avoid them with an allocation-free sphere cast over collision.boxes, but anyone else calling them per frame will allocate. Suggest hoisting those arrays and the temp object.
- tools/smoke/player.mjs (contract test, not edited): the 'running is clearly faster than walking' check starts at z = 0.3 and reaches the desk chair's corner at exactly 0.8 s, the moment it measures. It passes because of corner rounding, but it is geometry-sensitive; starting at z = 0.8 would make it robust.
- Optional config: if you want the shoulder offset tunable centrally, add CAMERA.shoulder = 0.32 (it is currently a constructor option with that default).

## smokePassed
true

## lookAndFixRounds
5

## consoleClean
true

## Integration notes
Per-frame order: player.waterDepth = flood.depthAt(player.position.x, player.position.z); then player.update(dt, cam.getYaw()); hero.update(dt); cam.update(dt). Game calls input.endFrame() itself.

Construction: new ThirdPersonCamera(game, { camera, collision: cabin.collision, room, fadeTarget: hero.group }), then cam.follow(player).

Cutscene handover: while a cutscene drives the THREE camera, set cam.enabled = false; it then leaves the camera alone and re-shows a hidden hero. To return to gameplay, call player.teleport(x, z, heading), set cam.enabled = true, then cam.blendFromCurrent(1.2). The teleport alone re-frames the camera behind him (via player.cuts) and keeps the blend running. Do NOT call cam.snap() after blendFromCurrent: snap cancels the blend. Use snap() only for hard cuts.

Door sequence:
- player.walkTo(doorStand.x, doorStand.z, { heading: doorStand.ry }).
- await player.playAction('tryDoor').
- player.playAction('brace', { loop: true }).
- On each F press: player.playAction('ramDoor', { then: 'brace' }). Rapid re-presses restart cleanly and every promise resolves.
- Burst: await player.playAction('burstThrough'), then player.clearAction() and player.walkTo(corridorExit.x, corridorExit.z). walkTo ignores collisions; the camera follows through the doorway without clipping (tested in player-extra).

During scripted sequences, set inputEnabled = false if keys should be ignored between moves. walkTo and face already ignore input.

Tutorial: use player.stats. time.forward/back/left/right only count while that key is held AND he is actually moving (holding W against a wall counts nothing); runTime only while he is genuinely faster than a walk; scripted walks never count. resetStats() at tutorial start.

Audio/splashes: 'step' gives { foot: 'L' | 'R', depth, running }, alternating feet at stride length (0.6 m in deep water). 'bump' gives { speed } for a thud or a small game.shake.

Plain-data flags are on player.state: wading, blocked, moving, running.

The camera only reads collision.boxes (enabled, blocksCamera) plus its minY / maxY, so enabling or disabling cabin colliders takes effect immediately.
