// Sandbox scene for world/stair: Part 4's set, the grand staircase with the sea pouring down it ("The Waterfall").
//
//   /sandbox.html?scene=stair                                     orbit camera from the hall floor
//   /sandbox.html?scene=stair&view=foot&t=2&freeze=1              named camera (see VIEWS below)
//   /sandbox.html?scene=stair&view=anchor:landing                 eye height at an anchor, facing its heading
//   /sandbox.html?scene=stair&view=game:top                       the chase camera behind a figure at an anchor
//
// Views, one per beat of the part (stair-local, they tilt with the room):
//   wade doors floaters foot flight1 catch landing lip gap-back swing swing-wide fall vista dome-hole exit
//   (and the older whole landing-up landing-down top-down side side-wide dome chand-landing top debris pool)
//
// Parameters
//   pool=<y>             the pool level (default STAIRCASE.pool.start, 0.95; the set must look right 0.9 .. 4.2)
//   flow=0..1            the steady flow down the stairs (default 1)
//   surge=<strength>     a surge enters at the top at surgeat=<s> (default 0) · surgex=<x> start its front at x
//                        instead · every=<s> a surge every N seconds · speed2=<m/s> water.surgeSpeed
//   splash=x,z,k         a splash at t
//   current=x,z          floaters.current (m/s)
//   push=x,z,r,vx,vz     a body shoving through the floaters from pushat=<s> (default 0) for pushfor=<s> (default 1.5):
//                        it moves at (vx, vz) from (x, z), pushing every frame
//   broken=1             flight2.setBroken(true) at once · break=1  flight2.break() at breakat=<s> (default 0.3)
//   angle=<deg>          the swinger driven to this angle (+ toward the bow); angle=catch / land use STAIRCASE.swing
//   free=1               the swinger released (drive(false)) at freeat=<s>, swinging on from where it was
//   slip=<k>             swinger.slip(k) at slipat=<s> (default 0.2)
//   fall=1               swinger.fall() at fallat=<s> (default 0.2)
//   hang=1               a stand-in figure (and the boy on his back) hanging from the swinger's grip ring
//   rocket=1             vista.rocket() at rocketat=<s> (default 0)
//   sparks=0..1          passage.setSparks (default 1) · exit=0..1 the doors to A deck
//   power=0..1  flicker=0..1  swing=<strength> (at t = 0)
//   debris=1             a chair, a trunk and a trolley on the stairs (debrisx=x0,x1,x2) · sideboard=<x> a sideboard on
//                        the second flight at x (doors swinging)
//   marker=<x>           a figure-high (1.78 m) marker post on the centre line at x, standing on the tread
//   hero=0|1  fig=x,z,ry a stand-in hero (default for game:* views) standing on the stairs at x
//   tilt=<deg>           trim the room bow down (STAIRCASE.trimDeg is 2)  list=<deg>   fog=0   no fog
//   cam / look / fov     the sandbox's own fixed camera (overrides view)

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { GrandStair } from '../../world/stair/GrandStair.js';
import { STAIR, stairHeightAt, stairSlopeAt, onFlight } from '../../world/stair/profile.js';
import { STAIRCASE } from '../../config.js';

