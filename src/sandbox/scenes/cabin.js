// Sandbox scene for world/cabin: stateroom C-47 and the corridor outside.
//
//   /sandbox.html?scene=cabin                                    orbit camera, flooding look
//   /sandbox.html?scene=cabin&shot=plan&t=1&freeze=1             named camera (see SHOTS below)
//
// Parameters
//   shot=<name>          preset camera: plan bed door game game-fwd game-aft game-hull doorgame doorclose through
//                        corridor-fwd corridor-aft porthole desk nightstand washstand wardrobe
//   state=calm|flooding  (default flooding)          noceiling=1    hide ceilings (plan views)
//   power=1  flicker=0  emergency=0  corridor=1      lights (corridor = corridor lamp power)
//   door=0|1|2|burst|shove|rattle   open=0..1       door stage / direct opening (shove/rattle fire 0.07 s before t)
//   sea=<y>              outside sea level (cabin-local y) through the porthole
//   water=<y>            add the FloodWater module at this level       tilt=<deg> list the room
//   hero=0|1             stand-in humanoids at bedStand and doorStand (default 1; game shots place one mid-room)
//   jolt=<strength>      jolt the ship 0.4 s before t
//   cam / look / fov     the sandbox's own fixed camera (overrides shot)

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { Cabin } from '../../world/cabin/Cabin.js';
import { CABIN } from '../../config.js';

const SHOTS = {
  plan: { pos: [0, 9.5, -0.85], look: [0, 0, -0.86], fov: 55, noceiling: true },
  bed: { pos: [2.35, 1.62, 0.25], look: [-1.5, 1.05, -2.2], fov: 62 },
  door: { pos: [-0.85, 1.66, -1.95], look: [1.4, 1.05, 1.7], fov: 62 },
  game: { fig: [-0.3, -0.2, Math.PI], fov: 58 },
  'game-fwd': { fig: [0.1, -0.1, Math.PI / 2], fov: 58 },
  'game-aft': { fig: [0.2, 0.05, -Math.PI / 2], fov: 58 },
  'game-hull': { fig: [0.3, -0.1, 0], fov: 58, back: 2.0 },
  doorgame: { fig: [CABIN.anchors.doorStand.x, CABIN.anchors.doorStand.z, Math.PI], fov: 58, back: 2.0 },
  doorclose: { pos: [-1.35, 1.55, -0.2], look: [-1.5, 1.05, -2.25], fov: 58 },
  through: { pos: [-1.0, 1.6, -0.3], look: [-1.75, 1.15, -3.95], fov: 58 },
  'corridor-fwd': { pos: [-3.4, 1.62, -3.1], look: [3.0, 1.2, -3.2], fov: 62 },
  'corridor-aft': { pos: [1.2, 1.62, -3.2], look: [-6.0, 1.2, -3.1], fov: 62 },
  porthole: { pos: [0.95, 1.45, 1.0], look: [1.3, 1.58, 2.2], fov: 55 },
  desk: { pos: [-1.25, 1.45, 0.25], look: [-2.3, 0.8, -0.1], fov: 58 },
  nightstand: { pos: [1.45, 1.2, 0.55], look: [2.35, 0.72, 0.85], fov: 58 },
  washstand: { pos: [0.6, 1.55, -0.55], look: [0.6, 0.95, -2.05], fov: 58 },
  wardrobe: { pos: [0.2, 1.5, -0.7], look: [2.0, 1.25, -1.5], fov: 62 },
};

/** Gameplay camera: 2.3 m behind and 0.6 m above the look-at point of a figure at (x, z) facing ry. */
function gameCamera(fig, back = 2.3) {
  const [x, z, ry] = fig;
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  return { pos: [x - fx * back, 1.42 + 0.6, z - fz * back], look: [x + fx * 0.6, 1.2, z + fz * 0.6] };
}

