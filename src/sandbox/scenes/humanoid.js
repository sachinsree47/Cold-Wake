// Humanoid sandbox: one figure playing one clip, several phases of a clip side by side, or a line-up of presets.
//
//   /sandbox.html?scene=humanoid                                     BOTH hero variants side by side, idle
//   /sandbox.html?scene=humanoid&mode=single                         the man alone; &female=1 the woman alone
//   /sandbox.html?scene=humanoid&preset=passenger&seed=4&clip=stroll
//   /sandbox.html?scene=humanoid&clip=wakeUp&t=2.8&freeze=1          (t = clip time; one-shots start at t = 0)
//   /sandbox.html?scene=humanoid&mode=lineup                         both heroes, passengers (seeds 1..6), crewman
//   /sandbox.html?scene=humanoid&clip=walk&phases=4&cam=5,1,0&look=0,0.9,0&freeze=1     4 phases of the cycle
//   /sandbox.html?scene=humanoid&clip=wakeUp&times=0,0.5,1.2,2&along=x&freeze=1          explicit clip times
//   params: preset, seed, female=1, clip, mode=heroes (default for the hero) | single | lineup, seeds=1,2,3 (line-up),
//   phases=N | times=a,b,c, along=x|z (spacing axis, default z), gap=metres, yaw=deg (turn the figures), speed=1,
//   at=seconds (start the clip at this clip time; with freeze=1 a still of exactly that moment)
//   avatar state, applied to every figure: mouth=closed|open|shout, eyes=closed, grip=0..1 (both hands),
//   wet=0..1 (hair), wetlevel=metres (wet line on the clothes), belt=1 (lifebelt), shiver=0..1,
//   expr=pain|strain|fear|effort|relief (expramt=0..1; setExpression), talk=1 (setTalking),
//   wade=0..1 (how deep the water the `walk` clip is walking in: see Humanoid.setWade),
//   gaze=x,y,z (look target, world), shadow=0..1 (contact shadow strength), lift=metres (raise the figure: a jump),
//   sun=0 (no shadow-casting key light: shows the contact shadow alone)
// Props from config, per figure: the mattress box (SLEEP) for sleep / wakeUp, the door slab and handle (DOOR_POSE)
// for the door clips (kick included), the wardrobe front and its knob (WARDROBE_POSE) for gripHandle / pullHandle /
// donLifebelt, a rail 1.1 m high 0.35 m ahead for leanRail. Floor grid squares are 0.25 m.
//
// Contact and rescue (WP23), every figure / the first figure:
//   act=0..1  aim=yaw,pitch  armpose=carryShoulders|piggyback|carryCage|axeCarry
//   hand=R:x,y,z;L:x,y,z   foot=L:x,y,z;R:x,y,z   (world targets, set instantly: setHandTarget / setFootTarget)
//   sweep=a,b,period       the aim pitch swings a..b over `period` seconds (use with t= for a still of one moment)
//   props=ladder,edge,hole,rail,ring,pane,bolt,frame,axe,cage   (added by themselves for the clips that need them)
//   view=front|side|q|back|right|top  [vdist=3.2] [vfocus=x,y,z] [vfov=40]   a fixed camera (cam= still wins)
// A second figure:  b=boy (preset; bfemale=1, bseed)  bclip=  bact=  baim=  barmpose=  bhand=  bpos=x,y,z  byaw=deg
//   bmount=shoulders|back|handR|handL   the second figure's group follows that mount of the first every frame
//   (handR / handL: the position only, upright, turned as the first figure)
// Pairs, ready made:  pair=shoulders | piggy | hand | lift | hug | grip | brace | dangle | kneel | reach | cage
//   (hand: link=x,y,z is where the hands meet, default beside the hero's right hip; bpos moves the boy)
// One-shots of both figures run in step: use t= (seconds, 1/60 steps) rather than at= for pairs.
//
// WP26 (the flooded deck, the hatch, the gale):
//   The floating clips (swimUnder swimHover gaspPocket haulUnder surfaceGasp holdBelt tugBelt) have their origin at
//   the middle of the trunk: the station is raised to y = 1.3 (float=metres to change it) and the scene turns to
//   murky green water (water=0 turns it off). gaspPocket gets the ceiling (GASP) and the surface, surfaceGasp the
//   surface (SURFACE.y), haulUnder the frame at its left (HAUL.frameX) and the edge in front.
//   props added by themselves: desk + plate (pinned, liftEdge, shoveOver), ledge (cradleHand), post (tieOff), hatch
//   + roof + ladder (climbOut: the figure moves along climbOutOrigin), wind arrow (windLean windCrouch wireReach
//   wireHaul; aim yaw turns it), the catch point (wireReach: a ball where the hand target is when hand= is given).
//   pair=belt     the adult playing swimUnder (aim pitch from aim=) and the boy playing holdBelt on mount('beltBack')
//                 (his group: the mount's position and the adult's yaw; his aim pitch = the adult's). bact= his act.
//   pair=tug      the same with tugBelt
//   pair=hatch    the operator pinned at the desk, the boy hauling on his right forearm (pullArm, hands on the forearm
//                 every frame), the adult lifting the plate's far edge across the desk (liftEdge; cact= his act)
// The stations for reachDown / haulUp / kneelReach / kneelHaul stand on a block 1.2 m high (the edge / hole at the
// origin of the figure, the floor below it); hang's origin (the ring) is RING.y above the floor.
//
// WP31 (the wardrobe boat; see SKIFF and the tables in clips.js): the boat clips stand in the boat (1.9 x 0.86, 0.47
// deep inside, 2.5 cm walls) floating on 0.8 m of water: the passage floor is the grid (y = 0), the boat's inside
// floor at y = 0.63, the water at 0.8, each figure at the place in the boat its clip states (paddleKneel / duckBoat /
// strikeUp*: 0.50 ahead of the stern end; sitBoat: 0.52 behind the bow end; lieWalk 0.75 ahead of the stern; lieBoat
// see LIEB31 below; liftThrough mid-boat). Props by themselves: the board (PADDLE.inTop on the top hand, STRIKE.inR on
// the right hand, DUCKB.board on the wall), the ceiling (lieWalk / lieBoat: ceil=metres above the boat's floor,
// default LIEWALK.ceiling; strikeUp*: the glazed light at STRIKE.point height), the opening (liftThrough /
// liftedThrough: LIFTUP), the floor above with its opening (wriggleOut, haulCollar: the station raised 1.2 m), the
// boat being pushed (wadePush: its stern edge under the hands), the boat to climb into (boardBoat: the figure moves
// along boardBoatOrigin). yawsweep=a,b,period swings the aim yaw (paddleKneel's change of side). bfoot= foot targets
// of the second figure (world, as foot=).
// bailBoat kneels where paddleKneel does, with a stand-in top hat on mount('handR') at BAIL.hat (brim BAIL.brim).
//   pair=boat     paddleKneel and the boy in sitBoat 0.88 m ahead (both on the centre line)
//   pair=lie      lieWalk and the boy in lieBoat (offsets: LIEB31), the boy's feet on the adult's lifebelt
//   pair=lifted   liftThrough and the boy in liftedThrough on liftThroughPath(act) (bact = act)