const VIEWS = {
  // ---- the beats
  wade: { pos: [-3.85, 1.72, -0.75], look: [3.5, 2.3, 0.45], fov: 66 },
  doors: { pos: [-0.9, 1.75, 1.55], look: [-4.2, 1.05, -0.35], fov: 66 },
  floaters: { pos: [0.4, 3.3, -2.05], look: [-2.4, 0.7, 0.35], fov: 64 },
  foot: { pos: [-3.3, 1.75, 0.6], look: [6, 3.1, 0], fov: 64 },
  flight1: { pos: [0.5, 2.55, -1.2], look: [5.0, 2.7, 0.6], fov: 66 },
  catch: { pos: [3.7, 3.55, -1.0], look: [1.6, 1.3, 1.2], fov: 66 },
  landing: { pos: [3.75, 3.85, -0.9], look: [9.4, 3.9, 0.25], fov: 66 },
  lip: { pos: [5.95, 4.35, -0.75], look: [7.7, 2.35, 0.25], fov: 70 },
  'gap-back': { pos: [9.75, 5.75, 1.3], look: [7.0, 2.3, -0.35], fov: 66 },
  swing: { pos: [4.6, 4.9, -2.3], look: [8.1, 4.8, 0.7], fov: 72 },
  'swing-wide': { pos: [3.9, 4.4, -2.35], look: [8.6, 5.3, 0.9], fov: 84 },
  fall: { pos: [9.9, 5.85, -1.35], look: [7.3, 2.6, 0.35], fov: 68 },
  vista: { pos: [10.7, STAIR.topY + 1.45, 1.42], look: [11.25, STAIR.topY + 1.6, 6.0], fov: 62 },
  'dome-hole': { pos: [6.4, 3.1, -0.5], look: [5.5, 8.2, 1.0], fov: 66 },
  exit: { pos: [11.0, 5.55, -0.3], look: [16.0, 3.45, 0.15], fov: 60 },
  // ---- older views
  whole: { pos: [-3.85, 2.3, -1.9], look: [6.5, 3.4, 0.4], fov: 70 },
  'landing-up': { pos: [3.9, 3.7, -0.7], look: [11.5, 4.9, 0.1], fov: 66 },
  'landing-down': { pos: [5.4, 3.75, 0.5], look: [-2.5, 0.4, -0.2], fov: 66 },
  'top-down': { pos: [11.5, 5.85, -1.35], look: [2.5, 1.2, 0.3], fov: 64 },
  side: { pos: [-1.6, 1.3, -2.35], look: [2.2, 1.25, 0.7], fov: 66 },
  'side-wide': { pos: [0.4, 2.6, -2.42], look: [3.2, 1.2, 1.4], fov: 80 },
  dome: { pos: [3.4, 3.4, -1.2], look: [4.6, 9.0, 0.1], fov: 78 },
  'chand-landing': { pos: [1.4, 3.9, -1.5], look: [4.6, 5.9, 0], fov: 62 },
  top: { pos: [7.9, 5.75, -1.45], look: [12, 5.2, 0.35], fov: 66 },
  debris: { pos: [-0.6, 3.0, -1.5], look: [5.0, 2.4, 0.4], fov: 66 },
  pool: { pos: [-3.7, 2.4, 1.6], look: [2.5, 0.6, -0.4], fov: 66 },
};

/** Chase camera 2.3 m behind and 0.6 m above the look-at point of a figure at (x, z) facing ry, on the stairs. */
function gameCamera(x, z, ry, back = 2.3) {
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  const y = stairHeightAt(x);
  const by = stairHeightAt(x - fx * back);
  return { pos: [x - fx * back, Math.max(y, by) + 2.0, z - fz * back], look: [x + fx * 0.6, y + 1.2, z + fz * 0.6] };
}

