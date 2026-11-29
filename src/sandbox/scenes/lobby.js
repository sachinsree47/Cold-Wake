// Sandbox scene for world/lobby: Part 3's set, "The Lift Shaft" (the B deck lobby and the lift well behind it), with
// stand-in figures, the boy's torch, the parrot and the fire axe where a beat needs them.
//
//   /sandbox.html?scene=lobby                              orbit camera over the lobby
//   /sandbox.html?scene=lobby&view=cut-c&freeze=1          a named view (see VIEWS): camera, toggles, figures, torch
//   /sandbox.html?scene=lobby&view=anchor:axeStand         eye height at an anchor, facing its heading
//
// Views (one per beat): overview plan shut-beam lock axecase axecase-broken gate-open cut-top cut-b cut-c cut-pit
//   hold-good hold-bad climb pour pour-cut pulse pulse-cut roof hatch brake ride-low ride-pass ride-high jam rope
//   rope-part crash crash-cut exit-leak burst flooded props
// Toggles (a view sets some; the URL wins):
//   y=<car floor>  gate=0..1  hatch=0..1  brakehits=0..3  lockhits=0..2  water=<well water y>  pour=0..1  top=0..1
//   pulse=<strength> (fired pulseage s before t, default 0.55)    jam=1 (jamage 0.15)    fray=0..1    part=1 (partage 0.5)
//   crash=1 (crashage 0.7)   shudder=<s>   breakhold=<id> (breakage 0.35)   axecase=1 (broken)
//   leak=0..1  bolt=0..1  exit=0..1  burst=1 (burstage 0.45)  flood=<y>  well=<stairwell y>  lamp=0..1  flicker=0..1
//   welllamp=0..1  noceiling=1  fog=0  shadows=0  t=<seconds>  bright=<k> (a flat fill to inspect geometry)
//   torch=car|up|hand|hold|none   tpos=x,y,z  taim=x,y,z  tint=<candela>  tangle=<radians>   (the level owns the real one)
//   torch2=x,y,z  t2aim=x,y,z     a second torch (the hero's)
//   hero=x,y,z,ry  hclip=<clip>   boy=x,y,z,ry (or boy=car: in the car)  bclip=<clip>
//   parrot=x,y,z  (hanging from that point)   axe=x,y,z,ry
//   cam / look / fov             the sandbox's own fixed camera (overrides view)
// Everything is lobby-local (it tilts with the room: tilt=<deg>).

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { Lobby } from '../../world/lobby/Lobby.js';
import { Parrot } from '../../world/props/Parrot.js';
import { FireAxe } from '../../world/props/FireAxe.js';
import { LIFT, LADDER } from '../../world/lobby/layout.js';
import { LOBBY } from '../../config.js';

const A = LOBBY.anchors;
const V = LOBBY.shaft.view;
const cut = (y, extra = {}) => ({ pos: [V.x, y, V.z], look: [LOBBY.shaft.x0, y, V.z], fov: 40, ...extra });
const ROOF = (y) => y + LIFT.roofTop; // the roof's top for a car floor y
const stuck = -LOBBY.lift.stuckBelow;

