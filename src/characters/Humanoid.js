// =====================================================================================================
// Humanoid - a procedural low-poly person (no model files) with a named-clip animation system.
//
// IMPLEMENTATION
//   Body (body.js, head.js, hair.js, hands.js, extras.js): a joint hierarchy (hips > spine > chest > neck > head,
//   clavicles > arms > forearms > hands, thighs > shins > feet; see rig.js) carrying lofted, smooth-shaded segment
//   meshes with rounded overlapping ends, a shaped head (jaw, cheekbones, brow, nose, lips, ears), layered hair,
//   hands with fingers and a thumb on their own small bones, an optional hat and, for skirts / long coats, a skirt mesh
//   that wraps the legs every frame. Detail is painted on canvas textures (face, garments, hands, hair, hat).
//   Geometry, textures and materials are shared between figures through reference-counted caches.
//   Animation (clips.js): every clip is a procedural pose function (FK + analytic two-bone IK). A clip change
//   cross-fades from the previous clip (still running) or, if a fade is already in progress, from a snapshot of
//   the blended pose, so nothing ever pops. Planted feet and gripping hands stay on their IK goals through blends.
//   The face material is per figure: eyes and mouth are texture swaps (plus a jaw morph on the head mesh).
//
// CONTRACT
//   new Humanoid(opts?)               opts: { preset = 'hero' | 'passenger' | 'crew', seed = 1, scale = 1 }
//                                       'hero'      the player's avatar as they sleep, barefoot: the man in a shirt,
//                                                   dark trousers and braces, or (opts.female) the woman in a blouse
//                                                   and high-waisted trousers; see ADDITIONS
//                                       'passenger' 1913 first/second-class traveller; seed picks man/woman, coat, hat, colours
//                                       'crew'      ship's officer / lookout in a dark uniform and cap
//                                       'boy'       Tom, nine years old: school jacket, shorts, knee socks and a cap.
//                                                   1.32 m and 6.5 heads tall on a child's own skeleton (rig.js
//                                                   CHILD_RIG: legs just under half his height, a short neck, narrow
//                                                   shoulders, slim limbs), the head only a little larger in
//                                                   proportion than an adult's, a rounder, shorter lower face
//                                                   (body.js childHead). Every clip works.
//   group: THREE.Group                Origin at the FEET (floor contact, centred). The figure faces local +Z, Y up.
//                                     The owner positions/rotates this group; clips never move it.
//   height: number                    standing height in metres (hero: HERO.height, for both variants)
//   clips: string[]                   names accepted by play()/playOnce() == HUMANOID_CLIPS
//   current: string                   name of the clip currently driving the body
//   play(name, opts?)                 Cross-fade to a LOOPING clip. opts: { fade = 0.25, speed = 1, restart = false,
//                                     sync = false }. sync: start at the same point of the cycle as the loop it
//                                     replaces (one gait taking over from another keeps step)
//   setWade(k 0..1)                   how hard water drags at the legs: the `walk` clip grows heavier with it (see ADDITIONS)
//   playOnce(name, opts?) -> Promise  Play a one-shot and resolve when it ends. opts: { fade = 0.12, speed = 1, hold = true }
//                                     hold: keep the final pose until the next play(). Calling again while it is playing
//                                     restarts it (needed for rapid 'ramDoor'); the earlier promise still resolves.
//   setSpeed(mult)                    time scale of the current clip (match stride to real ground speed)
//   duration(name) -> seconds
//   setEyesClosed(bool)
//   getBonePosition(name, target) -> THREE.Vector3     WORLD position of 'head' | 'chest' | 'hips' | 'handL' | 'handR' | 'footL' | 'footR'
//   update(dt)
//   dispose()
//
// CLIPS (every preset, and both hero variants, support all of them)
//   loops     idle        relaxed standing, breathing
//             walk        normal walk, in place (stride ~ PLAYER.stepLengthWalk per step)
//             run         urgent run, in place
//             wade        heavy slow steps through thigh-to-chest-deep water, arms out for balance
//             wadeIdle    standing in deep water, arms slightly raised, swaying
//             sleep       lying on the bed asleep (see SLEEP in config.js for the exact placement)
//             brace       leaning with both hands and a shoulder against a door, ready to shove
//             stroll      unhurried promenade walk (passengers)
//             leanRail    standing at a ship's rail, forearms resting on it (rail top ~1.1 m in front, +Z)
//             talk        standing, gesturing in conversation
//             lookout     crew: standing watch, one hand shading the eyes
//   one-shots wakeUp      8.6 s: starts in the `sleep` pose, startles awake, sits up, swings the legs out, puts the
//                         feet down, snatches them back, puts them down again, stands and clutches the head.
//                         ENDS exactly in the `idle` pose at the group origin (the group itself never moves).
//             tryDoor     ~1.3 s: reaches for the door handle with the right hand (see DOOR_POSE in config.js: handle
//                         1.0 m high, 0.35 m to his right, door face 0.58 m ahead), rattles it twice, lets go
//             ramDoor     ~0.5 s: from `brace`, a sharp barge with the right shoulder into the door face and recoil
//                         back to `brace`. Re-triggered on every key press, so it must restart cleanly mid-way.
//             burstThrough ~1.4 s: final barge then a stumbling recovery, in place (the caller moves the group forward)
//             flinch      ~0.9 s: startled reaction to a violent jolt, arms out, knees bend
//             stumble     ~1.6 s: thrown off balance by the collision, staggering sideways then recovering (passengers)
//             point       ~1.2 s then hold: crew lookout thrusts an arm forward, pointing dead ahead
//             jump        ~0.8 s: a short hop, in place (the owner lifts the group along the arc): spring, knees drawn
//                         up, legs reaching down, then the knees absorbing the landing. 0.56 s in the air at speed 1.
//
// ADDITIONS
//   GAIT (export)                     gait tables; GAIT.walk/run use PLAYER speeds and step lengths exactly.
//                                     wade: 0.95 m/s, stroll: 1.05 m/s at setSpeed(1) for a 1.78 m figure.
//   groundSpeed(name) -> m/s          real ground speed of a gait clip at setSpeed(1) for THIS figure (scales with
//                                     height; equals GAIT[name].speed for the hero). 0 for non-gait clips.
//                                     The player controller can call setSpeed(actualSpeed / groundSpeed(clip)).
//                                     Feet that plant: in place, a planted sole travels back at exactly groundSpeed
//                                     (within 3 %), so they do not slide as long as setSpeed matches the real speed
//                                     (setSpeed below about 0.6 of it makes them skate: switch to a slower clip).
//   turns                             while a gait plays, turning the group leans the trunk into the turn (from the
//                                     group's own yaw rate and the gait's speed; at most ~10 deg), the head kept level.
//   preset, seed                      as constructed
//   female: boolean                   true for the hero woman (opts.female) and for women passengers (by seed)
//   outfit                            the outfit description the body was built from (read-only)
//   setEyesClosed(true) closes the eyes until setEyesClosed(false); clips may still close them on their own
//   (sleep, the first instant of wakeUp) and the figure blinks now and then.
//   getBonePosition: 'head' = centre of the head, 'chest' = middle of the chest, 'hips' = pelvis centre,
//   'handL'/'handR' = palm centre, 'footL'/'footR' = ankle joint.
//   opts.merge (default: true for 'passenger' / 'crew', false for 'hero'): segments sharing a material are merged at
//   build time into rigidly skinned meshes on the same joints (about 10 draw calls per figure instead of about 20;
//   same look, same motion). The hero keeps separate meshes (head lookup by name, per-part fades).
//
//   --- v0.2 avatar (brief 5.4, 5.5.1) ---
//   opts.female (hero only, default false)   the woman. ONE skeleton for both variants: the same rig, joint lengths
//                                     and standing height, so every clip and the SLEEP / DOOR_POSE contracts hold for
//                                     both; only the meshes, face, hair and clothes differ. Shared resources are
//                                     keyed per variant ('hero:m', 'hero:f').
//   opts.groundShadow (default true)  a soft contact shadow on the floor under the feet (see setGroundShadow)
//   setMouth('closed' | 'open' | 'shout')   mouth state until changed. 'open' is a gasp. Clips may open the mouth on
//                                     their own (flinch, stumble, the door barges, point); the wider of the two wins.
//   mouth: string                     the state last passed to setMouth
//   setGrip(side, amount | null)      override a hand's grip: side 'L' | 'R' | 'both', amount 0 (flat open hand)
//                                     .. 1 (fist); null hands it back to the clips. Clips set the grip themselves
//                                     (Pose.grip in rig.js): relaxed when hanging, fists when running, open palms on
//                                     the door, closed round the handle in tryDoor, a pointing finger in point.
//   grip: number[]                    the grip on screen now, [left, right] (from the clip or the override)
//   setWet(k 0..1)                    wet hair: it lies flatter against the head and turns darker and glossier
//   wet: number
//   setWetLevel(y | null)             the wet line. y = height in metres above the feet (figure-local, i.e. measured
//                                     up the standing figure whatever its pose is now). Clothing below the HIGHEST
//                                     level passed so far is drawn darker and slightly glossy, so the owner can
//                                     simply pass the water depth at the figure every frame. null dries the clothes.
//   wetLevel: number | null           the current wet line
//   setLifebelt(bool)                 show / hide the kapok lifebelt (its own mesh on the chest joint; hidden by default)
//   lifebelt: boolean
//   setShiver(k 0..1)                 shivering / trembling (cold or pain) on top of whatever clip plays: hunched
//                                     shoulders and waves of shudders (6.5 .. 9.5 Hz) through the trunk,
//                                     shoulders, arms, hands, head and a chattering jaw, sized to read at the game
//                                     camera's distance. It (like the expression's head set and the lean into a turn)
//                                     goes on the pose BEFORE the limbs are solved: a hand on a setHandTarget or on a
//                                     clip's own grip stays on its hold (within 1 mm of a neutral face, tested) while
//                                     the trunk, shoulders, head and jaw shake
//   setExpression(name | null, amount = 1)   a face over any clip: 'pain' (brows knit and drawn up, eyes screwed shut,
//                                     teeth bared, head down and turned), 'strain' (brows down, eyes narrowed, teeth
//                                     clenched), 'fear' (brows up, eyes wide, mouth open, head back, shoulders up),
//                                     'effort' (brows down hard, eyes narrowed, teeth bared, chin down), 'relief' (brows
//                                     up a little, lids heavy, lips parted, head back, shoulders down). Blended in and
//                                     out over ~0.2 s (a change passes through neutral: ~0.3 s); null returns to neutral. The
//                                     painted face shows above amount 1/3; head, shoulders and jaw follow the amount.
//                                     A clip's shout still opens the mouth (the brows and eyes keep the expression).
//   expression: string | null         the expression last asked for
//   setTalking(bool)                  while on, the jaw and the lips work in an irregular speech rhythm (syllables at
//                                     ~4 Hz in phrases with pauses, small nods), over the expression (there are no
//                                     voices: it goes with the subtitles). talking: boolean
//   setAim(yawDeg, pitchDeg)          where the hose clip points the nozzle (to the figure's left +, upward +); other
//                                     clips read it too (see CONTACT AND RESCUE). Kept within +-180 / +-90; each clip
//                                     clamps to what it can do (the hose to +-40 / -30..40, as before)
//   setAct(k 0..1)                    how far into its action a clip is: the key going down (keyDesk), the hose kicking
//   setFirstPerson(bool)              the figure is posed but not drawn, so that a camera can sit at its eyes
//                                     (getBonePosition('eyes')) and see what it sees
//   firstPerson: boolean
//   getBonePosition also knows 'eyes': the point between the eyes, on the surface of the face
//   setLookTarget(worldVector3 | null)   turn the head a little toward a world point (clamped to what a neck can
//                                     do, damped; ignored while the eyes are closed). null looks where the clip says.
//   setGroundShadow(strength 0..1, lift = 0)   fade the contact shadow (owner: fade it out between 0.05 and 0.25 m
//                                     of water at the feet, 0 while swimming). lift = how far the owner has raised
//                                     the group above the floor (a jump): the shadow stays on the floor, shrinks
//                                     and fades (about 3/4 strength at 0.5 m, gone at 1.6 m). It also shrinks and
//                                     fades by itself when a clip lifts both feet (jump tuck; gone when lying on the
//                                     bed). It is NOT derived from group.position.y: crowd figures stand on decks
//                                     at any height.
//   measure() -> object               proportions of the built meshes in the rest pose, in metres (figure-local):
//                                     { height, headHeight, shoulderWidth, waistWidth, hipWidth, crotchHeight,
//                                       fingertipHeight, kneeHeight, hipJointHeight }. For the contract tests.
//   Budgets: hero <= 8,000 triangles, passenger / crew <= 3,500 (lifebelt included).
//
//   --- contact and rescue (WP23) ---
//   Order each frame: the clip (and its cross-fade) poses the body, then arm poses, then foot targets, then hand
//   targets: hand targets win over arm poses, arm poses win over clips. Cross-fades between clips never see the layers.
//   setHandTarget(side 'L' | 'R', world: Vector3 | null, opts?)
//                                     After the clip, that arm is solved again (two-bone IK from the shoulder; when the
//                                     reach is long the chest turns up to 16 degrees and the clavicle up to 26 toward it)
//                                     so that the PALM CENTRE (getBonePosition('handL' / 'handR'), mount('handL' / 'handR'))
//                                     is at `world`. The vector is read every frame: the caller may keep moving it.
//                                     opts: { blend = 0.15 s (ease in, and out when released; 0 = at once), pole: world
//                                     point the elbow leans toward (default: down, out and back from the chest, or the
//                                     clip's own handPole), palm: world direction the palm faces (default: the wrist as
//                                     the clip bends it), grip: 0..1 | null }. null gives the arm back to the clip, eased
//                                     from where the target last was. Out of reach: the arm straightens toward it.
//   setFootTarget(side, world | null, opts?)   the same for a leg: the ANKLE JOINT at `world`; the foot keeps the
//                                     orientation the clip gave it. opts: { blend = 0.15, pole: world point for the knee
//                                     (default: the way the clip bent it) }
//   handError(side) -> metres         palm to target after the last solve (0 with no target)
//   mount(name) -> THREE.Object3D     made on first use, a child of `group`, moved in update() after the pose (its
//                                     matrixWorld is current when update() returns). Names:
//       'shoulders'   0.02 above and 0.045 behind the neck joint, on top of the shoulders at the base of the neck (hero:
//                     (0, 1.516, -0.035) standing). Axes as the chest: +Y up the spine, +Z the way the chest faces.
//       'back'        0.10 above the chest joint and 0.12 m behind the spine (hero: (0, 1.365, -0.107)); chest axes.
//       'handL'/'handR' the palm centre. +Y along the grip axis of the closed fist from the little finger toward the
//                     thumb (a haft whose length lies along +Y lies in the fist), +Z out of the palm.
//       'belt'        on the left hip at the belt (hero: (0.165, 1.05, 0)); +Y up, +Z out to the left side.
//       'beltBack'    the middle of the back of the belt, the small of the back (hero: (0, 1.05, -0.125) standing; on the
//                     hips joint, clips.js BELT_BACK); +Y up the spine, +Z out of the back (behind the figure).
//   setArmPose(name | null, opts? { blend = 0.25 })   a fixed pose of one or both arms over whatever clip plays
//                                     (a gait keeps its legs, hips and head). armPose: the name now (or null).
//       'carryShoulders'  both hands up in front of the chest, elbows down, the fists round the shins of the boy riding
//                     on mount('shoulders') in rideShoulders (worked out on the boy's own pose: clips.js contacts())
//       'piggyback'   both hands low behind, palms up under the thighs of the boy on mount('back') in piggyback
//       'carryCage'   LEFT arm only: hanging with a slight bend, a little away from the leg, the fist closed round a ring
//                     (hang the cage from mount('handL'); keep it plumb yourself)
//       'axeCarry'    RIGHT arm only: the fist round a haft held low at the side, along mount('handR') +Y = forward
//   A clip may declare `follow` (how far the hips follow foot targets and hand targets, x / y / z shares: ladder) and
//   `handPole` (default elbow direction in the chest frame, [out, up, forward], for setHandTarget during that clip).
//   Clips see the hand targets too (c.handT[0 | 1]: figure-local rig space, c.handOn[i]: the target's blend weight
//   0..1, read before the clip is posed), so a body can follow its hands: liftEdge, pinned, wireReach ... (WP26).
//
// CONTACT AND RESCUE CLIPS (metres in the figure's own frame, +Z ahead, +X its LEFT; the numbers are exported from
// clips.js: LADDER, AXE, GLASS, BOLT, RAIL, RING, HUG, RIDE, LIFT, KNEEL, FRAME). Origin at the feet unless stated.
//   loops
//     ladder        facing the rungs, plane z = +0.30. Hands closed on the rung whose top is at 1.55 (palms at
//                   (+-0.20, 1.58, 0.265)), feet on the rungs at 0.30 (left) and 0.00 (right): ankles at (+-0.13, rung + 0.085,
//                   0.16), knees out. act: 0 hanging relaxed, looking up .. 1 hugging the rungs, cheek pressed, eyes shut.
//                   Drive it with setHandTarget / setFootTarget: the hips follow the feet (x 0.5, y 0.8, z 0.3 of the
//                   mean foot move), the body a little of the hands. A rung is climbed by moving the group up as well.
//     reachDown     lying on the front at an edge. ORIGIN = the edge under the right armpit; the edge runs along X, the
//                   drop on the +Z side, the floor y = 0 back along -Z. Body centred on x = +0.19, head to +Z, feet at
//                   z = -1.3. Left palm flat on the floor at (0.66, 0.025, -0.04). Right arm over the edge, hanging: palm
//                   ~0.45 below the edge (act 0, slack) .. 0.57 below at (0, -0.57, 0.18) (act 1, full stretch, the
//                   shoulder 0.13 over the edge). The level puts the hand with setHandTarget.
//     kneelReach    kneeling at a hole. ORIGIN = the hole's edge under the right shoulder; edge along X, the hole on +Z.
//                   Knees at z = -0.25, toes at about -0.75, left palm flat at (0.35, 0.025, -0.05). Right arm down
//                   through the hole: act 0 hanging, trunk half down, palm ~0.05 below the floor .. act 1 chest low over
//                   the edge, palm 0.44 below at (-0.17, -0.44, 0.16). setHandTarget reaches about 0.5 below the floor; a
//                   deeper target straightens the arm toward it.
//     axeReady      both hands on an axe: the right fist a third down from the head, the left at the end of the haft
//                   (AXE: 0.5 m from the right palm along mount('handR') -Y; the head 0.25 along +Y). Parent the axe to
//                   mount('handR'). act: 0 held low across the body, head down by the right knee (right palm (-0.21, 0.93,
//                   0.28)) .. 1 wound up over the right shoulder, weight back (right palm (-0.17, 1.60, 0.08), head behind).
//                   aim (yaw +-60, pitch +-30): the stance and the eyes turn to where the blow will fall.
//     rideBrace     on a platform shooting up: feet wide, knees bent, right palm flat on the floor at (-0.36, 0.02, 0.30),
//                   left hand on the right shoulder of the boy crouching (clip `crouch`) at RIDE (0.56, 0, 0.18), palm
//                   about (0.46, 0.72, 0.43). act: 0 light .. 1 pressed nearly flat. Head up.
//     duck          as low as can be on the knees (knees at z ~0), sitting back on the heels, chest down, right forearm on the
//                   floor (palm (-0.17, 0.02, 0.42)), the left palm on the back of the head.
//     holdChild     side-on in a door frame (left jamb face at x = 0.40, FRAME), braced against water from +Z: left palm flat on
//                   the jamb at (0.38, 1.42, 0.10), feet (0.26, 0.16) and (-0.08, -0.36), head turned away and down. The
//                   right arm round the back of the boy playing hugSide at HUG (palm on his back, about (-0.36, 0.97, 0.11)).
//     gripReach     the banister rescue. Handrail along Z on the figure's LEFT at x = +0.45, top 0.9 (RAIL); the left fist
//                   on it. act 0: leaning far out to the right (-X) over the water, legs wide, right arm out and down
//                   (palm about (-0.85, 0.53, 0.09); the level puts it with setHandTarget, the boy playing dangle from it)
//                   .. act 1: pulled in upright, the right forearm across the back of the boy playing hugSide at HUG.
//     hang          ORIGIN = THE RING: palms at (+-0.08, 0, 0), the body hanging below (feet about 1.98 under the ring).
//                   aim pitch (+-90): the whole body swings about the hands, + = feet forward (+Z); the legs trail a little
//                   (hip -0.22 x pitch). act: 0 legs straight .. 1 knees drawn up to the chest.
//   one-shots
//     haulUp        1.4 s. From reachDown at act 1 (same origin): 0.4 s rolled on to the left hip, the right hand at the edge;
//                   0.85 s up on the knees, bent forward; 1.2 s kneeling upright (knees at z = -0.30), right palm about
//                   (-0.17, 0.98, 0.10) holding the load up, the left helping. Holds the last pose.
//     kneelHaul     1.3 s. From kneelReach at act 1 (same origin): 0.4 s sitting back on the heels, the right hand hauled up
//                   to the edge; 0.85 s rising on the knees, the load at the chest; 1.15 s kneeling upright, both palms
//                   forward at chest height ((+-0.12, 1.0, 0.11)), holding the load.
//     axeStrike     0.45 s. From axeReady act 1: down over the head (0.08 s) to the blow at 0.16 s, the head of the axe at
//                   (0, 1.25, 0.75) (AXE.strike; aim yaw turns it round the figure, aim pitch raises it by 0.5 sin(pitch)),
//                   hard stop and judder to 0.24, a short recoil, ends exactly in axeReady at act 0. Re-triggers from 0.
//     elbowGlass    0.7 s. Face turned away to the left; the right elbow goes through a pane at z = 0.45 (GLASS) at about
//                   1.3 high between 0.25 and 0.36 s (one step forward with the right foot), then the arm is shaken.
//     leap          1.0 s, in place (the owner moves the group): crouch, launch 0.12, flat dive arms ahead 0.3 (hips at
//                   about 0.9), tuck 0.48, over the left shoulder on to the back 0.62, up over the feet 0.76, on one knee
//                   from 0.9 (right knee down, left foot forward).
//     boltDraw      1.0 s. The right fist takes a bolt handle at (-0.05, 1.15, 0.5) by 0.24 s and drags it to x = -0.30
//                   (BOLT) in two heaves, 0.26-0.48 and 0.62-0.86 s (half the travel each).
//     liftChild     1.6 s. The boy stands at z = +0.45 facing the adult (LIFT) and plays mountShoulders at the same moment.
//                   0-0.4 crouch, the hands to his armpits; 0.46-1.22 up in front, over the head (hands ~2.06 high at 1.0)
//                   and down on to the shoulders; 1.22-1.56 the hands go down to his shins. Ends standing with the arms
//                   exactly in carryShoulders: then setArmPose('carryShoulders', { blend: 0 }) and play the next clip.
//     catchHigh     0.5 s. A dip, a jump with both arms up, the hands on a ring 2.30 above the feet (RING.y) at 0.44 s. The
//                   last pose is hang (act 0) lifted by 2.30: at the end play('hang', { fade: 0 }) and raise the group
//                   by 2.30 (its origin becomes the ring).
//     landTuck      0.95 s. Start it with the group's origin on the floor 2.30 under the ring (for another height, offset
//                   the group during the fall). Begins as hang at act 1, falls (feet on the floor at ~0.4 s), knees
//                   absorb, a step forward with the left foot, ends in idle.
//     shieldFace    0.6 s then holds: turned a little to the right, the left forearm thrown across before the face, eyes shut.
//   the boy (every adult clip also runs on him, and his on adults, without errors)
//     rideShoulders loop. ORIGIN = HIS SEAT (between the sitting bones): put it on the adult's mount('shoulders') (position
//                   and orientation). Thighs forward and down over the collar bones, shins down the adult's chest (where
//                   carryShoulders holds them: mid-shin about (+-0.26, -0.26, 0.21) in the mount's frame), palms on top
//                   of the adult's head at (+-0.05, 0.24, 0.11). act: 0 both hands on the head .. 1 the right arm
//                   pointing ahead; aim yaw / pitch turn the point. With setArmPose('carryCage') his left hand holds a
//                   cage out beside him instead.
//     piggyback     loop. ORIGIN = the FRONT of his chest at mid-height, the point that touches the adult's back: put it on
//                   mount('back'). Arms over the shoulders, hands clasped on the adult's upper chest ((+-0.02, -0.01, 0.25)
//                   in the mount's frame), knees round the adult's waist (under-thighs about (0.2 / -0.13, -0.43, -0.06),
//                   where 'piggyback' arms hold them), head beside the adult's. act: 0 riding .. 1 clinging, face in,
//                   eyes shut. Holds through hang's swing.
//     reachUp       loop. On tiptoe, the right arm straight up (put the hand with setHandTarget), the left arm out (use
//                   with carryCage). act: 0 on tiptoe .. 1 at the top of a little jump, the feet 0.2 off the floor.
//     dangle        loop. ORIGIN = HIS RIGHT WRIST JOINT (the palm centre is 0.057 above it): put it at the adult's
//                   mount('handR') position, keep his group upright and turn it by its yaw only. aim pitch: 0 hanging
//                   straight down under the hand (hips 0.79 below), legs swinging .. 90 streaming out horizontally ALONG
//                   HIS LOCAL +Z, FACE UP (hips at (0, 0, 0.79), feet at z ~1.4), free arm and legs trailing and kicking.
//                   To trail him downstream, yaw his group so that his +Z points downstream. act: 0 limp .. 1 fighting,
//                   the left hand clawing up at the adult's arm above his wrist.
//     hugSide       loop. Origin at his feet. In the adult's frame (holdChild, or gripReach at act 1) he stands at
//                   HUG = (-0.34, 0, +0.10), turned yaw +80 degrees (facing the adult's right hip), both arms round the
//                   adult's waist, cheek pressed into the adult's side, eyes shut, knees bent.
//     mountShoulders one-shot, 1.6 s, the boy's half of liftChild. Until 0.5 s (LIFT.mountAt) his origin is at his feet,
//                   0.45 in front of the adult and facing him (yaw 180 in the adult's frame); FROM 0.5 s his group must
//                   sit on the adult's mount('shoulders') (position and orientation), and the clip carries on in that
//                   frame, ending exactly in rideShoulders. His armpits stay between the adult's palms throughout (the
//                   clip evaluates the adult's liftChild itself), his hands on the adult's forearms, turning to face the
//                   adult's way between 0.72 and 1.04 s.
//     cheer         one-shot, 0.9 s: both fists up and a little jump (0.09 m), in place.
//
// WP26: THE FLOODED DECK, THE HATCH, THE GALE (metres, figure frame as above; the numbers are exported from clips.js:
// SWIM, TOW, GASP, HAUL, SURFACE, PLATE, DESK, PULL, CRADLE, CLIMB + climbOutOrigin(), WIRE, POST, BELT_BACK).
// Heights quoted are the hero's; for another figure scale body-relative numbers by height / 1.78 (props such as the
// desk, the ledge, the post, the plate and the frame are world metres and are not scaled).
// Under water. ORIGIN = THE MIDDLE OF THE TRUNK (4 cm under the chest joint; 1.22 above the feet of the standing hero)
// for swimUnder, swimHover, gaspPocket, haulUnder, surfaceGasp. The lifebelt (setLifebelt) is kept clear of the arms.
//     swimUnder     loop, SWIM.cycle 1.8 s (setSpeed for cadence). Breaststroke face down, the body along +Z, head
//                   forward: 0-0.29 s arms sweep out, 0.25-0.58 down, back and in under the chin, 0.54-0.83 shoot
//                   forward; 0.47-0.79 legs drawn up, 0.79-1.15 the kick; then a glide, arms ahead (hands ~0.6 ahead of
//                   the shoulders). aim pitch (+-70, + = heading up) pitches the whole body about the origin; aim yaw
//                   banks it 0.3 x yaw (the level turns the group). act: 0 full hard stroke .. 1 gliding, arms ahead,
//                   legs together, a faint flutter. Eyes open, mouth shut.
//     swimHover     loop 2.6 s. Upright, sculling at the hips (hands about (+-0.36, -0.36, 0.14)), legs bicycling.
//                   act: 0 calm .. 1 out of air: jerky, head thrown back, the right hand at the throat (from act 0.25).
//     gaspPocket    loop 2.6 s. Upright, face up in an air pocket: mouth 0.44 above the origin (GASP.mouth; ~0.32 on the
//                   boy), the left palm flat up on the ceiling at (0.14, 0.555, 0.06) (GASP.palm*): put the ceiling's
//                   underside at GASP.ceiling = 0.57; the nose is ~0.08 under it. The right hand sculls. act: 0 heaving
//                   gently .. 1 heaving hard (faster, mouth wider). The palm does not move with act.
//     haulUnder     loop 1.6 s. Upright, both soles flat on a frame at x = HAUL.frameX (0.45, his left), ankles at
//                   y -0.70 / -0.96; leaning away to the right. Hands on an edge in front, palms toward +X (gripping
//                   the edge's right side): HAUL.start (act 0, taking the strain) .. HAUL.end (act 1, end of the heave);
//                   setHandTarget wins.
//     surfaceGasp   one-shot 1.4 s, then holds. Surface SURFACE.y = 0.25 above the origin. 0-0.3 head down coming up
//                   (mouth 0.19 above the origin, under water), head thrown back by 0.3 (mouth 0.41), a great gasp
//                   0.2-0.55, three coughs 0.56-0.93 (mouth dips to 0.35), the right hand wipes the face and the head
//                   shakes 0.9-1.24, settles 1.18-1.4 into `tread` at clip time 0 with its trunk at the origin (mouth
//                   0.35). The mouth is clear of water at 0.2 m depth (>= 0.26 above the origin) from 0.22 s on. To go on
//                   treading: play('tread', { fade: 0 }) and lower the group by SURFACE.treadTrunk (1.2) x height/1.78 in
//                   the same frame (tread's origin is at the feet).
//   the boy towed
//     holdBelt      loop 1.8 s, boy. ORIGIN = the midpoint of his two palms (TOW.half 0.06 either side, fists closed on
//                   the belt). Put his group at the adult's mount('beltBack') world POSITION with the adult's YAW (no
//                   pitch, no roll) and setAim(0, adult pitch): his body is then parallel to the adult's, face down,
//                   shoulders 0.26 above and 0.33 behind his hands (in the adult's body frame), trailing over the
//                   adult's legs (17 cm between bone axes at the closest, every pitch, every act). act: 0 holding his
//                   breath (eyes screwed up, mouth shut, weak flutter) .. 1 thrashing, hauled in closer, the left hand
//                   clawing up the adult's back (from act 0.4 it leaves the belt), bubbles from the mouth.
//     tugBelt       one-shot 0.7 s, boy: two sharp tugs (0.04-0.3, 0.34-0.62), his whole body jerking in toward his
//                   hands; ends exactly in holdBelt (same origin): then play('holdBelt').
// The hatch (origin at the feet)
//     liftEdge      loop 2 s, adult. Hands under a plate's edge PLATE.z = 0.5 ahead, x +-0.22, palms up: act 0 crouched,
//                   hands at 0.8 .. act 1 upright driving, hands at 1.35, arms shaking. With hand targets the crouch
//                   follows their height (0.8 .. 1.35), and act only gives the effort / shake.
//     shoveOver     one-shot 0.9 s from liftEdge at act 1: the last drive up and forward to 0.26 s (hands ~1.62 high,
//                   0.74 ahead, right foot in), let go and stagger (left foot forward) to 0.46, hands on the knees, bent
//                   over, from 0.7. Holds.
//     pinned        loop 2.2 s, crew. Desk top DESK.y 0.78, front edge 0.3 ahead. The right palm flat on it at DESK.hand
//                   (-0.14, 0.8, 0.75) or the level's target (the shoulder is put over the elbow from it), the forearm
//                   flat, the left hand heaving up under the weight's edge at about (0.03, 0.85, 0.52), weight on the
//                   left leg, face turned to his left. act: 0 enduring .. 1 crying out.
//     pullArm       loop 1.6 s, boy. Fists round a forearm running along Z: PULL.hands (left (0, 0.86, 0.5), right
//                   (0, 0.86, 0.39)) or the level's targets; leaning back 16 .. 30 degrees from the feet. act: effort.
//     cradleHand    loop 4.2 s, crew. Hip against a ledge on his right (side face x = CRADLE.sideX -0.26, top 1.1), the
//                   right hand held against the chest (parent a rag to mount('handR')), the left index finger tapping on
//                   a ledge in front (front face z 0.32, top 1.1): act 0 finger raised .. 1 fingertip on the ledge at
//                   CRADLE.tap (0.13, 1.1, 0.45); the wrist stays put, the head nods with it.
// The roof in a gale (origin at the feet)
//     climbOut      one-shot 1.7 s. Hatch frame: origin at the centre of a 0.7 m square opening, roof (and coaming top)
//                   y = 0, the wall ladder under its front edge. Move the group along climbOutOrigin(t, out) (CLIMB.path:
//                   (0, -1.55, -0.02) at 0 on the ladder; (0, -1.05, 0.02) at 0.45 pressed up on locked arms, palms on
//                   the roof at (+-0.25, 0.02, 0.45); (0, -0.48, 0.3) at 0.85 a knee over; (0.42, 0, 0.42) at 1.12 rolled
//                   on to the left side beside it; (0.45, 0, 0.5) at 1.4 on hands and knees; (0.45, 0, 0.55) at 1.7 up
//                   on the right knee into the wind, the left forearm before the eyes). Holds.
//     windLean      loop 2.6 s. Braced into a head wind, leaning 13 .. 21 degrees from the ankles, feet wide, the left
//                   forearm before the brow. aim yaw: the wind comes from there (the whole stance turns to face it).
//                   act: 0 stiff breeze .. 1 bent double, the right foot staggering half a step back and won back.
//     windCrouch    loop 2 s. Right knee and left palm (0.42, 0.025, 0.42) on the roof, flat, head down, the right fist
//                   round something low in front (default (-0.12, 0.1, 0.64), or setHandTarget). act: flatter.
//     wireReach     loop 1.7 s. Braced stand, the right arm up and out after a whipping wire, the left arm out for
//                   balance; the trunk tilts, turns and rises on the toes toward the hand target and the head follows it
//                   (also at act 0). Without a target: WIRE.half (-0.28, 1.45, 0.22) .. WIRE.catch (-0.28, 2.05, 0.35).
//                   act: 0 watching, arm half up .. 1 lunging at full stretch. Targets are met within 2 cm from 1.2 to
//                   1.7 m up anywhere 0.8 m out in front, and up to ~2.15 m within 0.3 m out; beyond, the arm straightens.
//     wireHaul      loop 1.2 s (setSpeed). Leaning back 13 .. 24 degrees (act), hand over hand on a wire along Z at
//                   x = 0, WIRE.y 1.22 high, each hand pulling from 0.52 to 0.2 ahead of the shoulders; the legs march in
//                   place (the owner moves the group backward). setHandTarget per hand wins.
//     tieOff        loop 1.8 s. Post top POST.y 1.25, POST.z 0.45 ahead (radius 0.05). The left palm holds the wire on
//                   the near face just under the top; the right fist circles the top (radius 0.11, 0.9 s a turn) or
//                   follows setHandTarget. act: 0 starting .. 1 hauling the last turn tight (hand back to about
//                   (-0.26, 1.04, 0.28), leaning back).
// WP28: THE LEAP OUT OF THE FALLING LIFT CAR (clips.js LEAP, TUMBLE; the lobby's builder's block at the end of the table)
//   gateLeap        one-shot LEAP.duration (2.5 s), adult. Until LEAP.touch the HIPS are at (0, LEAP.hipY(t), 0) and,
//                   while the push lasts (LEAP.push), the feet are planted at (+-0.13, 0, -LEAP.drive(t)) on the roof:
//                   the owner carries the group so the hips follow its path (the push, then one ballistic arc) and
//                   setSpeed()s the flight so the touch-down key falls when the hips are LEAP.hipTouch over the floor.
//                   Crouched with the left palm on the back of a boy at LEAP.boy -> the drive, the left arm shoving him
//                   out ahead -> toe-off -> stretched, arms reaching for the floor -> both hands down -> the arms give,
//                   on the front, sliding (the owner slides the group) -> head up, turned left -> hands and knees ->
//                   one knee -> idle. From the touch-down on the origin is on the floor.
//   gateTumble      one-shot TUMBLE.duration (2.4 s), the boy: the same convention (TUMBLE.*). Crouched with a cage's
//                   ring in his left fist (TUMBLE.cage) -> springs -> dives -> his right hand down, chin in, the left
//                   hand lets go -> over the shoulder in a roll -> sitting up -> kneeling -> idle.
//   edgeCrouch / edgeCrouchBoy   loops: the first poses of the two, held while they wait at the edge.
//
//
//
//
//
//
// WP31: THE WARDROBE BOAT (metres, figure frame, +Z ahead, +X its LEFT; the numbers are exported from clips.js: SKIFF,
// PADDLE, PUSH, BOARDING + boardBoatOrigin(), DUCKB, LIEWALK + lieWalkPalm(), STRIKE, LIFTUP + liftThroughPath(),
// WRIGGLE + wriggleOutOrigin(), SITB, TORCH, COLLAR, BAIL). Heights are the hero's (man and woman agree within 1.5 cm).
// BOAT FRAME: the boat's inside floor y = 0, gunwales SKIFF.depth 0.47 above it, inside x -0.405 .. +0.405, +Z toward
// the bow, outer length 1.9 (ends at -0.95 / +0.95), walls 0.025, the water 0.17 above the inside floor.
// BOARD COORDINATES (the 0.35 x 0.9 x 0.02 door): origin at its centre, x across (+x the outboard edge), y along (+y the
// grip end), z through it. Lying on the back (lieWalk, lieBoat) the figure's LEFT is -X.
//   loops
//     wadePush      in step with `wade` (its legs; ground speed = groundSpeed('wade')). Palms on the top edge of what is
//                   pushed: default (+-0.25, 1.07, 0.55) (the edge 2 cm under them); setHandTarget wins and the trunk
//                   leans after the targets (edges 0.95 .. 1.15 high met within 2 cm). act: effort (lean 14 .. 27 deg).
//     paddleKneel   ORIGIN = the floor between the knees (knee joints 0.03 ahead of it), kneeling, sitting back on the
//                   heels, toes tucked; nothing reaches more than 0.472 behind the origin (the stern's inside is 0.475
//                   behind it when the origin is 0.50 ahead of the stern end). Top of the head 1.148 above the origin at
//                   rest (not 0.95: a 1.78 m figure sitting on its heels). The board: PADDLE.top / .low are the top and
//                   the lower palm in board coordinates; parent the board to the TOP hand's mount with PADDLE.inTop
//                   (mount('handR') while aim yaw >= PADDLE.switchYaw (-15), else mount('handL')): it is right at
//                   every act, every phase and through the change of side. aim yaw >= 0: paddles on the LEFT (right
//                   hand on top, left hand low on the inboard edge); yaw <= -30: on the RIGHT (mirror); between, the
//                   change of side (lifted out, carried across diagonally, upright in front at -15 where the lower
//                   hand has come up beside the top one and takes it over): ease the yaw through 0 .. -30 in ~0.8 s.
//                   act: 0 resting, the board across the gunwales (PADDLE.rest, its centre 0.48 up over the knees)
//                   .. 0.35 paddling .. 1 digging hard (off the heels a little, deeper blade, more lean). PADDLE.cycle
//                   1.4 s a stroke (setSpeed): catch ahead (lower palm z 0.30) 0, pull back alongside to -0.22 by 0.5,
//                   lift and feather to 0.62, return over the water, dip in at 0.92 .. 1.
//     duckBoat      ORIGIN as paddleKneel. act 0 sitting on the heels, hands on the thighs (top 1.143) .. 0.5 (0.786)
//                   .. 1 folded flat over the knees, forearms over the back of the head (top 0.39 man / 0.40 woman).
//                   The board lies on its long edge against the right wall: DUCKB.board (relative to the origin).
//     lieWalk       ORIGIN = the floor under the small of the back, head toward +Z. Feet flat 0.50 behind the origin,
//                   toes 0.70 behind it (the origin 0.75 ahead of the stern end clears the stern); knees fallen apart,
//                   their tops 0.46 up; nothing but the forearms and hands above the gunwale. Palms flat up on a ceiling
//                   LIEWALK.ceiling (0.6) above the origin by default, walking: each palm plants up-and-ahead of the head
//                   (z 0.76), pushes back to over the chest (z 0.24) for 0.55 of LIEWALK.cycle (1.6 s), drops 0.12 and
//                   returns; the hands half a cycle apart. With hand targets the clip reads the ceiling height from
//                   them; lieWalkPalm(t, i, ceilingY, out) gives where the default palm is (hero, phase 0), met within
//                   2 cm for ceilings 0.5 .. 0.7 (at 0.75 the arms are straight and the stroke shortens). act: effort.
//     strikeUpReady ORIGIN as paddleKneel. The board held end-on beside the right side of the head, both fists on its
//                   rear edge (STRIKE.right / .left), rigid in mount('handR') by STRIKE.inR. act (wind-up): 0 the top end
//                   at (-0.3, 0.92, 0.1) .. 1 drawn down and back, the top end at (-0.3, 0.83, 0.1), the bottom end near
//                   the floor beside the right hip. The head stays bowed and turned away (to the left).
//     liftThrough   ORIGIN = the feet on the boat's floor, braced wide. The opening: far rim LIFTUP.rim (0, 1.05, 0.5),
//                   near edge z -0.3, x +-0.4; the head and shoulders up through it. The palms on the boy's waist (his
//                   lower-spine frame, LIFTUP.waist) worked out on his own liftedThrough pose: put his group (his hips)
//                   at liftThroughPath(act) in this figure's frame with this figure's yaw: k 0 (0, 0.717, 0.34) standing
//                   on the floor, k 0.5 (0, 0.93, 0.42), k 1 (0, 1.13, 0.47) his hips at the rim. act = his act.
//     bailBoat      ORIGIN, knees and feet exactly paddleKneel's. BAIL.cycle 0.9 s: both fists on a top hat's brim
//                   (mount('handR') carries the hat: BAIL.hat; the left fist on the brim opposite), down between the
//                   knees (hands 0.14 over the floor) at BAIL.scoop 0.08, up and out over the STARBOARD gunwale, the
//                   wrists rolling the opening out and down, emptying at BAIL.tip 0.5 (the hat's centre (-0.46, 0.72,
//                   0.1)), and back; trunk, shoulders and head follow the hat.
//   the boy
//     sitBoat       ORIGIN = his seat on the floor. Knees drawn up, the torch out ahead at chest height in the right fist
//                   (TORCH along mount('handR') +Y), the left palm on the gunwale at SITB.gunwale (0.4175, 0.49, 0.05)
//                   or setHandTarget. aim (+-50 yaw, +-25 pitch) swings the torch arm and the head. act 0 sitting up (top
//                   of the head 0.728) .. 1 ducked over his parted knees, the torch by his feet, the left hand down inside
//                   the wall (top 0.41). Put the origin 0.52 behind the bow end: below the gunwale nothing of him reaches
//                   more than 0.485 ahead of it (the ducked head; the bow's inside is then 0.495 ahead).
//     lieBoat       ORIGIN = the floor under the small of his back, head toward +Z, knees bent (feet 0.5 behind in rig
//                   units, 0.43 m), the torch upright on his chest in both fists, eyes wide. act 1: pressed flat, head
//                   turned away, eyes screwed shut. Top 0.35 (0.32 at act 1).
//     liftedThrough ORIGIN = his hips. act k as liftThrough's: 0 standing (his feet 0.717 below the origin), arms up;
//                   0.5 the hands on the rim; 1 lying over the rim, forearms flat on the floor above, legs hanging.
//     haulCollar    ORIGIN = the floor between his knees; the opening's edge COLLAR.edge (0.12) ahead. Fists on a strap
//                   running across at default (+-0.07, -0.18, 0.35) or setHandTarget: met from 0.10 to 0.30 below the
//                   knees (the body goes down over the edge for a lower strap; 0.5 below is out of a boy's reach).
//                   act: effort (heaving back, mouth open).
//   one-shots
//     boardBoat     1.8 s, holds. Move the group along boardBoatOrigin(t) (BOAT FRAME with its origin at the paddleKneel
//                   origin): (0, -0.63, -0.95) feet on the passage floor 0.45 behind the stern's top edge (0, 0.47,
//                   -0.5), palms flat on the edge; dip 0.35; heaved up on straight arms 0.75 (0, -0.33, -0.86); belly
//                   over the edge, hands on the boat's floor 1.05 (0, -0.05, -0.62); right knee on the edge 1.3
//                   (0, 0, -0.33); rolled in, the left knee over 1.45 (0, 0, -0.2); hands and knees 1.62 (0, 0, -0.06);
//                   sitting back on the heels 1.8 at (0, 0, 0), ending exactly in paddleKneel at act 0 (play it next).
//     strikeUp      0.4 s, then back to strikeUpReady at the same act: driven straight up, the board's upper end at
//                   STRIKE.point (-0.3, 1.05, 0.1) at STRIKE.time 0.12 s, a judder to 0.2 s, drawn back by 0.4 s.
//     wriggleOut    1.2 s, holds kneeling. From liftedThrough at act 1; move the group along wriggleOutOrigin(t) (RIM
//                   FRAME: origin at the middle of the far rim, the floor above y = 0, +Z away from the opening):
//                   (0, 0.08, -0.03) his hips at the rim; elbows down 0.3; a knee up over the rim 0.6; hands and knees
//                   0.85 (0, 0, 0.32); turning round 1.02; 1.2 kneeling at (0, 0, 0.5) FACING the opening (-Z), bent
//                   over it looking down (the origin then between his knees).
// TOGETHER (checked in tools/smoke/humanoid.mjs): sitBoat 0.88 ahead of paddleKneel on the centre line (the brief's 1.0
// puts the ducked boy's head through the bow): the board clears the boy (> 0.2 m), both gunwales, the stern and the hull through whole strokes on either side and the change of side.
// lieWalk + lieBoat: the boat's 1.85 m inside cannot hold both lying full length in line (about 2.2 m of bodies);
// the boy's origin goes 0.56 from the bow end (his crown at the bow wall), the adult's 0.75 from the stern end, and
// the boy's feet rest on the top of the adult's lifebelt (setFootTarget on the boy: the adult's chest-joint points
// (+-0.06, 0.2, 0.26), as the viewer's pair=lie does). liftThrough + liftedThrough: palms on the waist within 2 cm.
// (end of WP31)
// =====================================================================================================