async function tryMake(fn) {
  try {
    return await fn();
  } catch (err) {
    console.warn('[cabin sandbox] optional module unavailable:', err && err.message);
    return null;
  }
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020304);

  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, DEBUG.num('tilt', 0) * DEG, 0);

  const cabin = new Cabin(game);
  room.add(cabin.group);
  cabin.setState(DEBUG.str('state', 'flooding'));
  cabin.lights.setPower(DEBUG.num('power', 1));
  cabin.lights.setFlicker(DEBUG.num('flicker', 0));
  cabin.lights.setEmergency(DEBUG.flag('emergency', false));
  cabin.lights.setCorridorPower(DEBUG.num('corridor', 1));
  if (DEBUG.params.has('sea')) cabin.setOutsideSea(DEBUG.num('sea', 0));

  const shotName = DEBUG.str('shot');
  const shot = SHOTS[shotName] || null;
  if (DEBUG.flag('noceiling', false) || shot?.noceiling) cabin.setCeilingVisible(false);

  // door
  const doorArg = DEBUG.str('door', '0');
  const T = DEBUG.t;
  const pending = [];
  if (doorArg === '1' || doorArg === '2') cabin.door.setJamStage(Number(doorArg));
  else if (doorArg === 'burst') {
    cabin.door.setJamStage(2);
    pending.push({ at: 0.05, fn: () => cabin.door.burstOpen() });
  } else if (doorArg === 'shove') pending.push({ at: Math.max(0, T - 0.07), fn: () => cabin.door.shove(1) });
  else if (doorArg === 'rattle') pending.push({ at: Math.max(0, T - 0.12), fn: () => cabin.door.rattle(1) });
  if (DEBUG.params.has('open')) cabin.door.setOpen(DEBUG.num('open', 0));
  if (DEBUG.params.has('jolt')) pending.push({ at: Math.max(0, T - 0.4), fn: () => cabin.jolt(DEBUG.num('jolt', 1)) });

  // stand-in figures
  const heroes = [];
  const { Humanoid } = (await tryMake(() => import('../../characters/Humanoid.js'))) || {};
  const place = (x, z, ry) => {
    if (!Humanoid) return;
    const hero = tryMakeSync(() => new Humanoid({ preset: 'hero' }));
    if (!hero) return;
    hero.group.position.set(x, 0, z);
    hero.group.rotation.y = ry;
    room.add(hero.group);
    heroes.push(hero);
  };
  if (shot?.fig) place(...shot.fig);
  else if (DEBUG.flag('hero', true)) {
    const A = CABIN.anchors;
    place(A.bedStand.x, A.bedStand.z, A.bedStand.ry);
    place(A.doorStand.x, A.doorStand.z, A.doorStand.ry);
  }

  // optional flood water
  let flood = null;
  if (DEBUG.params.has('water')) {
    const mod = await tryMake(() => import('../../world/flood/FloodWater.js'));
    flood = mod && tryMakeSync(() => new mod.FloodWater(game, { room }));
    if (flood) {
      scene.add(flood.group);
      flood.setFloatables(cabin.floatables);
      flood.setLevel(DEBUG.num('water', 0.5));
    }
  }

  game.setBloom({ strength: 0.35, radius: 0.5, threshold: 0.85 });

  // camera: a named shot drives its own camera; otherwise the sandbox orbit / fixed camera
  let camera;
  if (shot) {
    const v = shot.fig ? gameCamera(shot.fig, shot.back) : shot;
    camera = game.makeCamera(shot.fov || 58, 0.05, 200);
    camera.position.fromArray(v.pos);
    camera.lookAt(v.look[0], v.look[1], v.look[2]);
  }

  let time = 0;
  return {
    scene,
    camera,
    view: { position: [0.9, 1.9, 1.4], target: [-1.2, 1.0, -1.6], fov: 60 },
    update(dt, t) {
      time = t;
      for (const p of pending) {
        if (!p.done && time >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      cabin.update(dt, t);
      for (const h of heroes) h.update(dt);
      flood?.update(dt, t);
    },
    dispose() {
      flood?.dispose();
      for (const h of heroes) h.dispose();
      cabin.dispose();
    },
    api: { cabin, flood, heroes, room, scene },
  };
}

function tryMakeSync(fn) {
  try {
    return fn();
  } catch (err) {
    console.warn('[cabin sandbox] optional module failed:', err && err.message);
    return null;
  }
}
