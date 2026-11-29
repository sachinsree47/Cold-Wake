// Sandbox scene for world/corridor: chapter 2's set, the flooded C deck corridor (no water: the level adds it).
//
//   /sandbox.html?scene=corridor                                 orbit camera at the start anchor
//   /sandbox.html?scene=corridor&view=long-bow&t=1&freeze=1      named camera (see VIEWS below)
//   /sandbox.html?scene=corridor&view=anchor:knockStand          eye height at an anchor, facing its heading
//   /sandbox.html?scene=corridor&view=game:cartStand             the chase camera behind a figure at an anchor
//
// Parameters
//   view=<name>          long-bow long-aft long-stern-end sealed chalk knock wedge hero-door sign luggage cart cart-aside
//                        steam fire fire-open stairs tally lamps plan-bow plan-mid plan-aft  |  anchor:<name>  game:<name>
//   wedge=0..1           C-49's wedge worked loose          pull=1    pulled out          burst=1   C-49 slams open
//   thud=<strength>      something heavy bumps C-49 0.06 s before t       rattle=1   its handle tried just before t
//   cart=0..1            linen cart: 0 jammed .. 1 shouldered aside
//   steam=1              the jet on                          hose=0..1  fire hose (1 tangled)    fire=0..1  fire doors open
//   lit=0..8             emergency lamps still lit (they die from the bow)    flicker=0..1
//   shadow=<x>           shadow light near corridor x (default: the figure, else the camera)
//   hero=0|1             a stand-in hero (default 1 for game:* views, else 0)   fig=x,z,ry   place him yourself
//   crew=1               the steward with a lit lantern at pellStart (fill light sent to him)
//   tilt=<deg>           trim the room bow down (CORRIDOR.trimDeg.start is 5)   fog=0   no fog   noceiling=1
//   cam / look / fov     the sandbox's own fixed camera (overrides view)
// Named views are corridor-local (they tilt with the room); game:* views are pulled in by the colliders the way the
// chase camera is, so in the 1.6 m corridor a view across it (knockStand) ends up right behind the figure.

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { Corridor } from '../../world/corridor/Corridor.js';
import { CORRIDOR } from '../../config.js';

const A = CORRIDOR.anchors;
const VIEWS = {
  'long-bow': { pos: [7.3, 1.62, -0.1], look: [19, 1.25, 0], fov: 62 },
  'long-aft': { pos: [7.3, 1.62, -0.1], look: [-17, 1.25, 0], fov: 62 },
  'long-stern-end': { pos: [-8.5, 1.62, 0.1], look: [-18, 1.5, 0], fov: 60 },
  sealed: { pos: [16.2, 1.6, -0.4], look: [19, 1.2, 0.05], fov: 60 },
  chalk: { pos: [17.75, 1.55, -0.15], look: [19, 1.42, 0], fov: 55 },
  knock: { pos: [9.6, 1.45, -0.6], look: [10.8, 0.75, 0.8], fov: 60 },
  wedge: { pos: [10.45, 0.62, 0.05], look: [10.85, 0.02, 0.62], fov: 55 },
  'hero-door': { pos: [8.1, 1.6, -0.55], look: [5.1, 1.0, 0.6], fov: 62 },
  sign: { pos: [6.5, 1.45, 0.55], look: [6, 1.45, -0.8], fov: 55 },
  luggage: { pos: [4.8, 1.8, 0.35], look: [1.6, 0.0, -0.05], fov: 60 },
  cart: { pos: [-2.4, 1.75, -0.45], look: [-4.6, 0.45, 0.15], fov: 60 },
  'cart-aside': { pos: [-2.4, 1.75, -0.45], look: [-4.6, 0.45, 0.25], fov: 60, cart: 1 },
  steam: { pos: [-6.9, 1.5, 0.35], look: [-9, 1.1, -0.1], fov: 60, steam: 1 },
  fire: { pos: [-11.6, 1.55, 0.35], look: [-14, 1.0, -0.05], fov: 60 },
  'fire-open': { pos: [-11.6, 1.55, 0.35], look: [-14.4, 1.0, -0.05], fov: 60, fire: 1, hose: 0 },
  stairs: { pos: [-14.6, 1.6, -0.45], look: [-18.6, 1.75, 0.25], fov: 62, fire: 1, hose: 0 },
  tally: { pos: [-15.55, 1.45, -0.5], look: [-16.6, 1.3, 0.8], fov: 55, fire: 1, hose: 0 },
  lamps: { pos: [12, 1.62, 0.1], look: [-17, 1.4, 0], fov: 62, lit: 4 },
  'plan-bow': { pos: [12, 11, 0], look: [12, 0, 0.01], fov: 50, noceiling: true },
  'plan-mid': { pos: [0, 11, 0], look: [0, 0, 0.01], fov: 50, noceiling: true },
  'plan-aft': { pos: [-12, 11, 0], look: [-12, 0, 0.01], fov: 50, noceiling: true },
};

/** Chase camera 2.3 m behind and 0.6 m above the look-at point of a figure at (x, z) facing ry. */
function gameCamera(x, z, ry, back = 2.3) {
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  return { pos: [x - fx * back, 1.42 + 0.6, z - fz * back], look: [x + fx * 0.6, 1.2, z + fz * 0.6] };
}