import * as THREE from 'three';
import { RNG, clamp, lerp, damp, smoothstep } from '../core/mathx.js';
import { makeRig, Pose, J, PARENT, CHILD_RIG } from './rig.js';
import { CLIPS, GAIT, ARM_POSES, PALM, BELT_BACK } from './clips.js';
import { buildBody, makeOutfit, mergeRigid, Lease, REF_HEIGHT } from './body.js';
import { applyGrip } from './hands.js';
import { SHADOW, makeShadowGeometry, makeShadowMaterial, makeWetMaterial } from './extras.js';

export { GAIT };

export const HUMANOID_CLIPS = [
  'idle', 'walk', 'run', 'wade', 'wadeIdle', 'sleep', 'brace', 'stroll', 'leanRail', 'talk', 'lookout',
  'wakeUp', 'tryDoor', 'ramDoor', 'burstThrough', 'flinch', 'stumble', 'point', 'jump',
  // chapter 1: the wardrobe, the lifebelt, the porthole, the foot of the door, afloat in the lifebelt
  'gripHandle', 'pullHandle', 'donLifebelt', 'braceWave', 'knockdown', 'kick', 'tread',
  // chapter 3: under the smoke, the fire hose, the Morse key
  'crouchWalk', 'crouch', 'hose', 'keyDesk',
  // chapter 4: in the sea
  'swim', 'cling',
  // contact and rescue: the adult
  'ladder', 'reachDown', 'kneelReach', 'axeReady', 'rideBrace', 'duck', 'holdChild', 'gripReach', 'hang',
  'haulUp', 'kneelHaul', 'axeStrike', 'elbowGlass', 'leap', 'boltDraw', 'liftChild', 'catchHigh', 'landTuck', 'shieldFace',
  // the boy
  'rideShoulders', 'piggyback', 'reachUp', 'dangle', 'hugSide', 'mountShoulders', 'cheer',
  // the flooded deck, the hatch, the roof in a gale (WP26)
  'swimUnder', 'swimHover', 'gaspPocket', 'haulUnder', 'surfaceGasp', 'holdBelt', 'tugBelt',
  'liftEdge', 'shoveOver', 'pinned', 'pullArm', 'cradleHand',
  'climbOut', 'windLean', 'windCrouch', 'wireReach', 'wireHaul', 'tieOff',
  // WP28: the leap out of the falling lift car (Part 3; the lobby's builder)
  'edgeCrouch', 'gateLeap', 'edgeCrouchBoy', 'gateTumble',
  // WP29: the waterfall (Part 4; the staircase's builder; each clip's contract is in its block in clips.js)
  'railHaul', 'clingBack', 'slideOff', 'swingLand',
  // --- BEGIN WP31 clips: the wardrobe boat
  'wadePush', 'boardBoat', 'paddleKneel', 'duckBoat', 'lieWalk', 'strikeUpReady', 'strikeUp', 'liftThrough',
  'sitBoat', 'lieBoat', 'liftedThrough', 'wriggleOut', 'haulCollar', 'bailBoat',
  'ladderUp', 'ladderDown',
  // --- END WP31 clips
];