import * as THREE from 'three';
import { Humanoid } from '../../characters/Humanoid.js';
import { LADDER, AXE, GLASS, BOLT, RAIL, RING, HUG, RIDE, LIFT, KNEEL, FRAME, GASP, HAUL, SURFACE, PLATE, DESK, CRADLE, CLIMB, POST, climbOutOrigin } from '../../characters/clips.js';
import { LADDER_CLIMB, BAIL, SKIFF, PADDLE, PUSH, BOARDING, DUCKB, LIEWALK, STRIKE, LIFTUP, WRIGGLE, COLLAR, TORCH, boardBoatOrigin, wriggleOutOrigin, liftThroughPath } from '../../characters/clips.js';
import { makeCanvasTexture } from '../../core/textures.js';
import { SLEEP, DOOR_POSE, WARDROBE_POSE } from '../../config.js';

const DOOR_CLIPS = ['tryDoor', 'brace', 'ramDoor', 'burstThrough', 'kick'];
const WARDROBE_CLIPS = ['gripHandle', 'pullHandle', 'donLifebelt'];
const LOOPS = ['idle', 'walk', 'run', 'wade', 'wadeIdle', 'sleep', 'brace', 'stroll', 'leanRail', 'talk', 'lookout', 'gripHandle', 'braceWave', 'tread',
  'crouchWalk', 'crouch', 'hose', 'keyDesk', 'swim', 'cling', 'ladder', 'reachDown', 'kneelReach', 'axeReady', 'rideBrace', 'duck', 'holdChild', 'gripReach', 'hang',
  'rideShoulders', 'piggyback', 'reachUp', 'dangle', 'hugSide',
  'swimUnder', 'swimHover', 'gaspPocket', 'haulUnder', 'holdBelt', 'liftEdge', 'pinned', 'pullArm', 'cradleHand', 'windLean', 'windCrouch', 'wireReach', 'wireHaul', 'tieOff'];
const RAISED = ['reachDown', 'haulUp', 'kneelReach', 'kneelHaul'];
const FLOAT = ['swimUnder', 'swimHover', 'gaspPocket', 'haulUnder', 'surfaceGasp', 'holdBelt', 'tugBelt'];
const WIND = ['windLean', 'windCrouch', 'wireReach', 'wireHaul', 'climbOut'];
// WP31: the loops, the clips standing in the boat and where (boat z of the figure's origin; the boat's ends at +-0.95)
const WP31_LOOPS = ['wadePush', 'paddleKneel', 'duckBoat', 'lieWalk', 'strikeUpReady', 'liftThrough', 'sitBoat', 'lieBoat', 'liftedThrough', 'haulCollar', 'bailBoat', 'ladderUp', 'ladderDown'];
LOOPS.push(...WP31_LOOPS);
const LIEB31 = { adult: -0.95 + 0.75, boy: 0.39 };
const BOAT31 = { paddleKneel: -0.45, bailBoat: -0.45, duckBoat: -0.45, strikeUpReady: -0.45, strikeUp: -0.45, boardBoat: -0.45, sitBoat: 0.43, lieWalk: LIEB31.adult, lieBoat: LIEB31.boy, liftThrough: 0 };
const PAIRS = {
  shoulders: { clip: 'idle', armpose: 'carryShoulders', b: 'boy', bclip: 'rideShoulders', bmount: 'shoulders' },
  piggy: { clip: 'idle', armpose: 'piggyback', b: 'boy', bclip: 'piggyback', bmount: 'back' },
  hand: { clip: 'idle', b: 'boy', bclip: 'idle', bpos: [-0.55, 0, 0.02], link: [-0.31, 0.8, 0.06] },
  lift: { clip: 'liftChild', b: 'boy', bclip: 'mountShoulders', bpos: [0, 0, LIFT.z], byaw: 180, bmount: 'shoulders', mountAt: LIFT.mountAt },
  hug: { clip: 'holdChild', b: 'boy', bclip: 'hugSide', bpos: [HUG.x, 0, HUG.z], byaw: HUG.yaw, props: 'frame' },
  grip: { clip: 'gripReach', act: 1, b: 'boy', bclip: 'hugSide', bpos: [HUG.x, 0, HUG.z], byaw: HUG.yaw },
  brace: { clip: 'rideBrace', b: 'boy', bclip: 'crouch', bpos: [RIDE.x, 0, RIDE.z] },
  dangle: { clip: 'gripReach', b: 'boy', bclip: 'dangle', bmount: 'handR' },
  kneel: { clip: 'kneelReach', b: 'boy', bclip: 'dangle', bmount: 'handR' },
  reach: { clip: 'reachDown', b: 'boy', bclip: 'dangle', bmount: 'handR' },
  cage: { clip: 'idle', armpose: 'carryShoulders', b: 'boy', bclip: 'rideShoulders', bmount: 'shoulders', barmpose: 'carryCage', props: 'cage' },
  belt: { clip: 'swimUnder', b: 'boy', bclip: 'holdBelt', bmount: 'beltBack' },
  tug: { clip: 'swimUnder', b: 'boy', bclip: 'tugBelt', bmount: 'beltBack' },
  hatch: { clip: 'pinned', preset: 'crew', b: 'boy', bclip: 'pullArm', bpos: [-0.42, 0, 0.02], byaw: 30, c: 'hero', cclip: 'liftEdge', cpos: [-0.14, 0, 1.6], cyaw: 180 },
  // WP31
  boat: { clip: 'paddleKneel', act: 0.7, b: 'boy', bclip: 'sitBoat', bpos: [0, 0, 0.88] },
  lie: { clip: 'lieWalk', b: 'boy', bclip: 'lieBoat', bpos: [0, 0, LIEB31.boy - LIEB31.adult], bfeet: 1 },
  lifted: { clip: 'liftThrough', b: 'boy', bclip: 'liftedThrough', bpath: 1 },
};

