// Sandbox scene for world/galley: Part 5's set, the A deck passage past the burning galley.
//
//   /sandbox.html?scene=galley                                 orbit camera down the passage
//   /sandbox.html?scene=galley&view=whole                      named camera (see VIEWS below)
//   /sandbox.html?scene=galley&view=anchor:hoseStand           eye height at an anchor, facing its heading
//   /sandbox.html?scene=galley&view=game:start                 the chase camera behind a figure at an anchor
//
// Parameters (a view may set any of these; a parameter given in the URL wins)
//   view=<name>          whole hose reel hatch door1 door05 door0 spray back shut wireless floor-low  |  anchor:<n>  game:<n>
//   floor=<y>            the smoke's floor (clear air height; GALLEY.smoke.floorStart 1.4)    density=0..1   beyond=0..1
//   fire=0..1            the doorway fire's level        flare=<strength>   a flare 0.35 s before t
//   douse=x,y,z          water landing there just before t
//   hose=1               taken (the nozzle in a hand)    nozzle=x,y,z   aim=x,y,z (a point it points at)   flow=0..1
//   valve=0..1           how open the valve is           turn=<radians>    the wheel's angle
//   firedoor=0..1        1 open against the wall .. 0 shut          wireless=0..1    the bow door
//   power=0..1  flicker=0..1    the passage's lamps
//   play=1               the jet douses the doorway: the fire goes down while the water is on it (a live demo)
//   figs=1               a 1.78 m hero and a 1.3 m boy standing (figx=<x> where; default 8.2) to judge the smoke by
//   hero=1               a stand-in hero (default for game:* views)   fig=x,z,ry
//   torch=1              a stand-in torch (the boy's, unshadowed as in the level): tpos=x,y,z taim=x,y,z tint=<cd>
//   tilt=<deg> list=<deg>     the room's attitude (GALLEY: 3 bow down, 4 to starboard)    fog=0   no fog
//   cam / look / fov     the sandbox's own fixed camera (overrides view)
// Named views are passage-local (they tilt with the room).

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { GalleyPassage } from '../../world/galley/GalleyPassage.js';
import { GALLEY } from '../../config.js';

const A = GALLEY.anchors;
const BX = GALLEY.bulkhead.x;
const HS = [A.hoseStand.x, 1.12, A.hoseStand.z];
const VIEWS = {
  whole: { pos: [A.start.x - 0.6, 1.15, -0.35], look: [12, 1.0, 0.15], fov: 64, t: 3 },
  hose: { pos: [A.hoseStand.x - 1.4, 1.2, -0.75], look: [BX, 0.95, 0.05], fov: 62, t: 3 },
  reel: { pos: [6.2, 1.1, 0.4], look: [5.75, 1.05, -1.45], fov: 58, t: 2 },
  hatch: { pos: [7.4, 1.2, -0.95], look: [9.0, 1.25, 1.6], fov: 62, t: 3 },
  door1: { pos: [9.2, 1.25, -0.55], look: [BX, 1.1, 0.0], fov: 60, t: 3, fire: 1 },
  door05: { pos: [9.2, 1.25, -0.55], look: [BX, 1.1, 0.0], fov: 60, t: 3, fire: 0.5 },
  door0: { pos: [9.2, 1.25, -0.55], look: [BX, 1.0, 0.0], fov: 60, t: 4, fire: 0, douse: [BX - 0.1, 0.7, 0.1] },
  spray: { pos: [A.hoseStand.x - 1.6, 1.35, 0.6], look: [BX, 0.9, -0.2], fov: 64, t: 3, hose: 1, flow: 1, valve: 1, fire: 0.6, nozzle: HS, aim: [BX, 1.05, 0], play: 1 },
  lie: { pos: [9.4, 1.25, 0.9], look: [6.4, 0.2, -0.8], fov: 64, t: 2, hose: 1, flow: 0, nozzle: HS, aim: [BX, 1.05, 0] },
  'lie-full': { pos: [9.4, 1.25, 0.9], look: [6.4, 0.2, -0.8], fov: 64, t: 2, hose: 1, flow: 1, valve: 1, nozzle: HS, aim: [BX, 1.05, 0] },
  back: { pos: [16.4, 1.4, 0.45], look: [BX, 1.0, -0.1], fov: 64, t: 3, fire: 0.2, beyond: 0.6 },
  shut: { pos: [14.2, 1.45, 0.5], look: [BX, 1.0, -0.2], fov: 62, t: 3, fire: 1, firedoor: 0, beyond: 0.15 },
  wireless: { pos: [14.8, 1.5, -0.6], look: [18, 1.05, 0.1], fov: 60, t: 2, beyond: 0.3 },
  'floor-low': { pos: [A.start.x - 0.6, 0.85, -0.35], look: [12, 0.75, 0.15], fov: 64, t: 3, floor: GALLEY.smoke.floorEnd, figs: 1 },
};