// joint + local offset (rig units) reported by getBonePosition
const BONES = {
  head: [J.head, 0, 0.03, 0.01],
  eyes: [J.head, 0, 0.012, 0.085],
  chest: [J.chest, 0, 0.1, 0.03],
  hips: [J.hips, 0, 0, 0],
  handL: [J.handL, 0, -0.075, 0],
  handR: [J.handR, 0, -0.075, 0],
  footL: [J.footL, 0, 0, 0],
  footR: [J.footR, 0, 0, 0],
};

const MOUTHS = { closed: 0, open: 1, shout: 2 };
const FACE_INDEX = { pain: 0, strain: 1, fear: 2, effort: 3, relief: 4 };
// a clip's pinned hand (its wrist goal, rig units) this close to one of these joints is on the body (see _overlay)
const BODY_HOLD = [
  [J.head, 0.27],
  [J.neck, 0.2],
  [J.chest, 0.26],
];
// setExpression: how each one sets the head (degrees: neck/head pitch + = chin down, roll, yaw), the shoulders (clavicle
// lift) and the jaw (morph 0..1). The face itself is painted for it (head.js FACE_EXPRESSIONS).
const EXPR_SET = {
  pain: { pitch: 9, roll: 7, yaw: -8, clav: 7, jaw: 0.1 },
  strain: { pitch: 7, roll: 0, yaw: 0, clav: 8, jaw: 0.06 },
  fear: { pitch: -9, roll: 0, yaw: 0, clav: 9, jaw: 0.42 },
  effort: { pitch: 10, roll: -3, yaw: 0, clav: 5, jaw: 0.1 },
  relief: { pitch: -7, roll: 3, yaw: 0, clav: -5, jaw: 0.16 },
};
const D = Math.PI / 180;