const VIEWS = {
  overview: { pos: [3.7, 2.25, -2.6], look: [-1.2, 0.6, 1.0], fov: 70, torch: 'none' },
  plan: { pos: [0.3, 11, 0.4], look: [0.3, 0, 0.41], fov: 52, noceiling: 1, torch: 'none' },
  // 1. the dark lobby; through the shut gate, far below, the boy's torch and the sea pouring on to the car
  'shut-gate': { pos: [-0.2, 1.55, 0.9], look: [0.6, 0.75, 3.2], fov: 60, torch: 'up', pour: 1, t: 1.6, boy: 'car' },
  'shut-beam': { pos: [0.7, 1.7, 2.84], look: [0.62, -3.0, 3.95], fov: 75, torch: 'up', pour: 1, t: 1.6, boy: 'car', bclip: 'idle' },
  lock: { pos: [0.85, 1.32, 2.45], look: [1.25, 1.08, 2.95], fov: 50, torch: 'hand', tpos: [0.6, 1.4, 2.0], taim: [1.25, 1.1, 2.95], tint: 8 },
  // 2. the fire-axe case; broken
  axecase: { pos: [-0.25, 1.5, -1.7], look: [-0.6, 1.25, -3.0], fov: 56, torch: 'hand', tpos: [-0.2, 1.5, -1.6], taim: [-0.6, 1.25, -3], tint: 9 },
  'axecase-broken': { pos: [-0.25, 1.5, -1.7], look: [-0.6, 1.0, -3.0], fov: 56, torch: 'hand', tpos: [-0.2, 1.5, -1.6], taim: [-0.6, 1.1, -3], tint: 9, axecase: 1, t: 0.25 },
  'gate-open': { pos: [0.3, 1.7, 1.45], look: [0.95, -1.4, 4.2], fov: 62, gate: 1, lockhits: 2, torch: 'up', pour: 1, t: 1.4, boy: 'car' },
  // the cut-away at four heights
  'cut-top': cut(4.6, { torch: 'up', pour: 1, t: 1.4 }),
  'cut-b': cut(1.0, { torch: 'up', pour: 1, gate: 1, t: 1.4 }),
  'cut-c': cut(-2.2, { torch: 'up', pour: 1, t: 1.4, boy: 'car' }),
  'cut-pit': cut(-6.0, { torch: 'up', pour: 1, t: 1.4, boy: 'car' }),
  // 3. the climb: a sound hold and a rotten one under a light; the hero on the ladder, seen from the cut-away
  'hold-good': { pos: [1.16, 1.05, 3.1], look: [1.64, 0.9, 3.35], fov: 45, torch: 'hold', taim: [1.64, 0.9, 3.35], pour: 1 },
  'hold-bad': { pos: [1.16, 0.75, 3.1], look: [1.64, 0.6, 3.35], fov: 45, torch: 'hold', taim: [1.64, 0.6, 3.35], pour: 1 },
  'hold-dark': { pos: [1.16, 0.75, 3.1], look: [1.64, 0.6, 3.35], fov: 45, torch: 'none', pour: 1 },
  climb: cut(-1.0, { torch: 'up', pour: 1, t: 1.4, hero: [LADDER.x - 0.26, -1.95, LADDER.z, Math.PI / 2], hclip: 'idle', boy: 'car', gate: 1 }),
  pour: { pos: [1.5, -0.6, 3.3], look: [0.55, -3.0, 4.0], fov: 64, torch: 'up', pour: 1, t: 1.6, boy: 'car', torch2: [1.45, -0.3, 3.25], t2aim: [0.6, -2.8, 3.8] },
  'pour-cut': cut(-2.8, { fov: 50, torch: 'up', pour: 1, t: 1.6 }),
  pulse: { pos: [1.42, 0.5, 3.4], look: [0.75, -2.5, 3.75], fov: 64, torch: 'up', pour: 1, pulse: 1, t: 2.0, boy: 'car', torch2: [1.45, -0.3, 3.25], t2aim: [0.6, -2.8, 3.8] },
  'pulse-cut': cut(-2.4, { fov: 54, torch: 'up', pour: 1, pulse: 1, t: 2.0, hero: [LADDER.x - 0.26, -2.0, LADDER.z, Math.PI / 2] }),
  // 4. on the roof: the hatch thrown back, the boy below; 5. the brake
  roof: { pos: [1.55, ROOF(stuck) + 1.7, 4.55], look: [0.45, ROOF(stuck), 3.55], fov: 62, torch: 'up', pour: 1, hatch: 1, t: 1.4, boy: 'car', hero: [0.62, ROOF(stuck), 3.95, Math.PI], hclip: 'crouch' },
  hatch: { pos: [0.95, ROOF(stuck) + 0.9, 3.7], look: [0.6, ROOF(stuck) - 0.6, 3.35], fov: 58, torch: 'up', pour: 1, hatch: 1, t: 1.4, boy: 'car' },
  brake: { pos: [0.2, ROOF(stuck) + 0.95, 3.82], look: [1.42, ROOF(stuck) + 0.28, 3.7], fov: 50, torch: 'hand', tpos: [0.45, ROOF(stuck) + 1.25, 3.5], taim: [1.42, ROOF(stuck) + 0.3, 3.7], tint: 10, t: 1.2, brakehits: 2, boy: 'car' },
  // 6. the ride: three heights, the counterweight passing; the jam; the rope
  'ride-low': cut(ROOF(-4.0) - 0.4, { fov: 46, y: -4.0, brakehits: 3, pour: 1, torch: 'roof', t: 1.2, hero: [0.6, ROOF(-4.0), 3.95, Math.PI], hclip: 'crouch', boy: [0.6, ROOF(-4.0), 3.45, 0], bclip: 'crouch' }),
  'ride-pass': cut(ROOF(-2.35) - 0.9, { fov: 50, y: -2.35, brakehits: 3, pour: 1, torch: 'roof', t: 1.2, hero: [0.6, ROOF(-2.35), 3.95, Math.PI], hclip: 'crouch', boy: [0.6, ROOF(-2.35), 3.45, 0], bclip: 'crouch' }),
  'ride-high': cut(ROOF(-0.6) - 0.4, { fov: 46, y: -0.6, brakehits: 3, pour: 1, gate: 1, lockhits: 2, torch: 'roof', t: 1.2, hero: [0.6, ROOF(-0.6), 3.95, Math.PI], hclip: 'crouch', boy: [0.6, ROOF(-0.6), 3.45, 0], bclip: 'crouch' }),
  jam: cut(ROOF(0.9) + 0.3, { fov: 46, y: 0.9, brakehits: 3, jam: 1, top: 1, pour: 1, gate: 1, torch: 'roof', t: 1.0, hero: [0.6, ROOF(0.9), 3.95, Math.PI], hclip: 'crouch', boy: [0.6, ROOF(0.9), 3.45, 0], bclip: 'crouch' }),
  rope: { pos: [0.1, ROOF(0.9) + 0.5, 3.25], look: [0.62, ROOF(0.9) + 2.0, 3.72], fov: 58, y: 0.9, brakehits: 3, fray: 0.8, top: 1, gate: 1, torch: 'hand', tpos: [0.3, ROOF(0.9) + 0.6, 3.4], taim: [0.6, ROOF(0.9) + 1.9, 3.7], tint: 14, t: 1.0 },
  'rope-part': cut(ROOF(0.9) + 0.6, { fov: 46, y: 0.9, brakehits: 3, part: 1, top: 1, gate: 1, torch: 'roof', t: 1.0 }),
  // 7. the fall and the crash
  crash: { pos: [0.6, 1.45, 0.4], look: [0.6, 1.0, 3.6], fov: 62, y: -6.6, part: 1, partage: 3, brakehits: 3, gate: 1, lockhits: 2, crash: 1, crashage: 0.75, torch: 'hand', tpos: [-0.7, 1.9, 0.9], taim: [0.6, 0.8, 3.4], tint: 18, t: 3.5, hero: [0.25, 0, 1.35, Math.PI], boy: [0.95, 0, 1.15, Math.PI] },
  'crash-cut': cut(-2.0, { y: -6.6, part: 1, partage: 3, brakehits: 3, gate: 1, crash: 1, crashage: 0.55, torch: 'up', t: 3.4 }),
  // 8. the doors to the staircase: leaking; the burst; the flooded lobby
  'exit-leak': { pos: [1.0, 1.5, -0.7], look: [4.0, 1.15, 0.05], fov: 60, leak: 1, torch: 'hand', tpos: [1.4, 1.75, -1.2], taim: [4.0, 0.9, 0.2], tint: 12, t: 1.5 },
  burst: { pos: [-0.6, 1.55, -0.75], look: [3.8, 0.8, 0.25], fov: 64, leak: 1, burst: 1, burstage: 0.42, torch: 'hand', tpos: [0.2, 1.6, 0.2], taim: [3.5, 0.8, 0.2], tint: 16, t: 1.4, hero: [1.9, 0, 0.2, Math.PI / 2], hclip: 'brace', boy: [1.85, 0, 0.8, Math.PI / 2], bclip: 'flinch' },
  flooded: { pos: [-1.2, 1.7, -1.6], look: [3.5, 0.6, 0.6], fov: 66, exit: 1, bolt: 1, flood: 1.0, torch: 'hand', tpos: [0.0, 1.6, -0.5], taim: [3.0, 0.9, 0.3], tint: 16, t: 1.0, hero: [1.0, 0, 0.2, Math.PI / 2], hclip: 'wadeIdle' },
  props: { pos: [-1.0, 1.4, 0.9], look: [-1.0, 1.15, 0.0], fov: 46, torch: 'hand', tpos: [-0.4, 1.8, 0.8], taim: [-1.0, 1.1, 0], tint: 6, parrot: [-1.25, 1.45, 0], axe: [-0.7, 0.9, 0, -0.5], t: 1 },
};