/** Chase camera 2.3 m behind and 0.6 m above the look-at point of a figure at (x, z) facing ry. */
function gameCamera(x, z, ry, back = 2.3) {
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  return { pos: [x - fx * back, 1.42 + 0.6, z - fz * back], look: [x + fx * 0.6, 1.2, z + fz * 0.6] };
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, DEBUG.num('list', 0) * DEG, DEBUG.num('tilt', 0) * DEG);

  const set = new GalleyPassage(game);
  room.add(set.group);
  const atm = set.atmosphere;
  scene.background = new THREE.Color(atm.background);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);

  // ---- view
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  let fig = DEBUG.vec('fig');
  if (viewName.startsWith('anchor:') || viewName.startsWith('game:')) {
    const [kind, name] = viewName.split(':');
    const a = A[name] || A.start;
    const ry = a.ry ?? 0;
    if (kind === 'anchor') view = { pos: [a.x, 1.45, a.z], look: [a.x + Math.sin(ry) * 4, 1.1, a.z + Math.cos(ry) * 4], fov: 62, t: 2 };
    else {
      fig = fig || [a.x, a.z, ry];
      view = { ...gameCamera(a.x, a.z, ry), fov: 58, chase: true, t: 2 };
    }
  }
  const has = (k) => DEBUG.params.has(k);
  const pick = (key, def) => (has(key) ? DEBUG.num(key, def) : view?.[key] ?? def);
  const pickVec = (key, def) => (has(key) ? DEBUG.vec(key, def) : view?.[key] ?? def);

  // ---- set state
  set.smoke.setFloor(pick('floor', GALLEY.smoke.floorStart));
  set.smoke.setDensity(pick('density', 1));
  set.smoke.setBeyond(pick('beyond', 0.4));
  set.fire.setLevel(pick('fire', 1));
  set.valve.setOpen(pick('valve', 0));
  set.valve.turn(pick('turn', pick('valve', 0) * Math.PI * 6));
  set.fireDoor.setOpen(pick('firedoor', 1));
  set.wirelessDoor.setOpen(pick('wireless', 0));
  set.lights.setPower(pick('power', 1));
  set.lights.setFlicker(pick('flicker', 0));
  const taken = pick('hose', 0) > 0;
  const nozzle = new THREE.Vector3(...pickVec('nozzle', HS));
  const aimAt = new THREE.Vector3(...pickVec('aim', [BX, 1.05, 0]));
  const aimDir = aimAt.clone().sub(nozzle).normalize();
  set.hose.setTaken(taken);
  if (taken) set.hose.setNozzle(nozzle, aimDir);
  set.hose.setFlow(pick('flow', 0));
  const play = pick('play', 0) > 0;
  // perf experiments: take the two lamps' lights out of the scene (nolamps=1)
  if (DEBUG.flag('nolamps', false)) for (const L of set.lights.lamps) L.light.removeFromParent();

  const T = DEBUG.t;
  const pending = [];
  if (has('flare')) pending.push({ at: Math.max(0, T - 0.35), fn: () => set.fire.flare(DEBUG.num('flare', 1)) });
  const douse = pickVec('douse', null);
  if (douse) pending.push({ at: Math.max(0, (T || view?.t || 0) - 0.25), fn: () => set.fire.douse(douse[0], douse[1], douse[2], 2) });

  // ---- the torch (the level's: the boy's, small, no shadow map here)
  let torch = null;
  if (has('torch') && DEBUG.str('torch') !== '0') {
    torch = new THREE.SpotLight(0xfff0d0, DEBUG.num('tint', 7), 14, 0.45, 0.45, 2);
    torch.name = 'sandbox:torch';
    torch.position.fromArray(DEBUG.vec('tpos', [A.hoseStand.x - 1.2, 1.0, 0.3]));
    torch.target.position.fromArray(DEBUG.vec('taim', [BX, 0.8, 0]));
    room.add(torch, torch.target);
  }

  // ---- figures: a stand-in hero, or both the hero (1.78 m) and the boy (1.3 m) to judge the smoke's height by
  const figures = [];
  const wantFigs = pick('figs', 0) > 0;
  if (DEBUG.flag('hero', !!fig) || wantFigs) {
    const mod = await import('../../characters/Humanoid.js').catch(() => null);
    if (mod) {
      try {
        const fx = DEBUG.num('figx', 8.2);
        const list = wantFigs ? [['hero', fx, -0.35, Math.PI / 2 + 0.6], ['boy', fx - 0.9, 0.25, Math.PI / 2 + 0.4]] : [['hero', ...(fig || [A.start.x, A.start.z, A.start.ry])]];
        for (const [preset, x, z, ry] of list) {
          const h = new mod.Humanoid({ preset });
          h.group.position.set(x, 0, z);
          h.group.rotation.y = ry;
          room.add(h.group);
          figures.push(h);
        }
      } catch (err) {
        console.warn('[galley sandbox] Humanoid unavailable:', err && err.message);
      }
    }
  }

  game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.78 });

  // the live demo: the jet on the doorway brings the fire down; off it, it creeps back
  const step = (dt, t) => {
    for (const p of pending) {
      if (!p.done && t >= p.at) {
        p.done = true;
        p.fn();
      }
    }
    if (play && set.hose.flow > 0.05) {
      const e = set.hose.jetEnd;
      const on = set.hose.jetHit === 'bulkhead' && Math.abs(e.z) < 0.6;
      if (on) {
        set.fire.douse(e.x, e.y, e.z, 1);
        set.fire.setLevel(set.fire.level - dt * 0.12);
      }
    }
    if (taken) set.hose.setNozzle(nozzle, aimDir);
    set.update(dt, t);
    for (const f of figures) f.update(dt);
  };
  // views ask for time of their own (the fire, the smoke and the spray need a moment to be in full flow)
  const extraT = has('t') ? 0 : view?.t ?? 0;
  for (let i = 0; i < Math.round(extraT * 60); i++) step(1 / 60, i / 60);

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.05, 200);
    if (view.chase) {
      const look = new THREE.Vector3(...view.look);
      const want = new THREE.Vector3(...view.pos);
      const dir = want.clone().sub(look);
      const dist = dir.length();
      dir.normalize();
      const d = set.collision.cameraDistance(look, dir, dist, 0.18);
      view.pos = look.clone().addScaledVector(dir, d).toArray();
    }
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(room.matrixWorld);
    camera.lookAt(lk);
  }

  return {
    scene,
    camera,
    view: { position: [1.0, 1.5, -0.4], target: [11, 1.0, 0.1], fov: 64 },
    update(dt, t) {
      step(dt, t + extraT);
    },
    dispose() {
      for (const f of figures) f.dispose();
      if (torch) torch.dispose();
      set.dispose();
    },
    api: { set, room, scene, figures, torch },
  };
}