// mount points: [joint, x, y, z (rig units, joint frame; z of 'back' is in metres, see _updateMounts), frame]
// frame: 'chest' = oriented like the chest joint, 'hand' = the grip frame of a hand, 'belt' = out to the left side
const MOUNTS = {
  shoulders: [J.chest, 0, 0.02, -0.045, 'chest'], // (y, z: above / behind the neck joint)
  back: [J.chest, 0, 0.1, -0.12, 'chest'],
  handL: [J.handL, 0, -PALM, 0, 'hand'],
  handR: [J.handR, 0, -PALM, 0, 'hand'],
  belt: [J.hips, 0.165, 0.075, 0.0, 'belt'],
  beltBack: [J.hips, 0, BELT_BACK[0], BELT_BACK[1], 'beltBack'],
};
const _basis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
// hand frame -> grip frame: +Y along the fist from the little finger toward the thumb (the hand joint's +Z), +Z out
// of the palm (the left palm faces the hand joint's -X, the right one its +X)
const Q_GRIP = [_basis([0, -1, 0], [0, 0, 1], [-1, 0, 0]), _basis([0, 1, 0], [0, 0, 1], [1, 0, 0])];
// hips frame -> belt frame: +Y up, +Z out to the left side
const Q_BELT = _basis([0, 0, -1], [0, 1, 0], [1, 0, 0]);
// hips frame -> belt-back frame: +Y up the spine, +Z out of the back
const Q_BELT_BACK = _basis([-1, 0, 0], [0, 1, 0], [0, 0, -1]);
// the joints an arm pose or a hand target replaces, per side
const ARM_JOINTS = [
  [J.clavL, J.armL, J.foreL, J.handL],
  [J.clavR, J.armR, J.foreR, J.handR],
];