/** A plain stand-in figure that hangs by both hands from a ring (and a smaller one riding on its back). */
function hangingFigure(mat) {
  const g = new THREE.Group();
  const parts = {};
  const limb = (r, len) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, len, 8).translate(0, -len / 2, 0), mat);
    m.castShadow = true;
    return m;
  };
  // in the figure's frame: the hands at the origin, the body hanging along -y, facing +x (the bow)
  for (const s of [-1, 1]) {
    const arm = limb(0.045, 0.62);
    arm.position.set(0, 0, s * 0.08);
    arm.rotation.x = s * 0.18;
    g.add(arm);
  }
  const torso = limb(0.16, 0.62);
  torso.position.set(0, -0.56, 0);
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat);
  head.position.set(0.02, -0.42, 0);
  g.add(head);
  parts.thighs = [];
  parts.shins = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0, -1.16, s * 0.1);
    const thigh = limb(0.075, 0.45);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    knee.add(limb(0.06, 0.47));
    hip.add(knee);
    g.add(hip);
    parts.thighs.push(hip);
    parts.shins.push(knee);
  }
  // the boy on his back (behind = -x), arms round his neck
  const boy = new THREE.Group();
  const bt = limb(0.11, 0.46);
  bt.position.set(0, 0, 0);
  boy.add(bt);
  const bh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), mat);
  bh.position.set(0, 0.1, 0);
  boy.add(bh);
  for (const s of [-1, 1]) {
    const leg = limb(0.05, 0.5);
    leg.position.set(0, -0.44, s * 0.08);
    leg.rotation.z = -0.6;
    boy.add(leg);
  }
  boy.position.set(-0.2, -0.58, 0);
  g.add(boy);
  return { group: g, parts };
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, DEBUG.num('list', 0) * DEG, DEBUG.num('tilt', 0) * DEG);

  const stair = new GrandStair(game);
  room.add(stair.group);
  const atm = stair.atmosphere;
  scene.background = new THREE.Color(atm.background);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);

  // ---- view
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  let fig = DEBUG.vec('fig');
  if (viewName.startsWith('anchor:') || viewName.startsWith('game:')) {
    const [kind, name] = viewName.split(':');
    const o = stair.anchors[name] || stair.anchors.start;
    const a = { x: o.position.x, y: o.position.y, z: o.position.z, ry: o.rotation.y };
    if (kind === 'anchor') {
      view = { pos: [a.x, a.y + 1.62, a.z], look: [a.x + Math.sin(a.ry) * 4, a.y + 1.3 + (stairHeightAt(a.x + Math.sin(a.ry) * 4) - a.y) * 0.8, a.z + Math.cos(a.ry) * 4], fov: 64 };
    } else {
      fig = fig || [a.x, a.z, a.ry];
      view = { ...gameCamera(a.x, a.z, a.ry), fov: 58, chase: true };
    }
  }

  // ---- set state
  const T = DEBUG.t;
  const pending = [];
  const at = (s, fn) => pending.push({ at: s, fn });
  const w = stair.water;
  w.setFlow(DEBUG.num('flow', 1));
  if (DEBUG.params.has('speed2')) w.surgeSpeed = DEBUG.num('speed2', 5);
  stair.pool.setLevel(DEBUG.num('pool', STAIRCASE.pool?.start ?? 0.95));
  if (DEBUG.params.has('surge')) {
    const s = DEBUG.num('surge', 1);
    if (DEBUG.params.has('surgex')) at(Math.max(0, T - 0.8), () => w.surge(s, DEBUG.num('surgex', 9) + (T >= 0.8 ? 0.8 : T) * w.surgeSpeed));
    else at(DEBUG.num('surgeat', 0), () => w.surge(s));
  }
  const every = DEBUG.num('every', 0);
  if (DEBUG.params.has('splash')) {
    const p = (DEBUG.str('splash') || '').split(',').map(parseFloat);
    if (p.length >= 2 && p.every(Number.isFinite)) at(Math.max(0, T - 0.15), () => w.splash(p[0], p[1], p[2] ?? 1));
  }
  const fl = stair.floaters;
  const cur = DEBUG.vec('current');
  if (cur) {
    fl.current.x = cur[0];
    fl.current.z = cur[1] ?? 0;
  }
  let pusher = null;
  if (DEBUG.params.has('push')) {
    const p = (DEBUG.str('push') || '').split(',').map(parseFloat);
    if (p.length >= 5 && p.every(Number.isFinite)) pusher = { x: p[0], z: p[1], r: p[2], vx: p[3], vz: p[4], at: DEBUG.num('pushat', 0), dur: DEBUG.num('pushfor', 1.5) };
  }
  const f2 = stair.flight2;
  if (DEBUG.flag('broken', false)) f2.setBroken(true);
  if (DEBUG.flag('break', false)) at(DEBUG.num('breakat', 0.3), () => f2.break());
  const ch = stair.chandeliers;
  const sw = ch.swinger;
  ch.setPower(DEBUG.num('power', 1));
  ch.setFlicker(DEBUG.num('flicker', 0));
  if (DEBUG.params.has('swing')) at(0, () => ch.swing(DEBUG.num('swing', 1)));
  if (DEBUG.params.has('angle')) {
    const a = DEBUG.str('angle');
    const deg = a === 'catch' ? STAIRCASE.swing.catchDeg : a === 'land' ? STAIRCASE.swing.landDeg : parseFloat(a);
    sw.drive(true);
    sw.setAngle(deg * DEG);
  }
  if (DEBUG.flag('free', false)) at(DEBUG.num('freeat', 0.2), () => sw.drive(false));
  if (DEBUG.params.has('slip')) at(DEBUG.num('slipat', 0.2), () => sw.slip(DEBUG.num('slip', 1)));
  if (DEBUG.flag('fall', false)) at(DEBUG.num('fallat', 0.2), () => sw.fall());
  if (DEBUG.flag('rocket', false)) at(DEBUG.num('rocketat', 0), () => stair.vista.rocket());
  stair.passage.setSparks(DEBUG.num('sparks', 1));
  stair.exit.setOpen(DEBUG.num('exit', 0));

  // debris on the stairs: placed lying on the treads in the three lanes
  if (DEBUG.flag('debris', false)) {
    const xs = (DEBUG.str('debrisx') || '1.25,6.65,3.0').split(',').map(parseFloat);
    const kinds = ['chair', 'trunk', 'trolley'];
    const lanes = STAIRCASE.lanes;
    kinds.forEach((kind, i) => {
      const item = stair.makeDebris(kind);
      const x = xs[i] ?? 2 + i * 2;
      const pitch = onFlight(x) ? Math.atan2(STAIR.rise, STAIR.going) : 0;
      const y = onFlight(x) ? stairSlopeAt(x) + STAIR.rise : stairHeightAt(x);
      item.object.position.set(x, y + 0.008, lanes[(i + 2) % 3]);
      item.object.rotation.set(kind === 'chair' ? Math.PI / 2 : 0, kind === 'chair' ? 0 : i * 0.5 + 0.2, pitch, 'ZYX');
      if (kind === 'chair') item.object.position.y += 0.245 / Math.cos(pitch);
      w.splash(x, lanes[(i + 2) % 3], 0.6);
    });
  }
  if (DEBUG.params.has('sideboard')) {
    const x = DEBUG.num('sideboard', 8.6);
    const item = stair.makeDebris('sideboard');
    const pitch = onFlight(x) ? Math.atan2(STAIR.rise, STAIR.going) : 0;
    item.object.position.set(x, (onFlight(x) ? stairSlopeAt(x) + STAIR.rise : stairHeightAt(x)) + 0.01, 0.2);
    item.object.rotation.set(0, Math.PI / 2 + 0.25, pitch, 'ZYX');
  }

  // a figure-high marker post
  const extras = [];
  if (DEBUG.params.has('marker')) {
    const mx = DEBUG.num('marker', 1.8);
    const g = new THREE.CylinderGeometry(0.06, 0.06, 1.78, 10).translate(0, 0.89, 0);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xe03020 }));
    m.position.set(mx, stairHeightAt(mx), 0.6);
    room.add(m);
    extras.push(m);
  }

  // the stand-in hanging from the ring
  let hanger = null;
  if (DEBUG.flag('hang', false)) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x8a8070 });
    hanger = hangingFigure(mat);
    room.add(hanger.group);
    hanger.mat = mat;
  }

  // ---- stand-in hero
  const figures = [];
  if (DEBUG.flag('hero', !!fig)) {
    const mod = await import('../../characters/Humanoid.js').catch(() => null);
    if (mod) {
      try {
        const f = fig || [-3.5, 0, Math.PI / 2];
        const hm = new mod.Humanoid({ preset: 'hero' });
        hm.group.position.set(f[0], stairHeightAt(f[0]), f[1]);
        hm.group.rotation.y = f[2];
        room.add(hm.group);
        figures.push(hm);
      } catch (err) {
        console.warn('[stair sandbox] Humanoid failed:', err && err.message);
      }
    }
  }

  game.setBloom({ strength: 0.55, radius: 0.6, threshold: 0.8 });

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.05, 400);
    if (view.chase) {
      const look = new THREE.Vector3(...view.look);
      const want = new THREE.Vector3(...view.pos);
      const dir = want.clone().sub(look);
      const dist = dir.length();
      dir.normalize();
      const d = stair.collision.cameraDistance(look, dir, dist, 0.18);
      view.pos = look.clone().addScaledVector(dir, d).toArray();
    }
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(room.matrixWorld);
    camera.lookAt(lk);
  }

  const gp = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  let nextSurge = every > 0 ? 0.5 : Infinity;
  return {
    scene,
    camera,
    view: { position: [-3.8, 2.2, -1.6], target: [4, 2.6, 0], fov: 66 },
    update(dt, t) {
      for (const p of pending) {
        if (!p.done && t >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      if (t >= nextSurge) {
        w.surge(DEBUG.num('surge', 1));
        nextSurge = t + every;
      }
      if (pusher && t >= pusher.at && t < pusher.at + pusher.dur) {
        const k = t - pusher.at;
        fl.push(pusher.x + pusher.vx * k, pusher.z + pusher.vz * k, pusher.r, pusher.vx, pusher.vz);
      }
      stair.update(dt, t);
      if (hanger) {
        // hands on the ring, the body along the chain; knees drawn up when the feet would meet the floor
        sw.grip.getWorldPosition(gp);
        room.updateMatrixWorld(true);
        inv.copy(room.matrixWorld).invert();
        gp.applyMatrix4(inv);
        hanger.group.position.copy(gp);
        hanger.group.rotation.set(0, 0, sw.fallen || sw.falling ? 0 : sw.angle);
        const a = sw.angle;
        const hipR = sw.length + 1.16;
        const hipY = sw.pivot.y - Math.cos(a) * hipR;
        const hipX = sw.pivot.x + Math.sin(a) * hipR;
        const floor = stairHeightAt(hipX + 0.3);
        const tuck = hipY - 0.95 < floor + 0.08 ? 1.25 : 0.15;
        for (const th of hanger.parts.thighs) th.rotation.z = tuck;
        for (const sh of hanger.parts.shins) sh.rotation.z = -tuck - a;
      }
      for (const f of figures) f.update(dt);
    },
    dispose() {
      for (const f of figures) f.dispose();
      for (const e of extras) {
        e.geometry.dispose();
        e.material.dispose();
      }
      if (hanger) {
        hanger.group.traverse((o) => o.geometry?.dispose());
        hanger.mat.dispose();
      }
      stair.dispose();
    },
    api: { stair, room, scene, figures },
  };
}