function floorTexture() {
  return makeCanvasTexture(
    'sandbox:humanoid-floor',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#4a4640';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i / 4) * w, 0);
        ctx.lineTo((i / 4) * w, h);
        ctx.moveTo(0, (i / 4) * h);
        ctx.lineTo(w, (i / 4) * h);
        ctx.stroke();
      }
    },
    { repeat: [10, 10] },
  );
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a222c);
  scene.fog = new THREE.Fog(0x1a222c, 9, 26);

  // light: warm key with shadows, cool sky fill, a rim from behind
  scene.add(new THREE.HemisphereLight(0x9fb4cc, 0x3a3228, 1.25));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.1);
  key.position.set(2.5, 4.5, 3.5);
  key.castShadow = DEBUG.flag('sun', true);
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -3, near: 0.5, far: 16 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 0.9);
  rim.position.set(-3, 3, -4);
  scene.add(rim);

  const floorMat = new THREE.MeshLambertMaterial({ map: floorTexture() });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const mats = {
    prop: new THREE.MeshLambertMaterial({ color: 0x8a7a62 }),
    mattress: new THREE.MeshLambertMaterial({ color: 0xd8d2c4 }),
    pillow: new THREE.MeshLambertMaterial({ color: 0xeae6dc }),
    door: new THREE.MeshLambertMaterial({ color: 0x6e4226 }),
    mark: new THREE.MeshLambertMaterial({ color: 0xc9a24a, emissive: 0x2a1a00 }),
    glass: new THREE.MeshLambertMaterial({ color: 0x9ab8c8, transparent: true, opacity: 0.35, depthWrite: false }),
    water: new THREE.MeshLambertMaterial({ color: 0x5f8f96, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    steel: new THREE.MeshLambertMaterial({ color: 0x59605e }),
    rag: new THREE.MeshLambertMaterial({ color: 0xcdbf9c }),
  };
  const geos = [];
  const addBox = (parent, w, h, d, x, y, z, mat) => {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };


  // ready-made pairs fill in parameters the URL leaves out
  const pairDef = PAIRS[DEBUG.str('pair', '')] || null;
  const P = (name, def) => (DEBUG.params.has(name) ? DEBUG.str(name) : pairDef && pairDef[name] !== undefined ? pairDef[name] : def);
  const PV = (name) => {
    // (any number of components: aim is two)
    const s = DEBUG.params.has(name) ? DEBUG.str(name) : null;
    const v = s ? s.split(',').map(parseFloat) : null;
    return v && v.every(Number.isFinite) ? v : (pairDef && pairDef[name]) || null;
  };
  const PN = (name, def) => (DEBUG.params.has(name) ? DEBUG.num(name, def) : pairDef && pairDef[name] !== undefined ? pairDef[name] : def);

  const clip = P('clip', 'idle');
  const speed = DEBUG.num('speed', 1);
  const yaw = (DEBUG.num('yaw', 0) * Math.PI) / 180;
  const stations = [];
  const figures = [];
  const propSet = new Set((P('props', '') || '').split(',').filter(Boolean));
  if (clip === 'ladder' || clip === 'ladderUp' || clip === 'ladderDown') propSet.add('ladder');
  if (['reachDown', 'haulUp'].includes(clip)) propSet.add('edge');
  if (['kneelReach', 'kneelHaul'].includes(clip)) propSet.add('hole');
  if (clip === 'gripReach') propSet.add('rail');
  if (['hang', 'catchHigh', 'landTuck'].includes(clip)) propSet.add('ring');
  if (clip === 'elbowGlass') propSet.add('pane');
  if (clip === 'boltDraw') propSet.add('bolt');
  if (clip === 'holdChild') propSet.add('frame');
  if (['axeReady', 'axeStrike'].includes(clip) || P('armpose', '') === 'axeCarry') propSet.add('axe');
  if (P('armpose', '') === 'carryCage' || P('barmpose', '') === 'carryCage') propSet.add('cage');
  if (clip === 'gaspPocket') propSet.add('ceiling').add('surface');
  if (clip === 'surfaceGasp') propSet.add('surface');
  if (clip === 'haulUnder') propSet.add('hframe');
  if (['pinned', 'liftEdge', 'shoveOver'].includes(clip)) propSet.add('desk');
  if (clip === 'cradleHand') propSet.add('ledge');
  if (clip === 'tieOff') propSet.add('post');
  if (clip === 'climbOut') propSet.add('hatch');
  if (WIND.includes(clip)) propSet.add('wind');
  const raised = RAISED.includes(clip) ? 1.2 : 0;
  const floatY = FLOAT.includes(clip) ? DEBUG.num('float', 1.3) : 0;
  const roofY = clip === 'climbOut' ? 1.6 : 0;
  // WP31: the boat's inside floor 0.63 above the passage floor (0.8 m of water); the floor above (wriggleOut, haulCollar)
  const wp31Y = clip in BOAT31 ? 0.8 - SKIFF.water : ['wriggleOut', 'haulCollar'].includes(clip) ? 1.2 : clip === 'liftedThrough' ? 0.8 - SKIFF.water + liftThroughPath(PN('act', 0), new THREE.Vector3()).y : 0;
  const pairName = DEBUG.str('pair', '');
  if (floatY && DEBUG.flag('water', true)) {
    // murky water: everything fades to green-grey within a few metres
    scene.background = new THREE.Color(0x1c3438);
    scene.fog = new THREE.Fog(0x1c3438, 2.5, 9);
  }

  /** Stand-in props for the contact clips, in the figure's own frame (the station group). */
  function props(g, h) {
    if (propSet.has('ladder')) {
      for (const x of [-0.24, 0.24]) addBox(g, 0.04, 3.2, 0.05, x, 1.6, LADDER.z + 0.02, mats.prop);
      for (let y = 0; y <= 3.0; y += 0.3) {
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.5, 8), mats.mark);
        geos.push(r.geometry);
        r.rotation.z = Math.PI / 2;
        r.position.set(0, y + (y === 0 ? 0.02 : -0.016), LADDER.z);
        g.add(r);
      }
    }
    if (propSet.has('edge')) {
      // a block 1.2 m high behind the edge (z < 0); the floor below in front of it
      addBox(g, 2.4, raised, 2.4, 0, -raised / 2, -1.2, mats.prop);
      addBox(g, 2.4, 0.02, 0.02, 0, -0.01, 0, mats.mark);
    }
    if (propSet.has('hole')) {
      // a roof hatch: the slab with a 0.6 m square hole in front of the edge at the origin
      addBox(g, 2.4, 0.06, 1.6, 0, -0.03, -0.8, mats.prop);
      addBox(g, 0.9, 0.06, 0.6, -0.75, -0.03, 0.3, mats.prop);
      addBox(g, 0.9, 0.06, 0.6, 0.75, -0.03, 0.3, mats.prop);
      addBox(g, 2.4, 0.06, 0.4, 0, -0.03, 0.8, mats.prop);
      addBox(g, 0.6, 0.02, 0.02, 0, 0.0, 0, mats.mark);
    }
    if (propSet.has('rail')) {
      addBox(g, 0.05, 0.05, 2.4, RAIL.x, RAIL.y, 0, mats.mark);
      for (const z of [-1, 0, 1]) addBox(g, 0.03, RAIL.y, 0.03, RAIL.x + 0.04, RAIL.y / 2, z, mats.prop);
    }
    if (propSet.has('ring')) {
      const y = clip === 'hang' ? 0 : RING.y;
      addBox(g, 0.6, 0.035, 0.035, 0, y + 0.02, 0, mats.mark);
      for (const x of [-0.3, 0.3]) addBox(g, 0.02, 1.2, 0.02, x, y + 0.62, 0, mats.prop);
    }
    if (propSet.has('pane')) {
      const glass = addBox(g, 0.9, 0.9, 0.012, 0, GLASS.y, GLASS.z, mats.glass);
      glass.castShadow = false;
      addBox(g, 0.06, 0.06, 0.06, 0, GLASS.y, GLASS.z, mats.mark);
    }
    if (propSet.has('bolt')) {
      addBox(g, 1.2, 1.4, 0.05, 0, 1.0, BOLT.z + 0.05, mats.door);
      addBox(g, 0.4, 0.04, 0.03, (BOLT.x0 + BOLT.x1) / 2 + 0.05, BOLT.y, BOLT.z + 0.015, mats.prop);
      const knob = addBox(g, 0.03, 0.12, 0.03, BOLT.x0, BOLT.y, BOLT.z - 0.02, mats.mark);
      h._boltKnob = knob;
    }
    if (propSet.has('frame')) {
      addBox(g, 0.1, 2.1, 0.2, FRAME.x + 0.05, 1.05, FRAME.z, mats.door);
      addBox(g, 0.1, 2.1, 0.2, FRAME.x - 0.95, 1.05, FRAME.z, mats.door);
    }
    if (propSet.has('axe')) {
      // the axe on the right hand's mount: the haft along +Y, the head at AXE.head, the end at -AXE.haft
      const axe = new THREE.Group();
      addBox(axe, 0.03, AXE.haft + AXE.head + 0.06, 0.03, 0, (AXE.head - AXE.haft) / 2, 0, mats.prop);
      addBox(axe, 0.03, 0.09, 0.2, 0, AXE.head, 0.06, mats.mark);
      h.mount('handR').add(axe);
    }
    const act = PN('act', 0);
    if (propSet.has('ceiling')) addBox(g, 1.6, 0.05, 1.6, 0, GASP.ceiling + 0.025, 0, mats.steel);
    if (propSet.has('surface')) {
      const y = clip === 'gaspPocket' ? GASP.mouth - 0.05 : SURFACE.y;
      const s = addBox(g, 3, 0.004, 3, 0, y, 0, mats.water);
      s.castShadow = false;
    }
    if (propSet.has('hframe')) {
      // the frame the feet brace on, and the edge of the thing being hauled (moved with act)
      addBox(g, 0.06, 2.0, 0.12, HAUL.frameX + 0.03, -0.5, 0, mats.steel);
      const ex = HAUL.start[0][0] + (HAUL.end[0][0] - HAUL.start[0][0]) * act - 0.02;
      addBox(g, 0.9, 0.9, 0.03, ex + 0.45, 0, HAUL.start[0][2] + 0.04, mats.steel);
    }
    if (propSet.has('desk') && clip === 'pinned') {
      addBox(g, 1.2, 0.05, 0.8, -0.1, DESK.y - 0.025, DESK.z + 0.4, mats.door);
      for (const [x, z] of [[-0.66, 0.34], [0.46, 0.34], [-0.66, 1.06], [0.46, 1.06]]) addBox(g, 0.04, DESK.y - 0.05, 0.04, x, (DESK.y - 0.05) / 2, DESK.z + z - 0.3, mats.door);
      // the fallen plate across the trapped forearm
      const plate = addBox(g, 0.7, 0.025, 0.6, -0.12, DESK.y + 0.065, DESK.hand[2] + 0.08, mats.steel);
      plate.rotation.x = 0.06;
    } else if (propSet.has('desk')) {
      // the plate he heaves at: its near edge at PLATE.z, as high as act says, the far edge on the floor
      const ey = PLATE.y0 + (PLATE.y1 - PLATE.y0) * act;
      const len = 1.8;
      const ang = Math.asin(Math.min(1, ey / len));
      const pivot = new THREE.Group();
      pivot.position.set(0, ey, PLATE.z + 0.03);
      pivot.rotation.x = ang;
      g.add(pivot);
      addBox(pivot, 0.8, 0.025, len, 0, 0.0, len / 2, mats.steel);
      h._plate = pivot;
    }
    if (propSet.has('ledge')) {
      addBox(g, 0.4, CRADLE.y, 0.9, CRADLE.sideX - 0.2, CRADLE.y / 2, -0.13, mats.door);
      addBox(g, 1.2, CRADLE.y, 0.3, -0.06, CRADLE.y / 2, CRADLE.frontZ + 0.15, mats.door);
      const rag = new THREE.Group();
      addBox(rag, 0.1, 0.13, 0.05, 0, 0.0, -0.01, mats.rag);
      h.mount('handR').add(rag);
      addBox(g, 0.012, 0.012, 0.012, CRADLE.tap[0], CRADLE.tap[1] + 0.006, CRADLE.tap[2], mats.mark);
    }
    if (propSet.has('post')) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(POST.r, POST.r, POST.y, 12), mats.prop);
      geos.push(c.geometry);
      c.position.set(0, POST.y / 2, POST.z);
      c.castShadow = true;
      g.add(c);
    }
    if (propSet.has('hatch')) {
      // the roof (y = 0 of the station) with the opening, and the wall ladder under its front edge
      const o = CLIMB.opening / 2;
      addBox(g, 3, 0.06, 1.5 - o, 0, -0.03, (1.5 + o) / 2, mats.prop);
      addBox(g, 3, 0.06, 1.5 - o, 0, -0.03, -(1.5 + o) / 2, mats.prop);
      addBox(g, 1.5 - o, 0.06, 2 * o, -(1.5 + o) / 2, -0.03, 0, mats.prop);
      addBox(g, 1.5 - o, 0.06, 2 * o, (1.5 + o) / 2, -0.03, 0, mats.prop);
      const p0 = CLIMB.path[0];
      for (const x of [-0.24, 0.24]) addBox(g, 0.04, 1.6, 0.05, x, -0.8, p0[3] + LADDER.z + 0.02, mats.prop);
      for (let y = p0[2]; y < -0.1; y += 0.3) addBox(g, 0.5, 0.03, 0.03, 0, y - 0.016, p0[3] + LADDER.z, mats.mark);
      // the wall under the hatch
      addBox(g, 3, 1.6, 0.06, 0, -0.8, p0[3] + LADDER.z + 0.08, mats.door);
    }
    if (propSet.has('wind')) {
      // an arrow showing where the wind comes from (aim yaw), blowing at the figure
      const aimV = PV('aim');
      const wy = ((aimV ? aimV[0] : 0) * Math.PI) / 180;
      const arrow = new THREE.Group();
      addBox(arrow, 0.03, 0.03, 0.7, 0, 0, 0.35, mats.mark);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), mats.mark);
      geos.push(head.geometry);
      head.rotation.x = -Math.PI / 2;
      head.position.z = -0.05;
      arrow.add(head);
      arrow.position.set(Math.sin(wy) * 1.3, 2.2, Math.cos(wy) * 1.3);
      arrow.rotation.y = wy;
      g.add(arrow);
    }
  }

  /** WP31 stand-ins in the figure's frame: the boat and the water, the board, the ceiling / glass / openings. */
  function wp31Props(g, h) {
    const act = PN('act', 0);
    if (!mats.board) mats.board = new THREE.MeshLambertMaterial({ color: 0xa9845a });
    if (!mats.boat) mats.boat = new THREE.MeshLambertMaterial({ color: 0x5e3a22 });
    /** The boat with its inside floor at y0 and its middle at z0 (figure frame). */
    const boat = (z0, y0 = 0) => {
      const b = new THREE.Group();
      b.position.set(0, y0, z0);
      g.add(b);
      const L = SKIFF.length;
      const W = SKIFF.width;
      const w = SKIFF.wall;
      const d = SKIFF.depth;
      addBox(b, W, 0.03, L, 0, -0.015, 0, mats.boat);
      // (cut=1: the left (+X) side wall left out, to see inside from that side; it is outlined instead)
      for (const s of [1, -1]) {
        if (s > 0 && DEBUG.flag('cut', false)) addBox(b, 0.006, 0.006, L, (W - w) / 2, d, 0, mats.mark);
        else addBox(b, w, d + 0.03, L, s * (W - w) / 2, (d - 0.03) / 2, 0, mats.boat);
      }
      for (const s of [1, -1]) addBox(b, W - 2 * w, d + 0.03, w, 0, (d - 0.03) / 2, s * (L - w) / 2, mats.boat);
      return b;
    };
    /** The water at y round the boat whose middle is at z0 (none inside it). */
    const water = (y, z0) => {
      const hw = SKIFF.width / 2;
      const hl = SKIFF.length / 2;
      for (const [x0, x1, za, zb] of [[-3.5, 3.5, z0 + hl, 3.5], [-3.5, 3.5, -3.5, z0 - hl], [-3.5, -hw, z0 - hl, z0 + hl], [hw, 3.5, z0 - hl, z0 + hl]]) {
        const s = addBox(g, x1 - x0, 0.004, zb - za, (x0 + x1) / 2, y, (za + zb) / 2, mats.water);
        s.castShadow = s.receiveShadow = false;
      }
    };
    const board = (parent, pose) => {
      const m = addBox(parent, PADDLE.size[0], PADDLE.size[1], PADDLE.size[2], 0, 0, 0, mats.board);
      m.position.fromArray(pose.position);
      m.quaternion.fromArray(pose.quaternion);
      return m;
    };
    /** A slab (top at y) covering x0..x1, z0..z1. */
    const slab = (x0, x1, z0, z1, y, t = 0.05, mat = mats.steel) => addBox(g, x1 - x0, t, z1 - z0, (x0 + x1) / 2, y - t / 2, (z0 + z1) / 2, mat);
    /** A slab under y with a rectangular hole x0..x1, z0..z1. */
    const holed = (x0, x1, z0, z1, y, t = 0.05, under = false, mat = mats.steel) => {
      const yy = under ? y + t : y;
      for (const m of [slab(-2, 2, z1, 2, yy, t, mat), slab(-2, 2, -2, z0, yy, t, mat), slab(-2, x0, z0, z1, yy, t, mat), slab(x1, 2, z0, z1, yy, t, mat)]) m.castShadow = mat !== mats.glass;
    };
    if (clip in BOAT31) {
      boat(-BOAT31[clip]);
      water(SKIFF.water, -BOAT31[clip]);
    }
    if (clip === 'paddleKneel' || clip === 'boardBoat') {
      const a = PV('aim');
      const top = !a || a[0] >= PADDLE.switchYaw ? 'handR' : 'handL';
      h._wpBoard = board(h.mount(top), PADDLE.inTop);
      h._wpPaddle = true;
    }
    if (clip === 'duckBoat') board(g, DUCKB.board);
    if (clip === 'bailBoat') {
      // a top hat on the right hand (BAIL.hat): brim radius = BAIL.brim, the crown 0.15 below the brim
      const hat = new THREE.Group();
      hat.position.fromArray(BAIL.hat.position);
      hat.rotation.fromArray(BAIL.hat.rotation);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.15, 16), mats.steel);
      crown.position.y = -0.075;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(BAIL.brim, BAIL.brim, 0.006, 20), mats.steel);
      geos.push(crown.geometry, brim.geometry);
      hat.add(crown, brim);
      h.mount('handR').add(hat);
    }
    if (clip === 'strikeUpReady' || clip === 'strikeUp') {
      board(h.mount('handR'), STRIKE.inR);
      // the glazed light over the boat: the glass at the strike height, the ceiling round it
      const S = STRIKE.point;
      const pane = addBox(g, 0.6, 0.008, 0.6, S[0] + 0.12, S[1] + 0.004, S[2], mats.glass);
      pane.castShadow = false;
      holed(S[0] - 0.18, S[0] + 0.42, S[2] - 0.3, S[2] + 0.3, S[1] + 0.06, 0.06, true);
    }
    // (the ceiling see-through, so that the figure under it can be seen)
    if (clip === 'lieWalk' || clip === 'lieBoat') slab(-0.6, 0.6, -1.3, 1.3, DEBUG.num('ceil', LIEWALK.ceiling) + 0.03, 0.03, mats.glass).castShadow = false;
    // (the floor above see-through, so that both figures can be seen from below as well)
    if (clip === 'liftThrough') holed(-LIFTUP.halfX, LIFTUP.halfX, LIFTUP.near, LIFTUP.rim[2], LIFTUP.rim[1], 0.06, true, mats.glass);
    if (clip === 'liftedThrough') {
      const P = liftThroughPath(act, new THREE.Vector3());
      boat(-P.z, -P.y);
      holed(-LIFTUP.halfX, LIFTUP.halfX, LIFTUP.near - P.z, LIFTUP.rim[2] - P.z, LIFTUP.rim[1] - P.y, 0.06, true, mats.glass);
    }
    if (clip === 'wriggleOut') holed(-LIFTUP.halfX, LIFTUP.halfX, LIFTUP.near - LIFTUP.rim[2], 0, 0.0, 0.06);
    if (clip === 'haulCollar') holed(-0.45, 0.45, COLLAR.edge, COLLAR.edge + 0.8, 0.0, 0.06);
    if (clip === 'wadePush') {
      // the boat ahead, its stern's top edge under the palms (the palms 2 cm over it), the water at the waist
      const top = PUSH.y - 0.02;
      boat(PUSH.z - SKIFF.wall / 2 + SKIFF.length / 2, top - SKIFF.depth);
      water(top - SKIFF.depth + SKIFF.water, PUSH.z - SKIFF.wall / 2 + SKIFF.length / 2);
    }
  }

  /** A figure plus the props its clip needs, in one group. */
  function station(opts, offset, clipTime = 0, withProps = true) {
    const g = new THREE.Group();
    g.position.copy(offset);
    g.position.y += raised || (clip === 'hang' ? RING.y : 0) || floatY || roofY || wp31Y;
    g.rotation.y = yaw;
    scene.add(g);
    const h = new Humanoid(opts);
    g.add(h.group);
    if (LOOPS.includes(clip)) h.play(clip, { fade: 0 });
    else h.playOnce(clip, { fade: 0 });
    h.setSpeed(speed);
    if (clip === 'climbOut') h.group.position.copy(climbOutOrigin(clipTime, new THREE.Vector3()));
    if (clip === 'boardBoat') h.group.position.copy(boardBoatOrigin(clipTime, new THREE.Vector3()));
    // ladderUp / ladderDown: the group climbs one rung a cycle (LADDER_CLIMB.speed); ladderDown starts 1.2 m up
    if (clip === 'ladderUp' || clip === 'ladderDown') h.group.position.y = (clip === 'ladderUp' ? 1 : -1) * LADDER_CLIMB.speed * clipTime + (clip === 'ladderDown' ? 1.2 : 0);
    if (clip === 'wriggleOut') h.group.position.copy(wriggleOutOrigin(clipTime, new THREE.Vector3()));
    // (WP31: act / aim before the first pose, so that a still at at= shows them)
    if (WP31_LOOPS.includes(clip) || clip in BOAT31 || clip === 'wriggleOut') {
      h.setAct(PN('act', 0));
      const a = PV('aim');
      if (a) h.setAim(a[0], a[1]);
    }
    if (clipTime > 0) h.update(clipTime / speed);
    if (clip === 'sleep' || clip === 'wakeUp') {
      const w = SLEEP.mattressMaxX - SLEEP.mattressMinX;
      const d = SLEEP.mattressNearZ - SLEEP.mattressFarZ;
      addBox(g, w, SLEEP.mattressTopY, d, (SLEEP.mattressMinX + SLEEP.mattressMaxX) / 2, SLEEP.mattressTopY / 2, (SLEEP.mattressNearZ + SLEEP.mattressFarZ) / 2, mats.mattress);
      addBox(g, 0.3, 0.09, 0.55, SLEEP.headX - 0.05, SLEEP.mattressTopY + 0.045, SLEEP.bodyLineZ, mats.pillow);
    }
    if (DOOR_CLIPS.includes(clip)) {
      addBox(g, 0.9, 2.05, 0.05, (DOOR_POSE.handleX + DOOR_POSE.hingeX) / 2 - 0.0, 1.025, DOOR_POSE.planeZ + 0.025, mats.door);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mats.mark);
      geos.push(knob.geometry);
      knob.position.set(DOOR_POSE.handleX, DOOR_POSE.handleY, DOOR_POSE.planeZ - 0.06);
      g.add(knob);
      addBox(g, 0.02, 0.02, 0.06, DOOR_POSE.handleX, DOOR_POSE.handleY, DOOR_POSE.planeZ - 0.03, mats.mark);
    }
    if (WARDROBE_CLIPS.includes(clip)) {
      addBox(g, 1.25, 2.0, 0.05, WARDROBE_POSE.knobX - 0.3, 1.0, WARDROBE_POSE.knobZ + 0.045, mats.door);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), mats.mark);
      geos.push(knob.geometry);
      knob.position.set(WARDROBE_POSE.knobX, WARDROBE_POSE.knobY, WARDROBE_POSE.knobZ);
      g.add(knob);
    }
    if (clip === 'leanRail') {
      addBox(g, 1.6, 0.08, 0.1, 0, 1.06, 0.35, mats.prop);
      for (const x of [-0.6, 0.6]) addBox(g, 0.05, 1.02, 0.05, x, 0.51, 0.35, mats.prop);
    }
    if (withProps) props(g, h);
    if (withProps) wp31Props(g, h);
    stations.push(g);
    figures.push(h);
    return h;
  }

  const base = { preset: P('preset', 'hero'), seed: DEBUG.num('seed', 1), female: DEBUG.flag('female', false) };
  const along = DEBUG.str('along', 'z');
  const times = (DEBUG.str('times', '') || '').split(',').map(parseFloat).filter(Number.isFinite);
  const phases = DEBUG.num('phases', 0);
  const bPreset = P('b', null);
  // the hero is shown as both variants side by side unless one is asked for
  const mode = bPreset ? 'pair' : DEBUG.str('mode', base.preset === 'hero' && !DEBUG.params.has('female') && !times.length && phases < 2 ? 'heroes' : 'single');
  let second = null;
  let third = null;
  let bMount = null;
  let mountAt = 0;
  let bHome = null;
  if (mode === 'lineup') {
    const figs = DEBUG.str('figs', '');
    const seeds = (DEBUG.str('seeds', '1,2,3,4,5,6') || '').split(',').map((s) => parseInt(s, 10)).filter(Number.isFinite);
    const list = figs
      ? figs.split(',').map((f) => ({ preset: f.split(':')[0], female: f.endsWith(':f'), seed: 1 }))
      : [{ preset: 'hero', seed: 1 }, { preset: 'hero', seed: 1, female: true }, ...seeds.map((seed) => ({ preset: 'passenger', seed })), { preset: 'crew', seed: 2 }];
    list.forEach((o, i) => station(o, new THREE.Vector3((i - (list.length - 1) / 2) * DEBUG.num('gap', 0.75), 0, 0)));
  } else if (mode === 'heroes') {
    // the man on the viewer's left, the woman on the right (the bed and door props need more room)
    const wide = clip === 'sleep' || clip === 'wakeUp' ? 2.6 : DOOR_CLIPS.includes(clip) ? 1.5 : 0.9;
    const gap = DEBUG.num('gap', wide);
    station({ preset: 'hero' }, new THREE.Vector3(-gap / 2, 0, 0), DEBUG.num('at', 0));
    station({ preset: 'hero', female: true }, new THREE.Vector3(gap / 2, 0, 0), DEBUG.num('at', 0));
  } else if (mode === 'pair') {
    station(base, new THREE.Vector3(), 0);
    // the second figure: its own group in the scene (it may follow a mount of the first)
    const bc = P('bclip', 'idle');
    const h = new Humanoid({ preset: bPreset, female: DEBUG.flag('bfemale', false), seed: DEBUG.num('bseed', 1) });
    scene.add(h.group);
    if (LOOPS.includes(bc)) h.play(bc, { fade: 0 });
    else h.playOnce(bc, { fade: 0 });
    h.setSpeed(speed);
    const bp = PV('bpos') || [0.7, 0, 0];
    bHome = { pos: new THREE.Vector3(bp[0], bp[1] + (stations[0]?.position.y || 0), bp[2]), yaw: yaw + (PN('byaw', 0) * Math.PI) / 180 };
    bHome.pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    h.group.position.copy(bHome.pos);
    h.group.rotation.y = bHome.yaw;
    bMount = P('bmount', null);
    mountAt = PN('mountAt', 0);
    second = h;
    figures.push(h);
    // a third figure (pair=hatch: the adult lifting the plate)
    const cPreset = P('c', null);
    if (cPreset) {
      const h3 = new Humanoid({ preset: cPreset, female: DEBUG.flag('cfemale', false) });
      scene.add(h3.group);
      const cc = P('cclip', 'idle');
      if (LOOPS.includes(cc)) h3.play(cc, { fade: 0 });
      else h3.playOnce(cc, { fade: 0 });
      const cp = PV('cpos') || [0, 0, 1];
      h3.group.position.set(cp[0], cp[1], cp[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      h3.group.rotation.y = yaw + (PN('cyaw', 0) * Math.PI) / 180;
      h3.setAct(PN('cact', 0));
      third = h3;
      figures.push(h3);
      // the plate: hinged on the desk over the operator's hand, its far edge in the lifting hands
      const pivot = new THREE.Group();
      pivot.position.set(DESK.hand[0], DESK.y + 0.06, DESK.hand[2] - 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      pivot.rotation.y = yaw;
      scene.add(pivot);
      stations.push(pivot);
      const slab = new THREE.Group();
      pivot.add(slab);
      addBox(slab, 0.7, 0.025, 1, 0, 0, 0.5, mats.steel);
      third._plate = slab;
      const d = new THREE.Group();
      d.rotation.y = yaw;
      scene.add(d);
      stations.push(d);
      addBox(d, 1.2, 0.05, 0.8, -0.1, DESK.y - 0.025, DESK.z + 0.4, mats.door);
      for (const [x, z] of [[-0.66, 0.34], [0.46, 0.34], [-0.66, 1.06], [0.46, 1.06]]) addBox(d, 0.04, DESK.y - 0.05, 0.04, x, (DESK.y - 0.05) / 2, DESK.z + z - 0.3, mats.door);
    }
  } else if (times.length || phases > 1) {
    // the clip at several times (explicit, or evenly spread over one cycle), spaced along `along`
    const probe = new Humanoid(base);
    const list = times.length ? times : Array.from({ length: phases }, (_, i) => (i / phases) * probe.duration(clip));
    probe.dispose();
    const gap = DEBUG.num('gap', along === 'x' && (clip === 'sleep' || clip === 'wakeUp') ? 2.4 : 1.0);
    list.forEach((t, i) => {
      const off = new THREE.Vector3();
      off[along] = (i - (list.length - 1) / 2) * gap;
      station(base, off, t);
    });
  } else {
    station(base, new THREE.Vector3(), DEBUG.num('at', 0));
  }
  const first = figures[0];

  // avatar state from the URL, the same for every figure
  const gaze = DEBUG.vec('gaze');
  const lift = DEBUG.num('lift', 0);
  for (const h of figures) {
    if (DEBUG.params.has('mouth')) h.setMouth(DEBUG.str('mouth'));
    if (DEBUG.str('eyes') === 'closed') h.setEyesClosed(true);
    if (DEBUG.params.has('grip')) h.setGrip('both', DEBUG.num('grip', 0.3));
    if (DEBUG.params.has('wet')) h.setWet(DEBUG.num('wet', 0));
    if (DEBUG.params.has('wetlevel')) h.setWetLevel(DEBUG.num('wetlevel', 0));
    if (DEBUG.flag('belt')) h.setLifebelt(true);
    if (DEBUG.params.has('shiver')) h.setShiver(DEBUG.num('shiver', 0));
    if (DEBUG.params.has('expr')) h.setExpression(DEBUG.str('expr') || null, DEBUG.num('expramt', 1));
    if (DEBUG.flag('talk', false)) h.setTalking(true);
    if (DEBUG.params.has('wade')) {
      h.setWade(DEBUG.num('wade', 0), true);
      h.update(0);
    }
    if (gaze) h.setLookTarget(new THREE.Vector3(gaze[0], gaze[1], gaze[2]));
    if (DEBUG.params.has('shadow') || lift) h.setGroundShadow(DEBUG.num('shadow', 1), lift);
    if (h !== second && lift) h.group.position.y = lift;
  }

  // contact state: act / aim / arm poses / targets (the first figure, or every figure without a pair)
  const parseTargets = (s) =>
    (s || '')
      .split(';')
      .filter(Boolean)
      .map((e) => {
        const [side, xyz] = e.split(':');
        const v = (xyz || '').split(',').map(parseFloat);
        return { side, v: new THREE.Vector3(v[0] || 0, v[1] || 0, v[2] || 0) };
      });
  const main = mode === 'pair' ? [first] : figures;
  const aim = PV('aim');
  for (const h of main) {
    h.setAct(PN('act', 0));
    if (aim) h.setAim(aim[0], aim[1]);
    if (P('armpose', null)) h.setArmPose(P('armpose'), { blend: 0 });
    for (const T of parseTargets(DEBUG.str('hand', ''))) h.setHandTarget(T.side, T.v, { blend: 0, grip: 0.7 });
    for (const T of parseTargets(DEBUG.str('foot', ''))) h.setFootTarget(T.side, T.v, { blend: 0 });
  }
  const linkPoint = PV('link');
  if (second) {
    second.setAct(PN('bact', P('bpath', 0) ? PN('act', 0) : 0));
    for (const T of parseTargets(DEBUG.str('bfoot', ''))) second.setFootTarget(T.side, T.v, { blend: 0 });
    const baim = PV('baim');
    if (baim) second.setAim(baim[0], baim[1]);
    else if (bMount === 'beltBack' && aim) second.setAim(0, aim[1]); // towed along the adult's line
    if (P('barmpose', null)) second.setArmPose(P('barmpose'), { blend: 0 });
    for (const T of parseTargets(DEBUG.str('bhand', ''))) second.setHandTarget(T.side, T.v, { blend: 0, grip: 0.7 });
    if (linkPoint) {
      // hand in hand: the hero's right palm over the boy's left, the fingers wrapped round it
      const at = new THREE.Vector3(linkPoint[0], linkPoint[1], linkPoint[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      first.setHandTarget('R', at.clone().add(new THREE.Vector3(0.012, 0.012, 0)), { blend: 0, grip: 0.62, palm: new THREE.Vector3(-1, -0.6, 0.15) });
      second.setHandTarget('L', at.clone().add(new THREE.Vector3(-0.012, -0.012, 0)), { blend: 0, grip: 0.6, palm: new THREE.Vector3(1, 0.6, -0.15) });
    }
  }
  const sweep = (DEBUG.str('sweep', '') || '').split(',').map(parseFloat);
  // pair=hatch: the boy's hands follow the operator's right forearm
  const armHold = third && second ? [new THREE.Vector3(), new THREE.Vector3()] : null;
  if (armHold) {
    second.setHandTarget('L', armHold[0], { blend: 0, grip: 0.9 });
    second.setHandTarget('R', armHold[1], { blend: 0, grip: 0.9 });
  }
  // wireReach / others: a ball where the right hand target is
  const handBall = parseTargets(DEBUG.str('hand', '')).find((T) => T.side === 'R');
  if (handBall && clip === 'wireReach') {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mats.mark);
    geos.push(ball.geometry);
    ball.position.copy(handBall.v);
    scene.add(ball);
    stations.push(ball);
  }

  // the cage stand-in hangs from whoever carries it
  if (propSet.has('cage')) {
    const carrier = P('barmpose', '') === 'carryCage' ? second : first;
    const cage = new THREE.Group();
    addBox(cage, 0.22, 0.26, 0.22, 0, -0.2, 0, mats.glass);
    addBox(cage, 0.02, 0.06, 0.02, 0, -0.04, 0, mats.mark);
    carrier.mount('handL').add(cage);
    cage.userData.hang = true;
    first._cage = cage;
  }

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  // WP31: yawsweep (paddleKneel's change of side), the lie pair's feet, the lifted pair's path
  const yawSweep = (DEBUG.str('yawsweep', '') || '').split(',').map(parseFloat);
  const wpFeet = second && P('bfeet', 0) ? [new THREE.Vector3(), new THREE.Vector3()] : null;
  if (wpFeet) {
    second.setFootTarget('L', wpFeet[0], { blend: 0 });
    second.setFootTarget('R', wpFeet[1], { blend: 0 });
  }
  const wpPath = second && P('bpath', 0) ? new THREE.Vector3() : null;
  function wp31Step() {
    if (yawSweep.length === 3 && Number.isFinite(yawSweep[2])) {
      const k = 0.5 - 0.5 * Math.cos((clock / yawSweep[2]) * Math.PI * 2);
      for (const h of main) h.setAim(yawSweep[0] + (yawSweep[1] - yawSweep[0]) * k, aim ? aim[1] : 0);
    }
    for (const h of figures) {
      if (!h._wpPaddle) continue;
      const m = h.mount(h._ctx.aimYaw >= PADDLE.switchYaw ? 'handR' : 'handL');
      if (h._wpBoard.parent !== m) m.add(h._wpBoard);
    }
  }
  function wp31After() {
    if (wpFeet) {
      // the boy's soles on the top of the adult's lifebelt (the adult's chest frame)
      const c = first._joints[2];
      c.updateWorldMatrix(true, false);
      c.localToWorld(wpFeet[0].set(0.06, 0.2, 0.26).multiplyScalar(1));
      c.localToWorld(wpFeet[1].set(-0.06, 0.2, 0.26));
    }
    if (wpPath) {
      first.group.updateWorldMatrix(true, false);
      first.group.localToWorld(liftThroughPath(first._ctx.act, wpPath));
      second.group.position.copy(wpPath);
      second.group.rotation.set(0, bHome.yaw, 0);
    }
  }
  let clock = 0;
  function step(dt) {
    clock += dt;
    if (sweep.length === 3 && Number.isFinite(sweep[2])) {
      const k = 0.5 - 0.5 * Math.cos((clock / sweep[2]) * Math.PI * 2);
      for (const h of main) h.setAim(aim ? aim[0] : 0, sweep[0] + (sweep[1] - sweep[0]) * k);
    }
    wp31Step();
    for (const h of figures) {
      if (h === second) continue;
      if (clip === 'climbOut' && h !== third) climbOutOrigin(h._clip.time + dt * speed, h.group.position);
      if (clip === 'boardBoat' && h !== third) boardBoatOrigin(h._clip.time + dt * speed, h.group.position);
      if ((clip === 'ladderUp' || clip === 'ladderDown') && h !== third) h.group.position.y = (clip === 'ladderUp' ? 1 : -1) * LADDER_CLIMB.speed * (h._clip.time + dt * speed) + (clip === 'ladderDown' ? 1.2 : 0);
      if (clip === 'wriggleOut' && h !== third) wriggleOutOrigin(h._clip.time + dt * speed, h.group.position);
      h.update(dt);
      if (h._plate && h !== third) {
        // liftEdge alone: the plate's near edge follows the hands
        h.getBonePosition('handL', _p);
        h.getBonePosition('handR', _s);
        const ey = h.group.worldToLocal(_p.add(_s).multiplyScalar(0.5)).y;
        h._plate.position.y = ey;
        h._plate.rotation.x = Math.asin(Math.min(1, ey / 1.8));
      }
    }
    if (third) {
      // the plate's far edge in the lifting hands
      third.getBonePosition('handL', _p);
      third.getBonePosition('handR', _s);
      _p.add(_s).multiplyScalar(0.5);
      const pv = third._plate.parent;
      pv.worldToLocal(_p);
      third._plate.rotation.x = -Math.atan2(_p.y, _p.z);
      third._plate.scale.z = Math.hypot(_p.y, _p.z);
    }
    if (armHold) {
      // two points along the operator's right forearm, near the elbow
      const fore = first._joints[11];
      fore.updateWorldMatrix(true, false);
      fore.localToWorld(armHold[0].set(0, -0.12, 0.0));
      fore.localToWorld(armHold[1].set(0, -0.03, 0.0));
    }
    if (second && bMount === 'beltBack' && sweep.length === 3) second.setAim(0, first._ctx.aimPitch);
    if (first._boltKnob) {
      // the bolt knob follows the hand once it has it
      const t = first._clip.time;
      first.getBonePosition('handR', _p);
      if (t > 0.26) first._boltKnob.position.x = Math.min(BOLT.x0, first.group.worldToLocal(_p).x + 0.0);
    }
    wp31After();
    if (second) {
      if (bMount && clock >= mountAt) {
        const m = first.mount(bMount);
        m.matrixWorld.decompose(_p, _q, _s);
        second.group.position.copy(_p);
        if (bMount === 'handR' || bMount === 'handL' || bMount === 'beltBack') second.group.rotation.set(0, bHome.yaw, 0);
        else second.group.quaternion.copy(_q);
      } else if (bMount) {
        second.group.position.copy(bHome.pos);
        second.group.rotation.set(0, bHome.yaw, 0);
      }
      second.update(dt);
    }
    if (first._cage) {
      // the cage hangs plumb from the fist
      const cage = first._cage;
      cage.parent.updateWorldMatrix(true, false);
      cage.parent.matrixWorld.decompose(_p, _q, _s);
      cage.quaternion.copy(_q).invert();
    }
  }
  if (mode === 'pair') step(0);

  // fixed cameras around the figure(s)
  let camera = null;
  const view = DEBUG.str('view', '');
  if (view && !DEBUG.vec('cam')) {
    const focus =
      DEBUG.vec('vfocus') ||
      (raised ? [0, raised + 0.15, -0.15] : clip === 'hang' ? [0, RING.y - 0.9, 0] : floatY ? [0, floatY, pairName === 'belt' || pairName === 'tug' ? -0.5 : 0] : roofY ? [0, roofY - 0.2, 0.3] : pairName === 'hatch' ? [-0.1, 0.85, 0.7] : [0, 1.0, 0.1]);
    const d = DEBUG.num('vdist', 3.2);
    const dirs = { front: [0, 0.12, 1], side: [1, 0.1, 0], right: [-1, 0.1, 0], q: [0.7, 0.2, 0.7], back: [0, 0.12, -1], top: [0.2, 1, 0.35], low: [0.6, -0.05, 0.8] };
    const v = new THREE.Vector3(...(dirs[view] || dirs.q)).normalize().multiplyScalar(d).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    camera = game.makeCamera(DEBUG.num('vfov', 40), 0.05, 200);
    camera.position.set(focus[0] + v.x, focus[1] + v.y, focus[2] + v.z);
    camera.lookAt(focus[0], focus[1], focus[2]);
  }

  game.setBloom({ strength: 0.3, radius: 0.4, threshold: 0.85 });

  return {
    scene,
    camera: camera || undefined,
    view: mode === 'lineup' ? { position: [0, 1.4, 5.2], target: [0, 1.0, 0], fov: 45 } : { position: [1.6, 1.5, 2.6], target: [0, 1.0, 0], fov: 45 },
    update(dt) {
      step(dt);
    },
    dispose() {
      for (const h of figures) h.dispose();
      for (const g of stations) g.removeFromParent();
      for (const g of geos) g.dispose();
      for (const m of Object.values(mats)) m.dispose();
      floor.geometry.dispose();
      floorMat.dispose();
    },
    api: { figures, hero: figures[0], second },
  };
}