function tryMakeSync(fn) {
  try {
    return fn();
  } catch (err) {
    console.warn('[corridor sandbox] optional module failed:', err && err.message);
    return null;
  }
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, 0, DEBUG.num('tilt', 0) * DEG);

  const corridor = new Corridor(game);
  room.add(corridor.group);
  const atm = corridor.atmosphere;
  scene.background = new THREE.Color(atm.background);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);

  // ---- view
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] || null;
  let fig = DEBUG.vec('fig');
  if (viewName.startsWith('anchor:') || viewName.startsWith('game:')) {
    const [kind, name] = viewName.split(':');
    const a = A[name] || A.start;
    const ry = a.ry ?? 0;
    if (kind === 'anchor') {
      view = { pos: [a.x, (a.y ?? 0) + 1.62, a.z ?? 0], look: [a.x + Math.sin(ry) * 4, (a.y ?? 0) + 1.3, (a.z ?? 0) + Math.cos(ry) * 4], fov: 62 };
    } else {
      fig = fig || [a.x, a.z ?? 0, ry];
      view = { ...gameCamera(a.x, a.z ?? 0, ry), fov: 58, chase: true };
    }
  }
  const pick = (key, def) => (DEBUG.params.has(key) ? DEBUG.num(key, def) : view?.[key] ?? def);
  if (DEBUG.flag('noceiling', false) || view?.noceiling) corridor.setCeilingVisible(false);

  // ---- set pieces
  const T = DEBUG.t;
  const pending = [];
  const kd = corridor.knockDoor;
  if (DEBUG.params.has('wedge')) kd.setWedge(DEBUG.num('wedge', 0));
  if (DEBUG.flag('pull', false)) kd.pullWedge();
  if (DEBUG.flag('burst', false)) pending.push({ at: 0.05, fn: () => kd.burstOpen() });
  if (DEBUG.params.has('thud')) pending.push({ at: Math.max(0, T - 0.06), fn: () => kd.thud(DEBUG.num('thud', 1)) });
  if (DEBUG.flag('rattle', false)) pending.push({ at: Math.max(0, T - 0.1), fn: () => kd.rattle(1) });
  corridor.cart.setPush(pick('cart', 0));
  corridor.fireDoor.setHose(pick('hose', 1));
  corridor.fireDoor.setOpen(pick('fire', 0));
  corridor.steam.setOn(pick('steam', 0) > 0);
  corridor.lights.setLit(pick('lit', CORRIDOR.lamps.length));
  corridor.lights.setFlicker(pick('flicker', 0));

  // ---- stand-in figures (the level owns the real ones)
  const figures = [];
  let crewLight = null;
  const wantHero = DEBUG.flag('hero', !!fig);
  const wantCrew = DEBUG.flag('crew', false);
  if (wantHero || wantCrew) {
    const mod = await import('../../characters/Humanoid.js').catch((err) => {
      console.warn('[corridor sandbox] Humanoid unavailable:', err && err.message);
      return null;
    });
    const place = (preset, x, z, ry) => {
      if (!mod) return null;
      const h = tryMakeSync(() => new mod.Humanoid({ preset }));
      if (!h) return null;
      h.group.position.set(x, 0, z);
      h.group.rotation.y = ry;
      room.add(h.group);
      figures.push(h);
      return h;
    };
    if (wantHero) {
      const f = fig || [A.start.x, A.start.z, A.start.ry];
      place('hero', f[0], f[1], f[2]);
    }
    if (wantCrew) {
      const p = A.pellStart;
      const crew = place('crew', p.x, p.z, p.ry);
      // his lantern: a small warm light and a glowing glass (the level builds the real one)
      crewLight = new THREE.PointLight(0xffb060, 2.2, 6, 2);
      crewLight.position.set(p.x - 0.35, 0.95, p.z + 0.25);
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.1, 0.6) }));
      glass.position.copy(crewLight.position);
      room.add(crewLight, glass);
      crewLight.userData.glass = glass;
      if (crew) corridor.lights.setFillNear(p.x);
    }
  }
  const shadowX = DEBUG.params.has('shadow') ? DEBUG.num('shadow', 0) : fig ? fig[0] : view ? view.pos[0] : A.start.x;
  corridor.lights.setShadowNear(shadowX);

  game.setBloom({ strength: 0.5, radius: 0.55, threshold: 0.78 });

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.05, 200);
    if (view.chase) {
      // like the real chase camera: pulled in where a wall or the ceiling would be in the way
      const look = new THREE.Vector3(...view.look);
      const want = new THREE.Vector3(...view.pos);
      const dir = want.clone().sub(look);
      const dist = dir.length();
      dir.normalize();
      const d = corridor.collision.cameraDistance(look, dir, dist, 0.18);
      view.pos = look.clone().addScaledVector(dir, d).toArray();
    }
    // views are corridor-local: they tilt with the room
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(room.matrixWorld);
    camera.lookAt(lk);
  }

  return {
    scene,
    camera,
    view: { position: [A.start.x - 2.2, 1.9, -0.2], target: [A.start.x + 3, 1.2, 0], fov: 60 },
    update(dt, t) {
      for (const p of pending) {
        if (!p.done && t >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      corridor.update(dt, t);
      for (const f of figures) f.update(dt);
    },
    dispose() {
      for (const f of figures) f.dispose();
      if (crewLight) {
        crewLight.userData.glass.geometry.dispose();
        crewLight.userData.glass.material.dispose();
      }
      corridor.dispose();
    },
    api: { corridor, room, scene, figures },
  };
}