// joint chains from the hips down (mounts and hand errors are read off the joints as applied)
const CHAINS = PARENT.map((_, j) => {
  const c = [];
  for (let k = j; k >= 0; k = PARENT[k]) c.unshift(k);
  return c;
});

/** A hand or foot held at a world point (setHandTarget / setFootTarget). */
class LimbTarget {
  constructor() {
    this.src = null; // the caller's vector, read every frame
    this.last = new THREE.Vector3(); // where it was last: the limb eases back to the clip from here
    this.pole = null;
    this.palm = null;
    this.grip = null;
    this.blend = 0.15;
    this.k = 0; // 0..1 linear; the weight is smooth(k)
    this.w = 0;
    this.err = 0;
    this.save = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  }
}
const TAU = Math.PI * 2;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _t = new THREE.Vector3();
const _sh = new THREE.Vector3();
const _pl = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _jp = new THREE.Vector3();
const _jq = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();

export class Humanoid {
  constructor(opts = {}) {
    this.preset = opts.preset || 'hero';
    this.seed = opts.seed ?? 1;
    this.outfit = makeOutfit(this.preset, this.seed, !!opts.female);
    this.female = this.outfit.female;
    this.height = this.outfit.height * (opts.scale ?? 1);
    this.clips = HUMANOID_CLIPS.slice();
    this.current = 'idle';
    this.mouth = 'closed';
    this.wet = 0;
    this.wetLevel = null;
    this.lifebelt = false;
    this.firstPerson = false;
    this.grip = [0.3, 0.3];

    const rng = (this._rng = new RNG((this.seed >>> 0) * 131 + 7));
    // both hero variants stand on the same skeleton (outfit.rig), so every clip and contract holds for both
    // (the child stands on a skeleton of his own; rig.top is the crown of the head in rig units, 1.78 for adults)
    this._rig = makeRig(this.outfit.rig);
    this._scale = this.height / (this._rig.top || REF_HEIGHT);
    // groundSpeed() is asked every frame by the player controller: answer from a table instead of multiplying, so
    // that it hands back the same stored number and never allocates (a fresh double result is boxed on the heap
    // whenever the engine has not inlined the call)
    this._gaitSpeed = new Map();
    for (const name of Object.keys(GAIT)) this._gaitSpeed.set(name, GAIT[name].speed * this._scale);
    this._ctx = {
      u: 1 / this._scale,
      female: this.female,
      phase: this.preset === 'hero' ? 0 : rng.next(),
      wade: 0, // see setWade
      strollHands: this.female ? 'front' : rng.pick(['behind', 'behind', 'pockets']),
      aimYaw: 0, // see setAim
      aimPitch: 0,
      act: 0, // see setAct
      // the hand targets as the clips see them (figure-local rig space) and their weight 0..1 (see setHandTarget)
      handT: [new THREE.Vector3(), new THREE.Vector3()],
      handOn: [0, 0],
    };
    this._blinkIn = rng.range(1.5, 4);
    this._blinkLeft = 0;
    this._eyesClosed = false;
    this._faceShown = 0;
    this._mouth = 0;
    this._jaw = 0;
    this._gripOverride = [null, null];
    this._shiver = 0;
    // expression (setExpression): the one shown, its weight, the one asked for; talking (setTalking)
    this.expression = null;
    this.talking = false;
    this._exprCur = null;
    this._exprW = 0;
    this._exprTo = null;
    this._exprAmt = 0;
    this._talkT = rng.range(0, 10);
    this._talkJaw = 0;
    this._faceKey = '';
    // turns: how fast the owner is turning the group (rad/s, damped), for the lean into a turn in the gaits
    this._turnYaw = null;
    this._turnRate = 0;
    // hands the clip pins on the body (see _overlay): the joint they ride on, their place in its frame
    this._bodyHold = [-1, -1];
    this._bodyW = [0, 0];
    this._bodyLocal = [new THREE.Vector3(), new THREE.Vector3()];
    // the clip's pinned hands re-pinned after the overlay: the weight (eased), the last goal [x, y, z, pole x, y, z]
    this._pinW = [0, 0];
    this._pinGoal = [new Float64Array(6), new Float64Array(6)];
    this._pinPole = [0, 0, 0];
    this._pinSave = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
    this._wadeTo = 0;
    this._lifeT = rng.range(0, 10);
    this._lookTarget = null;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._wetMats = null;
    this._hairMat = null;
    this._belt = null;
    this._shadowStrength = 1;
    this._shadowLift = 0;

    this.group = new THREE.Group();
    this.group.name = `Humanoid:${this.preset}`;
    this._figure = new THREE.Group();
    this._figure.scale.setScalar(this._scale);
    this.group.add(this._figure);
    this._lease = new Lease();
    const body = (this._body = buildBody(this.outfit, this._rig, this._lease));
    this._joints = body.joints;
    this._faceMaterial = body.faceMaterial;
    this._skirt = body.skirt;
    this._figure.add(body.root);
    // a child stands about six and a third heads tall, not seven and a half: his own skeleton (rig.js CHILD_RIG:
    // shorter legs and neck, narrow shoulders) and the head (with its hair and cap) a little larger on its joint
    if (this.outfit.child) this._joints[J.head].scale.fromArray(CHILD_RIG.head);
    // both hands: one skinned mesh on the finger bones (bound here, in the bind pose)
    this._figure.add(body.hands.mesh);
    this._figure.updateWorldMatrix(true, true);
    this._handSkeleton = new THREE.Skeleton(body.hands.bones);
    body.hands.mesh.bind(this._handSkeleton);
    body.hands.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0, 0), 1.7); // wherever the arms reach
    // long hair: one skinned mesh between head, neck and chest, bound in the bind pose like the hands
    this._hairSkeleton = null;
    if (body.hairBones) {
      this._figure.add(body.hair);
      this._hairSkeleton = new THREE.Skeleton(body.hairBones);
      body.hair.bind(this._hairSkeleton);
      body.hair.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0, 0), 1.7);
    }
    // crowd figures: merge segments that share a material into rigidly skinned meshes (~20 -> ~10 draw calls)
    const merge = opts.merge ?? this.preset !== 'hero';
    this._merged = merge ? mergeRigid(this._figure, body.root, body.joints) : null;

    // contact shadow: one shared quad + shader for every figure
    this._shadow = null;
    if (opts.groundShadow ?? true) {
      const m = new THREE.Mesh(this._lease.geometry('groundShadow', makeShadowGeometry), this._lease.sharedMaterial('groundShadow', makeShadowMaterial));
      m.name = 'groundShadow';
      m.renderOrder = SHADOW.renderOrder;
      m.castShadow = false;
      m.receiveShadow = false;
      this._shadow = m;
    }
    if (this.preset === 'hero') {
      // the player's avatar: build now what the chapters switch on later, so nothing hitches in play
      this._belt = body.makeLifebelt();
      this._makeWettable();
      body.faceMap(false, 1);
      body.faceMap(false, 2);
    }

    // targets, arm poses and mounts (see setHandTarget, setFootTarget, setArmPose, mount)
    this._handT = [new LimbTarget(), new LimbTarget()];
    this._footT = [new LimbTarget(), new LimbTarget()];
    this._armSlots = [
      { name: null, k: 0, w: 0, on: false, blend: 0.25 },
      { name: null, k: 0, w: 0, on: false, blend: 0.25 },
    ];
    this.armPose = null;
    this._mounts = new Map();
    this._eachMount = (m, name) => this._updateMount(name, m);
    this._inv = new THREE.Matrix4();
    this._final = new Pose(this._rig);
    this._armTmp = new Pose(this._rig);
    this._out = new Pose(this._rig);
    this._from = new Pose(this._rig);
    this._eval = new Pose(this._rig);
    this._prevEval = new Pose(this._rig);
    this._scratch = new Pose(this._rig);

    // active clip and the one being faded out (null = fading from the frozen snapshot in _from)
    this._clip = { name: 'idle', time: 0, speed: 1 };
    this._prev = null;
    this._fade = { t: 0, dur: 0 };
    this._oneShot = null;
    this._loop = 'idle';
    this.update(0);
  }

  /** Cross-fade to a looping clip. */
  play(name, opts = {}) {
    if (!this._check(name)) return;
    const restart = opts.restart ?? false;
    if (this.current === name && !restart && !this._oneShot) {
      if (opts.speed !== undefined) this._clip.speed = opts.speed;
      return;
    }
    // sync: one gait taking over from another starts at the same point of the stride, so the feet keep step
    let time = 0;
    const from = CLIPS[this._clip.name];
    if (opts.sync && !this._oneShot && from.loop && from.duration > 0) {
      const ph = this._clip.time / from.duration;
      time = (ph - Math.floor(ph)) * CLIPS[name].duration;
    }
    this._finishOneShot();
    this._loop = name;
    this._start(name, time, opts.speed ?? 1, opts.fade ?? 0.25);
  }

  /**
   * How hard water drags at the legs, 0 (dry) .. 1 (thigh-deep): the `walk` clip grows heavier with it (feet lifted
   * clear, a lean, arms out) so that the gait thickens gradually instead of switching. Eased over about half a second.
   */
  setWade(k, now = false) {
    this._wadeTo = clamp(k || 0);
    if (now) this._ctx.wade = this._wadeTo; // (stills, tests: no easing)
  }

  /** Play a one-shot; resolves when it ends (or when another clip takes over). */
  playOnce(name, opts = {}) {
    if (!this._check(name)) return Promise.resolve();
    let time = 0;
    if (this._oneShot && this._clip.name === name && CLIPS[name].restart) time = CLIPS[name].restart(this._clip.time);
    this._finishOneShot();
    // continuing a hit already under way needs no blend; anything else blends in
    const fade = time > 0 ? 0 : opts.fade ?? 0.12;
    this._start(name, time, opts.speed ?? 1, fade);
    return new Promise((resolve) => {
      this._oneShot = { resolve, duration: CLIPS[name].duration, hold: opts.hold ?? true };
    });
  }

  setSpeed(mult) {
    this._clip.speed = mult;
  }

  duration(name) {
    return CLIPS[name]?.duration ?? 0;
  }

  /** Real ground speed (m/s) of a gait clip at setSpeed(1) for this figure; 0 for clips that do not travel. */
  groundSpeed(name) {
    const v = this._gaitSpeed.get(name);
    return v === undefined ? 0 : v;
  }

  setEyesClosed(closed) {
    this._eyesClosed = !!closed;
  }

  /** 'closed' | 'open' (gasp) | 'shout'. */
  setMouth(state) {
    if (!(state in MOUTHS)) {
      console.warn(`[humanoid] unknown mouth state "${state}"`);
      return;
    }
    this.mouth = state;
    this._mouth = MOUTHS[state];
  }

  /** Override a hand's grip (0 open .. 1 fist); null gives it back to the clips. side: 'L' | 'R' | 'both'. */
  setGrip(side, amount) {
    const v = amount == null ? null : clamp(amount);
    if (side !== 'R') this._gripOverride[0] = v;
    if (side !== 'L') this._gripOverride[1] = v;
  }

  /** Wet hair, 0 (dry) .. 1 (soaked): flatter, darker, glossier. */
  setWet(k) {
    this.wet = clamp(k || 0);
    const hair = this._body.hair;
    if (hair.morphTargetInfluences) hair.morphTargetInfluences[0] = this.wet;
    if (this.wet > 0 && !this._hairMat) {
      // the shared hair material must not change for other figures: this one gets its own copy
      this._hairMat = this._body.hairMaterial.clone();
      hair.material = this._hairMat;
    }
    if (this._hairMat) {
      this._hairMat.color.setScalar(lerp(1, 0.5, this.wet));
      this._hairMat.shininess = lerp(22, 70, this.wet);
      this._hairMat.specular.setScalar(lerp(0.03, 0.2, this.wet));
    }
  }

  /** The wet line on the clothes: metres above the feet; the highest level so far counts. null = dry. */
  setWetLevel(y) {
    if (y == null) {
      this.wetLevel = null;
    } else {
      this.wetLevel = Math.max(this.wetLevel ?? 0, Math.max(0, y));
      if (!this._wetMats) this._makeWettable();
    }
    if (!this._wetMats) return;
    const level = this.wetLevel == null ? -10 : this.wetLevel / this._scale;
    for (const m of this._wetMats) m.userData.uWet.value.z = level;
  }

  setLifebelt(on) {
    this.lifebelt = !!on;
    if (on && !this._belt) this._belt = this._body.makeLifebelt();
    if (this._belt) this._belt.visible = this.lifebelt;
    // long hair: the strands in front lie over the cushions (the hair's second morph target)
    const hm = this._body.hair.morphTargetInfluences;
    if (hm && hm.length > 1) hm[1] = this.lifebelt ? 1 : 0;
  }

  /** Shivering / trembling (pain or cold), 0 .. 1, on top of any clip. */
  setShiver(k) {
    this._shiver = clamp(k || 0);
  }

  /**
   * A facial expression over whatever the clip does: 'pain' | 'strain' | 'fear' | 'effort' | 'relief' | null
   * (neutral). amount 0..1. Blended in and out over about 0.2 s (a change of expression passes through neutral).
   */
  setExpression(name, amount = 1) {
    const n = name && EXPR_SET[name] ? name : null;
    if (name && !n) console.warn(`[humanoid] unknown expression "${name}"`);
    this._exprTo = n;
    this._exprAmt = n ? clamp(amount ?? 1) : 0;
    this.expression = n;
    if (n) this._body.faceMap(false, 0, n); // paint it now (not in the middle of a frame later)
  }

  /** While on, the jaw and lips work in an irregular speech rhythm, over the expression. */
  setTalking(on) {
    this.talking = !!on;
    if (this.talking) this._body.faceMap(false, 1);
  }

  /** Where the hose clip points the nozzle: degrees to the figure's left (+) and upward (+) of straight ahead. */
  setAim(yawDeg, pitchDeg) {
    // (each clip clamps to what it can do: the hose to +-40 / -30..40)
    if (Number.isFinite(yawDeg)) this._ctx.aimYaw = clamp(yawDeg, -180, 180);
    if (Number.isFinite(pitchDeg)) this._ctx.aimPitch = clamp(pitchDeg, -90, 90);
  }

  /**
   * Hold a hand's palm centre at a world point (the vector is read every frame); null gives the arm back to the clip.
   * opts: { blend = 0.15 s, pole: world point the elbow leans toward, palm: world direction the palm faces, grip }.
   */
  setHandTarget(side, world, opts = {}) {
    this._setTarget(this._handT[side === 'L' ? 0 : 1], world, opts);
  }

  /** The same for a foot: the ankle joint at `world`. opts: { blend = 0.15 s, pole: world point the knee leans toward }. */
  setFootTarget(side, world, opts = {}) {
    this._setTarget(this._footT[side === 'L' ? 0 : 1], world, opts);
  }

  /** Metres left between the palm and its target after the last solve (0 with no target). */
  handError(side) {
    const T = this._handT[side === 'L' ? 0 : 1];
    return T.src ? T.err : 0;
  }

  /** An Object3D (child of group) that follows a point of the body: 'shoulders' | 'back' | 'handL' | 'handR' | 'belt'. */
  mount(name) {
    let m = this._mounts.get(name);
    if (m) return m;
    if (!MOUNTS[name]) {
      console.warn(`[humanoid] unknown mount "${name}"`);
      name = 'shoulders';
      if ((m = this._mounts.get(name))) return m;
    }
    m = new THREE.Object3D();
    m.name = `mount:${name}`;
    this.group.add(m);
    this._mounts.set(name, m);
    this._updateMount(name, m);
    return m;
  }

  /** Lay a fixed pose of one or both arms over the clip (see ARM_POSES in clips.js); null gives the arms back. */
  setArmPose(name, opts = {}) {
    if (name && !ARM_POSES[name]) {
      console.warn(`[humanoid] unknown arm pose "${name}"`);
      return;
    }
    const [a, b] = this._armSlots;
    const blend = opts.blend ?? 0.25;
    this.armPose = name || null;
    if (a.name === name && name) {
      a.on = true;
      a.blend = blend;
      return;
    }
    // the pose on now fades out in the second slot while the new one fades in
    if (a.name) Object.assign(b, { name: a.name, k: a.k, w: a.w, on: false, blend });
    Object.assign(a, { name: name || null, k: 0, w: 0, on: !!name, blend });
    if (blend <= 0) {
      a.k = a.w = name ? 1 : 0;
      b.name = null;
    }
  }

  /** How far into its action a clip is, 0..1: the Morse key going down (keyDesk), the hose kicking (hose). */
  setAct(k) {
    this._ctx.act = clamp(k || 0);
  }

  /**
   * First person: the figure is not drawn (a camera at the 'eyes' bone would otherwise look out through its own
   * face and across a shoulder that fills half the picture). It is still posed, so the bones can be followed.
   */
  setFirstPerson(on) {
    this.firstPerson = !!on;
    this._figure.visible = !this.firstPerson;
  }

  /** Turn the head a little toward a world-space point; null to stop. */
  setLookTarget(target) {
    if (!target) this._lookTarget = null;
    else (this._lookTarget ||= new THREE.Vector3()).copy(target);
  }

  /** Fade the contact shadow (0 .. 1); lift = metres the owner has raised the group above the floor. */
  setGroundShadow(strength = 1, lift = 0) {
    this._shadowStrength = clamp(strength);
    this._shadowLift = Math.max(0, lift || 0);
    this._updateShadow(this._out);
  }

  getBonePosition(name, target = new THREE.Vector3()) {
    const b = BONES[name] || BONES.hips;
    const j = this._joints[b[0]];
    j.updateWorldMatrix(true, false);
    return j.localToWorld(target.set(b[1], b[2], b[3]));
  }

  update(dt) {
    const clip = this._clip;
    if (dt > 0 && this._ctx.wade !== this._wadeTo) {
      const w = damp(this._ctx.wade, this._wadeTo, 4.5, dt);
      this._ctx.wade = Math.abs(w - this._wadeTo) < 0.002 ? this._wadeTo : w;
    }
    clip.time += dt * clip.speed;
    const def = CLIPS[clip.name];
    const t = def.loop ? clip.time : Math.min(clip.time, def.duration);
    this._readTargets();
    def.pose(this._eval.reset(), t, this._ctx, this._scratch);

    const fade = this._fade;
    if (fade.dur > 0 && fade.t < fade.dur) {
      fade.t += dt;
      const w = smooth(fade.t / fade.dur);
      if (this._prev) {
        const p = this._prev;
        p.time += dt * p.speed;
        const pd = CLIPS[p.name];
        pd.pose(this._prevEval.reset(), pd.loop ? p.time : Math.min(p.time, pd.duration), this._ctx, this._scratch);
        this._out.copy(this._prevEval);
      } else {
        this._out.copy(this._from);
      }
      this._out.mix(this._eval, w).solveGoals();
      if (fade.t >= fade.dur) this._prev = null;
    } else {
      this._out.copy(this._eval);
    }
    // layers over the clip: arm poses, then hand / foot targets (the blend snapshots above never see them)
    const P = this._final.copy(this._out);
    // shiver, the lean into a turn and the expression's head set go on the pose BEFORE any limb is solved, so that
    // hands holding something (the clip's own IK goals, the level's hand targets) stay on what they hold
    this._overlay(P, dt);
    this._layers(P, dt);
    this._apply(P, dt);
    if (this._mounts.size) this._mounts.forEach(this._eachMount);
    this._measureErrors();

    const os = this._oneShot;
    if (os && clip.time >= os.duration) {
      this._finishOneShot();
      if (!os.hold) this._start(this._loop, 0, 1, 0.25);
    }
  }

  /**
   * Proportions measured on the built meshes in the rest pose (arms hanging, hands open), in metres, figure-local.
   * The pose on screen is put back afterwards.
   */
  measure() {
    const j = this._joints;
    const bones = this._body.hands.bones;
    const saved = [...j, ...bones].map((o) => o.quaternion.clone());
    const hips = j[0].position.clone();
    const head = this._body.head;
    const jaw = head.morphTargetInfluences ? head.morphTargetInfluences[0] : 0;
    for (const o of [...j, ...bones]) o.quaternion.identity();
    j[0].position.set(0, this._rig.hipsY, 0);
    if (head.morphTargetInfluences) head.morphTargetInfluences[0] = 0;
    // (updateMatrixWorld, not updateWorldMatrix: skinned meshes refresh their bind inverse only there)
    this.group.updateWorldMatrix(true, false);
    this.group.updateMatrixWorld(true);
    const inv = _m.copy(this.group.matrixWorld).invert();
    const p = new THREE.Vector3();
    /** Visit every vertex (figure-local) of the meshes whose name contains one of `names`. */
    const scan = (names, fn) => {
      this._figure.traverse((o) => {
        if (!o.isMesh || !names.some((n) => o.name.split('+').includes(n))) return;
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i++) fn(o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld).applyMatrix4(inv));
      });
    };
    const span = (names, y0 = -Infinity, y1 = Infinity) => {
      const r = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
      scan(names, (v) => {
        if (v.y < y0 || v.y > y1) return;
        r.minX = Math.min(r.minX, v.x);
        r.maxX = Math.max(r.maxX, v.x);
        r.minY = Math.min(r.minY, v.y);
        r.maxY = Math.max(r.maxY, v.y);
      });
      return r;
    };
    const jointY = (k) => p.setFromMatrixPosition(j[k].matrixWorld).applyMatrix4(inv).y;
    const s = this._scale;
    const H = this.height;
    const headSpan = span(['head']);
    const shoulderY = jointY(J.armL);
    const sh = span(['chest', 'upperArmL', 'upperArmR'], shoulderY - 0.07 * s, shoulderY + 0.05 * s);
    // waist: the narrowest 2.5 cm slice of the trunk between 56 % and 66 % of the height
    const bins = new Map();
    scan(['pelvis', 'abdomen', 'chest'], (v) => {
      if (v.y < 0.56 * H || v.y > 0.66 * H) return;
      const k = Math.floor(v.y / (0.025 * s));
      const b = bins.get(k) || [Infinity, -Infinity];
      b[0] = Math.min(b[0], v.x);
      b[1] = Math.max(b[1], v.x);
      bins.set(k, b);
    });
    let waist = Infinity;
    for (const b of bins.values()) waist = Math.min(waist, b[1] - b[0]);
    const hip = span(['pelvis', 'thighL', 'thighR'], 0.47 * H, 0.56 * H);
    const out = {
      height: headSpan.maxY,
      headHeight: headSpan.maxY - headSpan.minY,
      shoulderWidth: sh.maxX - sh.minX,
      waistWidth: waist,
      hipWidth: hip.maxX - hip.minX,
      crotchHeight: span(['pelvis']).minY,
      fingertipHeight: span(['hands']).minY,
      kneeHeight: jointY(J.shinL),
      hipJointHeight: jointY(J.thighL),
    };
    // put the pose back
    [...j, ...bones].forEach((o, i) => o.quaternion.copy(saved[i]));
    j[0].position.copy(hips);
    if (head.morphTargetInfluences) head.morphTargetInfluences[0] = jaw;
    for (const h of this._body.hands.hands) h.shown[0] = h.shown[1] = -1;
    this.group.updateMatrixWorld(true);
    return out;
  }

  dispose() {
    this._finishOneShot();
    this._lease.release();
    this._faceMaterial.dispose();
    this._skirt?.dispose();
    this._handSkeleton.dispose();
    this._hairSkeleton?.dispose();
    if (this._merged) {
      for (const m of this._merged.meshes) m.geometry.dispose();
      this._merged.skeleton.dispose();
      this._merged = null;
    }
    if (this._wetMats) for (const m of this._wetMats) m.dispose();
    this._wetMats = null;
    this._hairMat?.dispose();
    this._hairMat = null;
    this._shadow?.removeFromParent();
    this._mounts.forEach((m) => m.removeFromParent());
    this._mounts.clear();
    for (const T of [...this._handT, ...this._footT]) T.src = T.pole = T.palm = null;
    this.group.removeFromParent();
  }

  // ------------------------------------------------------------------------------------------- internals

  _check(name) {
    if (CLIPS[name]) return true;
    console.warn(`[humanoid] unknown clip "${name}"`);
    return false;
  }

  _start(name, time, speed, fadeDur) {
    const fading = this._fade.dur > 0 && this._fade.t < this._fade.dur;
    if (fadeDur > 0) {
      if (fading) {
        // a fade is under way: freeze what is on screen and fade from that
        this._from.copy(this._out);
        this._prev = null;
      } else {
        this._prev = { ...this._clip };
      }
    } else {
      this._prev = null;
    }
    this._fade.t = 0;
    this._fade.dur = fadeDur;
    this._clip = { name, time, speed };
    this.current = name;
  }

  _finishOneShot() {
    const o = this._oneShot;
    if (!o) return;
    this._oneShot = null;
    o.resolve();
  }

  _setTarget(T, world, opts) {
    if (world) {
      T.src = world;
      T.last.copy(world);
      T.blend = opts.blend ?? 0.15;
      T.pole = opts.pole || null;
      T.palm = opts.palm || null;
      T.grip = opts.grip ?? null;
      if (T.blend <= 0) T.k = T.w = 1;
    } else {
      if (T.src) T.last.copy(T.src);
      T.src = null;
      if (opts.blend !== undefined) T.blend = opts.blend;
      if (T.blend <= 0) T.k = T.w = 0;
    }
  }

  /** Move a fade (k linear, w = smooth(k)) toward on / off over its blend time. */
  _ease(o, on, dt) {
    if (dt > 0) o.k = clamp(o.k + (on ? dt : -dt) / Math.max(o.blend, 1e-4));
    else if (o.blend <= 0) o.k = on ? 1 : 0;
    o.w = smooth(o.k);
    return o.w;
  }

  /** Arm poses over the clip, then the bodies' follow of the targets, then foot and hand targets (rig space). */
  _layers(P, dt) {
    for (let i = 1; i >= 0; i--) {
      // the slot fading out first, the current pose over it
      const S = this._armSlots[i];
      if (!S.name) continue;
      const w = this._ease(S, S.on, dt);
      if (w <= 0) {
        if (!S.on) S.name = null;
        continue;
      }
      const def = ARM_POSES[S.name];
      const A = this._armTmp.copy(P);
      def.pose(A, this._ctx);
      for (let k = 0; k < 2; k++) {
        if (def.sides !== 0 && def.sides !== (k === 0 ? 1 : -1)) continue;
        const js = ARM_JOINTS[k];
        for (let n = 0; n < 4; n++) P.q[js[n]].slerp(A.q[js[n]], w);
        P.grips[k] += (A.grips[k] - P.grips[k]) * w;
        P.grips[2 + k] += (A.grips[2 + k] - P.grips[2 + k]) * w;
        P.hands[k].on = false;
      }
    }

    let any = false;
    for (let i = 0; i < 4; i++) {
      const T = i < 2 ? this._handT[i] : this._footT[i - 2];
      this._ease(T, !!T.src, dt);
      if (T.src) T.last.copy(T.src);
      if (T.w > 0) any = true;
    }
    if (!any) return;
    this._figure.updateWorldMatrix(true, false);
    this._inv.copy(this._figure.matrixWorld).invert();

    // clips made to be steered (ladder): the hips follow the feet, the body follows the hands
    const def = CLIPS[this._clip.name];
    if (def.follow) {
      for (let h = 0; h < 2; h++) {
        const list = h === 0 ? this._footT : this._handT;
        const f = h === 0 ? def.follow.feet : def.follow.hands;
        if (!f) continue;
        _d.set(0, 0, 0);
        for (let i = 0; i < 2; i++) {
          const T = list[i];
          if (T.w <= 0) continue;
          _t.copy(T.last).applyMatrix4(this._inv);
          if (h === 0) P.world(i === 0 ? J.footL : J.footR, _jp);
          else P.point(i === 0 ? J.handL : J.handR, 0, -PALM, 0, _jp);
          _d.addScaledVector(_t.sub(_jp), T.w * 0.5);
        }
        P.pos.x += _d.x * f[0];
        P.pos.y += _d.y * f[1];
        P.pos.z += _d.z * f[2];
      }
    }
    for (let i = 0; i < 2; i++) if (this._footT[i].w > 0) this._solveFoot(P, i);
    for (let i = 0; i < 2; i++) if (this._handT[i].w > 0) this._solveHand(P, i);
  }

  /** Hand any hand targets to the clips (c.handT figure-local rig space, c.handOn the target's weight 0..1). */
  _readTargets() {
    const c = this._ctx;
    let inv = false;
    for (let i = 0; i < 2; i++) {
      const T = this._handT[i];
      c.handOn[i] = T.w;
      if (T.w <= 0) continue;
      if (!inv) {
        this._figure.updateWorldMatrix(true, false);
        this._inv.copy(this._figure.matrixWorld).invert();
        inv = true;
      }
      c.handT[i].copy(T.src || T.last).applyMatrix4(this._inv);
    }
  }

  /** Turn joint j (at most maxAng radians) so that a rig-space point it carries swings toward tgt. */
  _turnToward(P, j, point, tgt, maxAng) {
    P.world(j, _jp, _jq);
    _a.copy(point).sub(_jp);
    _b.copy(tgt).sub(_jp);
    if (_a.lengthSq() < 1e-8 || _b.lengthSq() < 1e-8) return;
    _q3.copy(_jq).invert();
    _a.applyQuaternion(_q3).normalize();
    _b.applyQuaternion(_q3).normalize();
    _q2.setFromUnitVectors(_a, _b);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(_q2.w)));
    if (ang > maxAng) _q2.slerpQuaternions(_q3.identity(), _q2, maxAng / ang);
    P.q[j].multiply(_q2);
  }

  _solveHand(P, i) {
    const T = this._handT[i];
    const w = T.w;
    const s = i === 0 ? 1 : -1;
    const js = ARM_JOINTS[i];
    const a = js[1];
    for (let k = 0; k < 4; k++) T.save[k].copy(P.q[js[k]]);
    T.save[4].copy(P.q[J.chest]);
    const tgt = _t.copy(T.last).applyMatrix4(this._inv);
    const rig = this._rig;
    const reach = rig.len[a] + rig.len[a + 1] + PALM;
    P.world(a, _sh);
    // a long reach: the chest and the shoulder girdle turn toward it
    const over = clamp((_sh.distanceTo(tgt) - 0.86 * reach) / (0.4 * reach));
    if (over > 0) {
      this._turnToward(P, J.chest, _sh, tgt, 16 * D * over);
      P.world(a, _sh);
      this._turnToward(P, js[0], _sh, tgt, 26 * D * over);
      P.world(a, _sh);
    }
    if (T.pole) _pl.copy(T.pole).applyMatrix4(this._inv).sub(_sh);
    else {
      const hp = CLIPS[this._clip.name].handPole;
      P.world(J.chest, null, _jq);
      _pl.set(s * (hp ? hp[0] : 0.5), hp ? hp[1] : -0.65, hp ? hp[2] : -0.45).applyQuaternion(_jq);
    }
    if (T.palm) {
      // fingers: across the palm, as near the line of the arm as the palm allows
      _n.copy(T.palm).transformDirection(this._inv);
      _f.copy(tgt).sub(_sh);
      _f.addScaledVector(_n, -_f.dot(_n));
      if (_f.lengthSq() < 1e-8) _f.set(0, -1, 0);
      _f.normalize();
      _w.copy(tgt).addScaledVector(_f, -PALM);
      P._ik(a, _w.x, _w.y, _w.z, _pl.x, _pl.y, _pl.z, -1);
      P.palm(s, _f.x, _f.y, _f.z, _n.x, _n.y, _n.z);
    } else {
      // the wrist as the clip bends it; the palm centre (not the wrist) goes to the target
      for (let it = 0; it < 3; it++) {
        P.world(a + 1, null, _jq);
        _jq.multiply(T.save[3]);
        _w.set(0, -PALM, 0).applyQuaternion(_jq);
        _w.subVectors(tgt, _w);
        P._ik(a, _w.x, _w.y, _w.z, _pl.x, _pl.y, _pl.z, -1);
      }
      P.q[a + 2].copy(T.save[3]);
    }
    if (w < 1) {
      for (let k = 0; k < 4; k++) {
        _q2.copy(P.q[js[k]]);
        P.q[js[k]].copy(T.save[k]).slerp(_q2, w);
      }
      _q2.copy(P.q[J.chest]);
      P.q[J.chest].copy(T.save[4]).slerp(_q2, w);
    }
    if (T.grip !== null) {
      P.grips[i] += (T.grip - P.grips[i]) * w;
      P.grips[2 + i] += (T.grip - P.grips[2 + i]) * w;
    }
    P.hands[i].on = w > 0.5; // (no shiver on a held arm)
  }

  _solveFoot(P, i) {
    const T = this._footT[i];
    const w = T.w;
    const s = i === 0 ? 1 : -1;
    const t = i === 0 ? J.thighL : J.thighR;
    for (let k = 0; k < 3; k++) T.save[k].copy(P.q[t + k]);
    P.world(t + 2, null, T.save[3]); // the foot keeps the orientation the clip gave it
    const tgt = _t.copy(T.last).applyMatrix4(this._inv);
    P.world(t, _sh);
    if (T.pole) _pl.copy(T.pole).applyMatrix4(this._inv).sub(_sh);
    else {
      // the knee goes the way the clip bent it (or forward)
      P.world(t + 1, _jp);
      P.world(t + 2, _w);
      _n.subVectors(_w, _sh).normalize();
      _pl.subVectors(_jp, _sh);
      _pl.addScaledVector(_n, -_pl.dot(_n));
      if (_pl.lengthSq() < 1e-4) {
        P.world(J.hips, null, _jq);
        _pl.set(s * 0.15, 0, 1).applyQuaternion(_jq);
      }
    }
    P._ik(t, tgt.x, tgt.y, tgt.z, _pl.x, _pl.y, _pl.z, 1);
    P.world(t + 1, null, _jq);
    P.q[t + 2].copy(_jq.invert()).multiply(T.save[3]);
    if (w < 1) {
      for (let k = 0; k < 3; k++) {
        _q2.copy(P.q[t + k]);
        P.q[t + k].copy(T.save[k]).slerp(_q2, w);
      }
    }
  }

  /** Figure-local (rig space) transform of joint j as applied to the joints. */
  _jointRig(j, outPos, outQuat) {
    const c = CHAINS[j];
    const js = this._joints;
    outPos.copy(js[0].position);
    outQuat.copy(js[0].quaternion);
    for (let i = 1; i < c.length; i++) {
      const o = js[c[i]];
      outPos.add(_v.copy(o.position).applyQuaternion(outQuat));
      outQuat.multiply(o.quaternion);
    }
  }

  _updateMount(name, m) {
    const M = MOUNTS[name];
    const off = this._rig.offsets;
    this._jointRig(M[0], _jp, _jq);
    if (name === 'shoulders') _w.set(0, off[J.neck].y + M[2], off[J.neck].z + M[3]);
    else if (name === 'back') _w.set(0, M[2], M[3] / this._scale);
    else _w.set(M[1], M[2], M[3]);
    m.position.copy(_w.applyQuaternion(_jq).add(_jp).multiplyScalar(this._scale));
    if (M[4] === 'hand') _jq.multiply(Q_GRIP[M[0] === J.handL ? 0 : 1]);
    else if (M[4] === 'belt') _jq.multiply(Q_BELT);
    else if (M[4] === 'beltBack') _jq.multiply(Q_BELT_BACK);
    m.quaternion.copy(_jq);
    m.updateWorldMatrix(true, false);
  }

  /** handError: palm (as applied) to target, in metres. */
  _measureErrors() {
    for (let i = 0; i < 2; i++) {
      const T = this._handT[i];
      if (!T.src) {
        T.err = 0;
        continue;
      }
      this._jointRig(i === 0 ? J.handL : J.handR, _jp, _jq);
      _w.set(0, -PALM, 0).applyQuaternion(_jq).add(_jp);
      this._figure.updateWorldMatrix(true, false);
      _w.applyMatrix4(this._figure.matrixWorld);
      T.err = _w.distanceTo(T.src);
    }
  }

  /** Give this figure its own wet-capable copies of the clothing materials (the shared ones stay dry). */
  _makeWettable() {
    const map = new Map();
    this._wetMats = [];
    for (const w of this._body.wet) {
      const m = makeWetMaterial(w.material, w.a, w.b, w.cloth);
      map.set(w.material, m);
      this._wetMats.push(m);
    }
    this._figure.traverse((o) => {
      if (o.isMesh && map.has(o.material)) o.material = map.get(o.material);
    });
  }

  _mul(k, x, y, z) {
    this._joints[k].quaternion.multiply(_q.setFromEuler(_e.set(x * D, y * D, z * D, 'YXZ')));
  }

  /**
   * Over the clip, before arm poses and hand / foot targets are solved: the shiver, the lean into a turn, the
   * expression's head set and talking. Limbs the clip pins (Pose IK goals) are solved again afterwards, and the level's
   * targets are solved after this, so a hand that holds something stays on it; the trunk, shoulders, head and jaw shake.
   */
  _overlay(P, dt) {
    this._lifeT += dt;
    // A hand the clip pins ON THE BODY (clutching the head, a palm on the chest) must ride with the body when the
    // overlay moves it; a hand pinned on something in the world stays where it is. A goal within reach of the head or
    // the chest joint is taken to be on the body: its place in that joint's frame is kept and carried after the overlay.
    // (how much a goal rides with the joint fades with distance, so that no goal ever jumps between the two)
    for (let i = 0; i < 2; i++) {
      const g = P.hands[i];
      this._bodyHold[i] = -1;
      this._bodyW[i] = 0;
      if (!g.on) continue;
      _t.set(g.v[0], g.v[1], g.v[2]);
      let best = 1;
      for (let b = 0; b < BODY_HOLD.length; b++) {
        const jn = BODY_HOLD[b][0];
        P.world(jn, _jp, _jq);
        const r = _jp.distanceTo(_t) / BODY_HOLD[b][1];
        if (r < best) {
          best = r;
          this._bodyHold[i] = jn;
          this._bodyLocal[i].copy(_t).sub(_jp).applyQuaternion(_jq.invert());
        }
      }
      this._bodyW[i] = smoothstep(1, 0.72, best);
    }
    // shiver: hunched, with waves of shudders through the shoulders, arms, head and jaw (see setShiver)
    const sv = this._shiver;
    let chatter = 0;
    if (sv > 0.001) {
      const t = this._lifeT;
      // A person shaking with cold and shock: waves of shudders (the envelope swells and ebbs over a second or two)
      // carried by the shoulders and the arms, the head only riding on them. 6.5 .. 9.5 Hz, so that at 60 fps every
      // shake is drawn over several frames (a faster tremor reads as the mesh vibrating), never a slow wobble.
      const env = sv * (0.45 + 0.55 * smoothstep(-0.6, 0.9, Math.sin(t * 1.9) + 0.6 * Math.sin(t * 0.73 + 1.3)));
      const tr = (f, ph) => (Math.sin(t * TAU * f + ph) + 0.3 * Math.sin(t * TAU * f * 1.41 + ph * 2)) * env;
      this._pmul(P, J.spine, 2.5 * sv + 0.5 * tr(7.3, 0), 0, 0.5 * tr(6.9, 0));
      this._pmul(P, J.chest, 2.5 * sv + 0.7 * tr(8.1, 1), 0.4 * tr(7.7, 6), 0.6 * tr(6.7, 2));
      this._pmul(P, J.neck, 4 * sv, 0.5 * tr(8.6, 3), 0);
      this._pmul(P, J.head, 2 * sv + 0.6 * tr(9.1, 4), 0.6 * tr(8.3, 5), 0);
      for (const s of [1, -1]) {
        const c = s > 0 ? J.clavL : J.clavR;
        P.q[c].multiply(_q.setFromEuler(_e.set(0, -s * 6 * sv * D, s * (7 * sv + 2.4 * tr(7.9, s)) * D, 'XYZ')));
        // (every arm the level does not hold; an arm the clip pins is put back on its goal below, smoothly)
        if (this._handT[s > 0 ? 0 : 1].w <= 0) {
          const a = s > 0 ? J.armL : J.armR;
          this._pmul(P, a, 2.0 * tr(7.4, 2 + s), 0.8 * tr(8.8, s), -s * 2.5 * sv + 1.0 * tr(8.2, 3 * s));
          this._pmul(P, a + 1, -4 * sv + 2.4 * tr(9.3, 4 + s), 0, 0);
          this._pmul(P, a + 2, 2.2 * tr(9.5, 5 + s), 0, 1.6 * tr(8.4, 1 + s));
        }
      }
      chatter = 0.16 * Math.max(0, Math.sin(t * TAU * 7.6)) * env;
    }

    // a turn while walking / running / wading: the trunk leans into it (as the feet push off sideways), the head stays
    // level. From the owner's turning of the group (rad/s), so a still figure or a clip that is not a gait never leans.
    const gy = this.group.rotation.y;
    if (dt > 0) {
      let dy = this._turnYaw === null ? 0 : gy - this._turnYaw;
      if (dy > Math.PI) dy -= TAU;
      if (dy < -Math.PI) dy += TAU;
      this._turnRate = damp(this._turnRate, clamp(dy / dt, -6, 6), 6, dt);
    }
    this._turnYaw = gy;
    const gs = this._gaitSpeed.get(this._clip.name);
    if (gs && Math.abs(this._turnRate) > 0.02) {
      const v = gs * Math.abs(this._clip.speed);
      const lean = clamp(Math.atan((v * this._turnRate) / 9.81) * 0.6, -0.17, 0.17) / D; // degrees, + = to its left
      this._pmul(P, J.spine, 0, 0, -lean * 0.5);
      this._pmul(P, J.chest, 0, 0, -lean * 0.5);
      this._pmul(P, J.head, 0, 0, lean * 0.7);
    }

    // expression: crossed through neutral when it changes (5 / s: in or out in 0.2 s), then the head set
    const ex = this._exprCur === this._exprTo ? this._exprAmt : 0;
    // (out twice as fast when another expression waits: a change takes ~0.3 s in all)
    const outRate = this._exprCur !== this._exprTo && this._exprTo ? 10 : 5;
    if (dt > 0) this._exprW += clamp(ex - this._exprW, -outRate * dt, 5 * dt);
    else this._exprW = ex;
    if (this._exprW <= 0.001 && this._exprCur !== this._exprTo) {
      this._exprCur = this._exprTo;
      this._exprW = 0;
    }
    const X = this._exprCur ? EXPR_SET[this._exprCur] : null;
    const xw = X ? this._exprW : 0;
    // talking: syllables in an irregular rhythm, grouped into phrases with pauses
    let talk = 0;
    if (this.talking || this._talkJaw > 0.001) {
      this._talkT += dt;
      const t = this._talkT;
      const syl = 0.5 + 0.5 * Math.sin(t * TAU * 4.1 + 1.9 * Math.sin(t * 1.7) + 0.8 * Math.sin(t * 5.3));
      const phrase = smoothstep(-0.25, 0.25, Math.sin(t * 0.83) + 0.7 * Math.sin(t * 2.21 + 1.3) + 0.2);
      const want = this.talking ? 0.45 * syl ** 1.4 * phrase : 0;
      this._talkJaw = dt > 0 ? damp(this._talkJaw, want, 30, dt) : want;
      talk = this._talkJaw;
    }
    this._chatter = chatter;
    this._talk = talk;
    this._xw = xw;
    if (xw > 0.001 || talk > 0.001) {
      const p = X ? X.pitch * xw : 0;
      P.q[J.neck].multiply(_q.setFromEuler(_e.set((p * 0.4 + 1.5 * talk) * D, (X ? X.yaw * xw * 0.4 : 0) * D, (X ? X.roll * xw * 0.4 : 0) * D, 'YXZ')));
      P.q[J.head].multiply(_q.setFromEuler(_e.set((p * 0.6 + 2.5 * talk) * D, (X ? X.yaw * xw * 0.6 : 0) * D, (X ? X.roll * xw * 0.6 : 0) * D, 'YXZ')));
      if (X) for (const s of [1, -1]) P.q[s > 0 ? J.clavL : J.clavR].multiply(_q.setFromEuler(_e.set(0, 0, s * X.clav * xw * D, 'XYZ')));
    }
    // The clip's own pinned hands back on their goals (a goal on the body carried with it). The re-pin eases in and out
    // over 0.15 s as a key of the clip starts or stops pinning a hand, so nothing ever jumps when the shaking is on.
    // (The legs are not touched by the overlay: the feet need nothing. With nothing laid over the clip this frame the
    // clip's own solution stands as it is.)
    const moved = sv > 0.001 || xw > 0.001 || talk > 0.001 || (gs && Math.abs(this._turnRate) > 0.02);
    for (let i = 0; i < 2; i++) {
      const g = P.hands[i];
      const on = g.on;
      if (on) {
        const pg = this._pinGoal[i];
        pg[0] = g.v[0];
        pg[1] = g.v[1];
        pg[2] = g.v[2];
        pg[3] = g.v[5];
        pg[4] = g.v[6];
        pg[5] = g.v[7];
        const jn = this._bodyHold[i];
        if (jn >= 0 && this._bodyW[i] > 0) {
          P.world(jn, _jp, _jq);
          _t.copy(this._bodyLocal[i]).applyQuaternion(_jq).add(_jp);
          const w = this._bodyW[i];
          pg[0] += (_t.x - pg[0]) * w;
          pg[1] += (_t.y - pg[1]) * w;
          pg[2] += (_t.z - pg[2]) * w;
        }
      }
      if (!moved) {
        this._pinW[i] = on ? 1 : 0;
        continue;
      }
      if (dt > 0) this._pinW[i] = clamp(this._pinW[i] + (on ? dt : -dt) / 0.15);
      else this._pinW[i] = on ? 1 : 0;
      const w = smooth(this._pinW[i]);
      if (w <= 0) continue;
      const s = i === 0 ? 1 : -1;
      const js = ARM_JOINTS[i];
      for (let k = 1; k < 4; k++) this._pinSave[k].copy(P.q[js[k]]);
      const pg = this._pinGoal[i];
      this._pinPole[0] = pg[3];
      this._pinPole[1] = pg[4];
      this._pinPole[2] = pg[5];
      P.hand(s, pg[0], pg[1], pg[2], this._pinPole);
      P.q[js[3]].copy(this._pinSave[3]); // the wrist as the clip (and the shiver) bent it
      if (w < 1) for (let k = 1; k < 3; k++) P.q[js[k]].copy(this._pinSave[k].slerp(P.q[js[k]], w));
      g.on = on; // (P.hand() marks the goal on)
    }
  }

  /** P.q[k] *= rotation (degrees, YXZ), as _mul does on the joints. */
  _pmul(P, k, x, y, z) {
    P.q[k].multiply(_q.setFromEuler(_e.set(x * D, y * D, z * D, 'YXZ')));
  }

  _apply(pose, dt) {
    const j = this._joints;
    j[0].position.copy(pose.pos);
    for (let k = 0; k < j.length; k++) j[k].quaternion.copy(pose.q[k]);
    const chatter = this._chatter;
    const talk = this._talk;
    const xw = this._xw;
    const X = this._exprCur ? EXPR_SET[this._exprCur] : null;

    // look target: a clamped, damped extra turn of neck and head
    let yaw = 0;
    let pitch = 0;
    if (this._lookTarget && pose.eyes < 0.5) {
      const head = j[J.head];
      head.updateWorldMatrix(true, false);
      head.worldToLocal(_v.copy(this._lookTarget));
      _v.y -= 0.03;
      if (_v.lengthSq() > 1e-6) {
        yaw = clamp(Math.atan2(_v.x, _v.z), -1.0, 1.0) * 0.7;
        pitch = clamp(Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.45, 0.45) * 0.7;
      }
    }
    if (dt > 0) {
      this._lookYaw = damp(this._lookYaw, yaw, 5, dt);
      this._lookPitch = damp(this._lookPitch, pitch, 5, dt);
    }
    if (Math.abs(this._lookYaw) > 1e-4 || Math.abs(this._lookPitch) > 1e-4) {
      j[J.neck].quaternion.multiply(_q.setFromEuler(_e.set(-this._lookPitch * 0.4, this._lookYaw * 0.4, 0, 'YXZ')));
      j[J.head].quaternion.multiply(_q.setFromEuler(_e.set(-this._lookPitch * 0.6, this._lookYaw * 0.6, 0, 'YXZ')));
    }

    this._skirt?.update(pose);

    // hands
    const hands = this._body.hands.hands;
    for (let i = 0; i < 2; i++) {
      const o = this._gripOverride[i];
      if (o === null) applyGrip(hands[i], pose.grips[i], pose.grips[2 + i]);
      else applyGrip(hands[i], o, o);
      this.grip[i] = o === null ? pose.grips[i] : o;
    }

    // face: eyes (requested, clip-driven, or a blink) and mouth (requested or clip-driven, the wider wins)
    this._blinkIn -= dt;
    if (this._blinkIn <= 0) {
      this._blinkLeft = 0.13;
      this._blinkIn = this._rng.range(2.5, 6);
    }
    if (this._blinkLeft > 0) this._blinkLeft -= dt;
    // the expression's painted face shows once it is more than a third in; talking opens the lips on the syllables
    const exprName = xw > 0.34 ? this._exprCur : null;
    let mouth = Math.max(this._mouth, pose.mouth >= 1.5 ? 2 : pose.mouth >= 0.5 ? 1 : 0);
    if (talk > 0.16 && mouth === 0) mouth = 1;
    const closed = this._eyesClosed || pose.eyes > 0.5 || (this._blinkLeft > 0 && mouth === 0);
    const face = (closed ? 3 : 0) + mouth + (exprName ? 10 * (1 + FACE_INDEX[exprName]) : 0);
    if (face !== this._faceShown) {
      this._faceShown = face;
      this._faceMaterial.map = this._body.faceMap(closed, mouth, exprName);
    }
    const jaw = Math.max(mouth === 2 ? 1 : mouth === 1 ? 0.3 : 0, X ? X.jaw * xw : 0, talk, chatter);
    this._jaw = dt > 0 ? damp(this._jaw, jaw, 24, dt) : jaw;
    const infl = this._body.head.morphTargetInfluences;
    if (infl) infl[0] = this._jaw;

    this._updateShadow(pose);
  }

  /** Place, shrink and fade the contact shadow from where the feet are in the pose. */
  _updateShadow(pose) {
    const m = this._shadow;
    if (!m) return;
    const s = this._scale;
    pose.world(J.footL, _a);
    pose.world(J.footR, _b);
    // feet lifted by the clip (a tuck, lying on a bed) fade it quickly; height given by the owner (a jump) fades it
    // slowly, so the shadow is still there, small and faint, at the top of a hop
    const lifted = Math.max(0, Math.min(_a.y, _b.y) - this._rig.ankleY) * s;
    const h = lifted + this._shadowLift;
    const k = this._shadowStrength * (1 - smoothstep(0.1, 0.55, lifted)) * (1 - smoothstep(0, 1.6, this._shadowLift));
    if (k < 0.004) {
      if (m.parent) m.removeFromParent();
      return;
    }
    if (!m.parent) this.group.add(m);
    const shrink = 1 - 0.45 * Math.min(1, h / 0.9) ** 0.8;
    const w = (SHADOW.width + 0.7 * Math.max(0, Math.abs(_a.x - _b.x) - 0.21)) * s * shrink;
    const d = (SHADOW.depth + 0.7 * Math.abs(_a.z - _b.z)) * s * shrink;
    m.position.set(((_a.x + _b.x) * 0.3 + pose.pos.x * 0.4) * s, SHADOW.lift - this._shadowLift, ((_a.z + _b.z) * 0.3 + pose.pos.z * 0.4 + 0.02) * s);
    m.scale.set(w, w * k, d);
  }
}