function gameCamera(x, z, ry, back = 2.3) {
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  return { pos: [x - fx * back, 1.42 + 0.6, z - fz * back], look: [x + fx * 0.6, 1.2, z + fz * 0.6] };
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, 0, DEBUG.num('tilt', 0) * DEG);

  const lobby = new Lobby(game);
  room.add(lobby.group);
  const atm = lobby.atmosphere;
  scene.background = new THREE.Color(atm.background);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);

  // ---- view
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  if (viewName.startsWith('anchor:') || viewName.startsWith('game:')) {
    const [kind, name] = viewName.split(':');
    const a = A[name] || A.start;
    const ry = a.ry ?? 0;
    view = kind === 'anchor' ? { pos: [a.x, 1.62, a.z], look: [a.x + Math.sin(ry) * 4, 1.3, a.z + Math.cos(ry) * 4], fov: 62 } : { ...gameCamera(a.x, a.z, ry), fov: 58 };
  }
  const has = (k) => DEBUG.params.has(k);
  const pick = (k, def) => (has(k) ? DEBUG.num(k, def) : view?.[k] ?? def);
  const vec = (k, def) => (has(k) ? DEBUG.vec(k, def) : view?.[k] ?? def);
  const str = (k, def) => (has(k) ? DEBUG.str(k, def) : view?.[k] ?? def);
  if (DEBUG.flag('noceiling', false) || view?.noceiling) lobby.setCeilingVisible(false);

  // ---- set pieces
  const lift = lobby.lift;
  const sh = lobby.shaft;
  const ex = lobby.exit;
  lift.setY(pick('y', stuck));
  lift.setGate(pick('gate', 0));
  lift.hatch.setOpen(pick('hatch', 0));
  for (let i = 0; i < pick('brakehits', 0); i++) lift.brake.hit();
  for (let i = 0; i < pick('lockhits', 0); i++) lift.lock.hit();
  sh.setWater(pick('water', LOBBY.shaft.water));
  sh.pour.setFlow(pick('pour', 0));
  sh.topPour.setFlow(pick('top', 0));
  lift.rope.fray(pick('fray', 0));
  ex.setLeak(pick('leak', 0));
  ex.bolt.setDrawn(pick('bolt', 0));
  ex.setOpen(pick('exit', 0));
  lobby.flood.setLevel(pick('flood', 0));
  lobby.stairwell.setWater(pick('well', -1.2));
  lobby.lights.setEmergency(pick('lamp', 1));
  lobby.lights.setFlicker(pick('flicker', 0));
  lobby.lights.setWell(pick('welllamp', 1));

  // events fired at a set age before the still's time t
  const T = has('t') ? DEBUG.t : view?.t ?? 0;
  const pending = [];
  const at = (age, fn) => pending.push({ at: Math.max(0, T - age), fn });
  if (pick('pulse', 0) > 0) at(pick('pulseage', 0.55), () => sh.pour.pulse(pick('pulse', 1)));
  if (pick('jam', 0) > 0) at(pick('jamage', 0.15), () => lift.jam());
  if (pick('part', 0) > 0) at(pick('partage', 0.5), () => lift.rope.part());
  if (pick('crash', 0) > 0) at(pick('crashage', 0.7), () => lift.crash());
  if (pick('shudder', 0) > 0) at(0.2, () => lift.shudder(pick('shudder', 1)));
  if (pick('axecase', 0) > 0) at(0.2, () => lobby.axeCase.break());
  if (pick('burst', 0) > 0) at(pick('burstage', 0.45), () => ex.burst());
  if (str('breakhold', '')) at(pick('breakage', 0.35), () => sh.breakHold(str('breakhold', '')));

  // ---- the torch (the level owns the real one: a shadow-casting SpotLight it moves every frame)
  const torches = [];
  const addTorch = (pos, aim, intensity, angle) => {
    const L = new THREE.SpotLight(0xfff0d0, intensity, 18, angle, 0.45, 2);
    L.position.fromArray(pos);
    L.target.position.fromArray(aim);
    if (DEBUG.flag('shadows', true) && game.quality?.shadows !== false) {
      L.castShadow = true;
      L.shadow.mapSize.set(1024, 1024);
      L.shadow.camera.near = 0.05;
      L.shadow.camera.far = 18;
      L.shadow.bias = -0.0004;
      L.shadow.normalBias = 0.002;
    }
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.2, 1.0) }));
    lens.position.fromArray(pos);
    L.userData.lens = lens;
    room.add(L, L.target, lens);
    torches.push(L);
    return L;
  };
  const kind = str('torch', 'none');
  const cp = lift.cage.position;
  const presets = {
    // the boy in the car: shining out through the back of the lattice and up the gap behind the car
    up: { pos: [cp.x - 0.15, cp.y + 1.5, cp.z + 0.5], aim: [cp.x - 0.3, cp.y + 9, cp.z + 2.4], i: 30, a: 0.5 },
    car: { pos: [cp.x - 0.1, cp.y + 1.45, cp.z + 0.05], aim: [cp.x - 0.6, cp.y + 1.2, cp.z - 2.4], i: 46, a: 0.42 },
    roof: { pos: [cp.x - 0.15, cp.y + LIFT.roofTop + 1.0, cp.z - 0.3], aim: [cp.x - 0.25, cp.y + LIFT.roofTop + 6, cp.z + 0.7], i: 25, a: 0.6 },
    hand: { pos: [-0.45, 1.15, -1.75], aim: [0.6, 0.5, 3.2], i: 17, a: 0.42 },
    hold: { pos: [1.2, 1.25, 3.16], aim: [1.64, 0.6, 3.35], i: 9, a: 0.38 },
  };
  if (kind !== 'none' && kind !== '0' && presets[kind]) {
    const pr = presets[kind];
    addTorch(vec('tpos', pr.pos), vec('taim', pr.aim), pick('tint', pr.i), pick('tangle', pr.a));
  }
  const t2 = vec('torch2', null);
  if (t2) addTorch(t2, vec('t2aim', [0, 0, 3]), pick('t2int', 7), 0.42);

  // ---- stand-in figures
  const figures = [];
  const mod = await import('../../characters/Humanoid.js').catch(() => null);
  const figure = async (preset, place, clip) => {
    if (!mod || !place) return;
    try {
      const h = new mod.Humanoid({ preset });
      if (place === 'car') {
        lift.cage.add(h.group);
        h.group.position.set(-0.15, 0, 0.25);
        h.group.rotation.y = Math.PI;
      } else {
        h.group.position.set(place[0], place[1], place[2]);
        h.group.rotation.y = place[3] ?? 0;
        room.add(h.group);
      }
      if (clip && h.clips.includes(clip)) h.play(clip, { fade: 0 });
      figures.push(h);
    } catch (err) {
      console.warn('[lobby sandbox] Humanoid unavailable:', err && err.message);
    }
  };
  const fpos = (k) => {
    if (has(k)) {
      const s = DEBUG.str(k, '');
      if (s === 'car') return 'car';
      const p = s.split(',').map(Number);
      return p.length >= 3 && p.every(Number.isFinite) ? p : null;
    }
    return view?.[k] ?? null;
  };
  await figure('hero', fpos('hero'), str('hclip', 'idle'));
  await figure('boy', fpos('boy'), str('bclip', 'idle'));

  // ---- the props
  let parrot = null;
  let axe = null;
  const pp = vec('parrot', null);
  if (pp) {
    parrot = new Parrot();
    parrot.group.position.fromArray(pp);
    room.add(parrot.group);
    scene.add(parrot.flight);
  }
  const ap = vec('axe', null);
  if (ap) {
    axe = new FireAxe();
    axe.group.position.set(ap[0], ap[1], ap[2]);
    axe.group.rotation.y = ap[3] ?? 0;
    room.add(axe.group);
  }

  // bright=<k>: a flat white fill to inspect the geometry (not a look)
  if (pick('bright', 0) > 0) room.add(new THREE.AmbientLight(0xffffff, pick('bright', 1)));
  game.setBloom({ strength: 0.55, radius: 0.55, threshold: 0.75 });

  const step = (dt, t) => {
    for (const p of pending) {
      if (!p.done && t >= p.at) {
        p.done = true;
        p.fn();
      }
    }
    lobby.update(dt, t);
    for (const f of figures) f.update(dt);
    if (parrot) {
      parrot.setTalk(0.5 + 0.5 * Math.sin(t * 2));
      parrot.update(dt, t);
    }
  };
  // a view's own time (the URL's t is run by the sandbox itself)
  let clock = 0;
  if (!has('t') && T > 0) {
    for (let i = 0; i < Math.round(T * 60); i++) {
      clock += 1 / 60;
      step(1 / 60, clock);
    }
  }

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.03, 200);
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(room.matrixWorld);
    camera.lookAt(lk);
  }

  return {
    scene,
    camera,
    view: { position: [3.2, 2.2, -2.4], target: [-0.5, 0.8, 0.8], fov: 66 },
    update(dt, t) {
      step(dt, has('t') ? t : clock + t);
    },
    dispose() {
      for (const f of figures) f.dispose();
      for (const L of torches) {
        L.userData.lens.geometry.dispose();
        L.userData.lens.material.dispose();
        L.dispose();
      }
      parrot?.dispose();
      axe?.dispose();
      lobby.dispose();
    },
    api: { lobby, room, scene, figures, torches, parrot, axe },
  };
}
