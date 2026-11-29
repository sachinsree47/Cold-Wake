// Sandbox scene for world/drowned: Part 5's set, "The Drowned Deck" (since WP30: the wardrobe boat).
//
//   /sandbox.html?scene=drowned                                   orbit camera at the dry end
//   /sandbox.html?scene=drowned&view=chase14&t=2&freeze=1         a named view (VIEWS below; passage-local, tilted)
//   /sandbox.html?scene=drowned&view=anchor:edge                  eye height at an anchor, facing its heading
//
// Views, one per beat (each sets its own parameters; any parameter in the URL overrides the view's):
//   dry edge cable fuse                 the dry end, as before
//   found half righted                  the wardrobe as found, half over, righted (from the hero's side)
//   foundlow                            as found, from low over the water astern of it
//   chase14                             the boat with two stand-ins at x 14 from the chase position (2.4 astern, 1 m up)
//   door2 door2duck                     at the second doorway, seated / ducked (the heads and the door top)
//   comp3a comp3b comp3c                the third compartment's flotsam by torchlight, three moments
//   eye3                                the third compartment from the boat's eye (a seated head's height)
//   squeeze                             under the low deck head at x 23, from the bow looking aft (lying, palms up)
//   llwhole llcracked llbroken          under the lay-light from the boat: glass whole, cracked, broken
//   upwhole upbroken                    the lay-light from the deck above, whole / broken with the sea over the floor
//   upper                               the deck above with the WIRELESS door
//
// Parameters
//   line=<x>        the waterline (default DROWNED.waterline 7.6)       live=0..1   the cable (default 1)
//   main=0..1       the passage lamps (default 1)                        emergency=0..1  the green lamps (default 1)
//   lamp=0..1       the deck above's lamp (default 1)                    door=0..1   the WIRELESS door
//   righted=0..1    the wardrobe turned over (default 1 when boat= is given, else 0)
//   boat=x,z,yaw    place the boat (afloat) there; load=0..1 roll= pitch= (radians); wash=<m/s>
//   crew=sit|duck|lie   stand-ins in the boat: the boy in the bow, Ward in the stern (crew=0 none)
//   d-open d-half d-leak d-surge   the W.T. door (shoot d-surge at t=0.3)      d-pump d-pumpoff   the bilge pump
//   d-junction      the junction box flooding (t=0.2)                          d-card   the fuse board close to
//   wtshut=0..1 wtleak=0..1 release=1 surge=<s> (at t 0.1)   pump=1 (running)   junction=1 (flooded at t 0.1)
//   bilge=0..1      water in the boat (load becomes load + bilge)        hat=boat|hand|away    bail=<s> a hatful every 1.3 s
//   bilge bail      views: water in the boat with the hat in it; a hatful going over the side (t=0.5 .. 0.6)
//   paddle=boat|hand|away     cracks=0..2  (hits on the lay-light)   broken=1  (the lay-light broken at t 0.05)
//   pull=3,7,11     pull those switches (at t = 0.1)                     shove=i,dx,dz  (at t = 0.1)
//   torch=x,y,z|boat|0  the boy's torch (a SpotLight; 'boat' = in the boy's hand, the default in boat views), aimed
//                   at aim=x,y,z (default ahead of the boat, or the camera's target)
//   hero=x,z,ry     a stand-in hero standing (wading) there; boy=x,z,ry the boy; upHero=x,z,ry upBoy=x,z,ry on the
//                   deck above
//   chase=1|<m>     the camera 2.4 m (or <m>) astern of the boat, 1 m over the water (under the deck head), looking ahead
//   tilt=<deg>      the trim (default 7, DROWNED.trimDeg) list=<deg> (default 3)    fog=0  no fog   reflect=0  no mirror
//   pcam=x,y,z & plook=x,y,z & fov   a fixed camera in the PASSAGE frame (converted through the tilt)

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { DrownedDeck, ATMOSPHERE } from '../../world/drowned/DrownedDeck.js';
import { DROWNED } from '../../config.js';

const VIEWS = {
  dry: { pos: [0.55, 1.62, 0.55], look: [9, 1.05, -0.1], fov: 62 },
  edge: { pos: [3.3, 1.62, 0.55], look: [9.5, 0.35, -0.1], fov: 60 },
  cable: { pos: [6.2, 1.25, -0.75], look: [8.6, 0.55, 0.35], fov: 58 },
  fuse: { pos: [3.57, 1.46, -0.42], look: [3.57, 1.43, -1.3], fov: 58 },
  found: { pos: [8.95, 1.65, -1.0], look: [10.6, 0.15, 0.0], fov: 58, p: { righted: 0, hero: '10.3,-1.0,0' } },
  foundlow: { pos: [12.2, 0.95, 0.75], look: [10.2, 0.2, -0.35], fov: 55, p: { righted: 0 } },
  half: { pos: [8.95, 1.65, -1.0], look: [10.6, 0.3, 0.2], fov: 58, p: { righted: 0.5, hero: '10.3,-1.0,0' } },
  righted: { pos: [8.95, 1.65, -1.0], look: [10.4, 0.3, 0.45], fov: 58, p: { righted: 1, hero: '10.1,-0.72,0.35' } },
  chase14: { chase: 2.4, p: { boat: '14.6,-0.35,1.62', load: 1, crew: 'sit', wash: 0.6, main: 0, torch: 'boat' } },
  bilge: { pos: [15.55, 1.75, -0.95], look: [14.05, 0.75, -0.2], fov: 55, p: { boat: '14.6,-0.35,1.62', load: 1, bilge: 0.7, hat: 'boat', crew: '0', main: 0, torch: '15.3,1.85,-0.7', aim: '14.0,0.75,-0.15' } },
  bail: { pos: [13.25, 1.55, -1.05], look: [14.25, 0.95, 0.75], fov: 60, p: { boat: '14.6,-0.35,1.5708', load: 1, bilge: 0.4, hat: 'away', crew: '0', main: 0, bail: 1, torch: '13.4,1.8,-0.9', aim: '14.15,1.05,0.6' } },
  'd-open': { pos: [17.25, 1.8, -0.95], look: [18.5, 1.45, 0.75], fov: 64, p: { main: 0, torch: '17.35,1.75,-0.8', aim: '18.4,1.5,0.8', wtshut: 0 } },
  'd-half': { pos: [17.25, 1.8, -0.95], look: [18.7, 1.45, 0.35], fov: 64, p: { main: 0, torch: '17.35,1.75,-0.8', aim: '18.6,1.5,0.3', wtshut: 0.5 } },
  'd-leak': { pos: [17.3, 1.75, -0.85], look: [18.85, 1.5, 0.0], fov: 64, p: { main: 0, torch: '17.4,1.72,-0.7', aim: '18.8,1.5,0.0', wtshut: 1, wtleak: 1 } },
  'd-surge': { pos: [17.25, 1.8, -0.95], look: [18.8, 1.4, 0.1], fov: 64, p: { main: 0, torch: '17.35,1.75,-0.8', aim: '18.7,1.4,0.1', wtshut: 0.15, surge: 1.5 } },
  'd-pump': { pos: [4.3, 1.35, 0.35], look: [6.3, 0.55, -0.95], fov: 60, p: { line: 7.0, pump: 1 } },
  'd-pumpoff': { pos: [4.3, 1.35, 0.35], look: [6.3, 0.55, -0.95], fov: 60, p: { line: 7.0, pump: 0 } },
  'd-junction': { pos: [6.2, 0.95, 0.15], look: [7.15, 0.32, 1.3], fov: 55, p: { line: 5.45, junction: 1 } },
  'd-card': { pos: [3.62, 1.47, -0.42], look: [3.62, 1.44, -1.3], fov: 56, p: {} },
  door2: { pos: [17.3, 1.85, 0.6], look: [19.1, 1.6, -0.05], fov: 58, p: { boat: '18.7,0,1.5708', load: 1, crew: 'sit', main: 0, torch: 'boat', aim: '22,1.5,0' } },
  door2duck: { pos: [17.3, 1.85, 0.6], look: [19.1, 1.6, -0.05], fov: 58, p: { boat: '18.7,0,1.5708', load: 1, crew: 'duck', main: 0, torch: 'boat', aim: '22,1.5,0' } },
  comp3a: { pos: [19.32, 2.08, -0.8], look: [20.5, 1.65, 0.4], fov: 64, p: { boat: '19.75,-0.18,1.5', load: 1, crew: 'low', wash: 0.4, main: 0, torch: 'boat', aim: '20.3,1.6,0.42' } },
  comp3b: { chase: 1.9, chup: 0.62, chside: 0.45, p: { boat: '21.05,-0.3,1.72', load: 1, crew: 'low', wash: 0.4, main: 0, torch: 'boat', aim: '21.6,1.6,0.8' } },
  comp3c: { chase: 1.9, chup: 0.58, chside: -0.4, p: { boat: '22.35,-0.05,1.57', load: 1, crew: 'low', wash: 0.4, main: 0, torch: 'boat', aim: '23.3,1.7,-0.8' } },
  eye3: { pos: [20.0, 'boat+0.85', -0.3], look: [23.5, 1.75, 0.1], fov: 66, p: { boat: '20.0,-0.3,1.62', load: 1, crew: '0', main: 0, torch: '20.2,b0.8,-0.25', aim: '22.6,1.7,0.2' } },
  squeeze: { pos: [23.82, 'boat+0.3', 0.05], look: [22.0, 'boat+0.42', 0.0], fov: 70, p: { boat: '23.0,0,1.5708', load: 1, crew: 'lie', main: 0, torch: '23.6,b0.35,0.15', aim: '21.2,2.05,0' } },
  llwhole: { pos: [24.05, 'boat+0.32', 0.25], look: [24.7, 2.85, -0.05], fov: 70, p: { boat: '24.5,0,1.5708', load: 1, crew: 'lie', main: 0, torch: '24.2,b0.4,-0.2', aim: '24.6,2.85,0.1' } },
  llcracked: { pos: [24.05, 'boat+0.32', 0.25], look: [24.7, 2.85, -0.05], fov: 70, p: { boat: '24.5,0,1.5708', load: 1, crew: 'lie', main: 0, cracks: 2, torch: '24.2,b0.4,-0.2', aim: '24.6,2.85,0.1' } },
  llbroken: { pos: [24.05, 'boat+0.32', 0.25], look: [24.7, 2.85, -0.05], fov: 70, t: 3, p: { boat: '24.5,0,1.5708', load: 1, crew: 'lie', main: 0, broken: 1, torch: '24.2,b0.4,-0.2', aim: '24.6,2.85,0.1' } },
  upwhole: { pos: [26.9, 4.25, 1.0], look: [24.6, 2.75, -0.1], fov: 60, p: { boat: '24.5,0,1.5708', load: 1, crew: 'lie', main: 0, torch: 0, upBoy: '25.86,-0.82,-1.5708' } },
  upbroken: { pos: [26.9, 4.25, 1.0], look: [24.6, 2.75, -0.1], fov: 60, t: 3, p: { line: 2.95, broken: 1, main: 0, torch: 0, upHero: '25.78,0.18,1.5708', upBoy: '25.86,-0.82,-1.5708' } },
  upper: { pos: [23.0, 4.15, -0.95], look: [27.6, 3.4, 0.25], fov: 60, p: { main: 0, torch: 0, upHero: '27.12,0,1.5708', upBoy: '25.86,-0.82,1.2' } },
};

function numList(s) {
  if (s === null || s === undefined || s === '') return null;
  const a = String(s).split(',').map(parseFloat);
  return a.every(Number.isFinite) ? a : null;
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  applyAttitude(room, DEBUG.num('list', DROWNED.listDeg) * DEG, DEBUG.num('tilt', DROWNED.trimDeg) * DEG);
  const viewName = DEBUG.str('view', '');
  const vdef = VIEWS[viewName];
  // a parameter from the URL, else the view's, else the default
  const P = (key, def) => {
    const s = DEBUG.str(key, '');
    if (s !== '') return s;
    if (vdef?.p && vdef.p[key] !== undefined) return String(vdef.p[key]);
    return def === undefined ? '' : String(def);
  };
  const N = (key, def) => {
    const v = parseFloat(P(key, def));
    return Number.isFinite(v) ? v : def;
  };

  const set = new DrownedDeck(game, { reflect: P('reflect', '1') !== '0' });
  room.add(set.group);
  set.water.setLine(N('line', DROWNED.waterline));
  set.cable.setLive(N('live', 1));
  set.lamps.setMain(N('main', 1));
  set.lamps.setEmergency(N('emergency', 1));
  set.upper.setLamp(N('lamp', 1));
  set.door.setOpen(N('door', 0));
  const boatAt = numList(P('boat'));
  set.boat.setRighted(N('righted', boatAt ? 1 : 0));
  const boatOpts = { load: N('load', 0), roll: N('roll', 0), pitch: N('pitch', 0) };
  if (boatAt) set.boat.place(boatAt[0], boatAt[1], boatAt[2] ?? Math.PI / 2, boatOpts);
  const paddle = P('paddle', 'boat');
  set.boat.setPaddle(paddle);
  set.boat.setHat(P('hat', 'boat'));
  set.boat.setBilge(N('bilge', 0));
  if (boatAt && N('bilge', 0) > 0) set.boat.place(boatAt[0], boatAt[1], boatAt[2] ?? Math.PI / 2, { ...boatOpts, load: N('load', 0) + N('bilge', 0) });
  for (let i = 0; i < N('cracks', 0); i++) set.laylight.hit();
  const wash = N('wash', 0);

  // ---- the camera
  const boatFloor = () => set.boat.floorY;
  let view = vdef && !vdef.chase ? { ...vdef, pos: vdef.pos.slice(), look: vdef.look.slice() } : null;
  const resolveY = (v) => {
    if (typeof v[1] === 'string') v[1] = boatFloor() + parseFloat(v[1].slice(5));
  };
  if (view) {
    resolveY(view.pos);
    resolveY(view.look);
  }
  if (viewName.startsWith('anchor:')) {
    const o = set.anchors[viewName.slice(7)] || set.anchors.start;
    const a = o.position;
    const ry = o.rotation.y;
    view = { pos: [a.x, a.y + 1.62, a.z], look: [a.x + Math.sin(ry) * 4, a.y + 1.2, a.z + Math.cos(ry) * 4], fov: 62 };
  }
  const chaseD = parseFloat(P('chase', vdef?.chase ? String(vdef.chase) : '0')) || 0;
  const chase = chaseD > 0;
  if (chase) {
    const b = set.boat;
    const d = chaseD === 1 ? 2.4 : chaseD;
    const up = N('chup', vdef?.chup ?? 1.0);
    const side = N('chside', vdef?.chside ?? 0);
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const cx = b.x - fx * d + fz * side;
    const cz = b.z - fz * d - fx * side;
    const wl = set.water.levelAt(cx);
    view = { pos: [cx, Math.min(wl + up, 2.3), cz], look: [b.x + fx * 3.2, set.water.levelAt(b.x) + 0.5, b.z + fz * 3.2], fov: 62 };
  }
  const camL = DEBUG.vec('pcam');
  if (camL) view = { pos: camL, look: DEBUG.vec('plook') || [camL[0] + 3, camL[1], camL[2]], fov: DEBUG.num('fov', 62) };
  scene.background = new THREE.Color(ATMOSPHERE.background);
  if (P('fog', '1') !== '0') scene.fog = new THREE.FogExp2(ATMOSPHERE.fog.color, ATMOSPHERE.fog.density);

  // ---- stand-ins in the boat and about
  const figures = [];
  const mod = await import('../../characters/Humanoid.js').catch(() => null);
  const make = (preset, clip) => {
    if (!mod) return null;
    try {
      const hm = new mod.Humanoid({ preset });
      hm.play?.(clip);
      figures.push(hm);
      return hm;
    } catch (err) {
      console.warn('[drowned sandbox] Humanoid failed:', err && err.message);
      return null;
    }
  };
  const crew = P('crew', '0');
  if (crew !== '0' && crew !== '') {
    const A = set.boat.anchors;
    if (crew === 'lie') {
      // both on their backs, arms up, palms to the deck head: the boy's head to the bow, Ward's to the stern
      const boy = make('boy', 'reachUp');
      const ward = make('hero', 'reachUp');
      if (boy) {
        boy.group.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ');
        boy.group.position.set(0.12, 0.13, -0.15);
        A.bow.add(boy.group);
      }
      if (ward) {
        ward.group.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
        ward.group.position.set(-0.08, 0.14, 0.55);
        A.stern.add(ward.group);
      }
    } else {
      // sitting up (the boy in a crouch, Ward kneeling), low (Ward bent forward), or both folded down
      const boy = make('boy', crew === 'duck' ? 'kneelReach' : 'crouch');
      const ward = make('hero', crew === 'sit' ? 'kneelHaul' : 'kneelReach');
      if (boy) A.bow.add(boy.group);
      if (ward) A.stern.add(ward.group);
    }
  }
  const stand = (preset, spec, y, clip) => {
    if (!spec) return;
    const hm = make(preset, clip);
    if (!hm) return;
    hm.group.position.set(spec[0], y, spec[1]);
    hm.group.rotation.y = spec[2] ?? 0;
    room.add(hm.group);
  };
  const hero = numList(P('hero'));
  if (hero) stand('hero', hero, 0, set.water.levelAt(hero[0]) > 0.4 ? 'wadeIdle' : 'idle');
  stand('boy', numList(P('boy')), 0, 'idle');
  stand('hero', numList(P('upHero')), set.upper.floorY, 'idle');
  stand('boy', numList(P('upBoy')), set.upper.floorY, 'idle');

  // ---- the boy's torch (the level brings it): a SpotLight and a little spill on the two of them
  const lights = [];
  const torchArg = P('torch', chase || boatAt ? 'boat' : '0');
  let torch = null;
  let torchInBoat = false;
  if (torchArg !== '0') {
    torch = new THREE.SpotLight(0xfff0d8, 16, 16, 0.4, 0.5, 2);
    torch.name = 'sandbox:torch';
    const spill = new THREE.PointLight(0xffe6c8, 0.12, 1.5, 2);
    spill.name = 'sandbox:torchSpill';
    let tp;
    if (torchArg === 'boat') {
      torchInBoat = true;
      const p = new THREE.Vector3();
      set.group.updateMatrixWorld(true);
      set.boat.anchors.bow.getWorldPosition(p);
      set.group.worldToLocal(p);
      const b0 = set.boat;
      tp = [p.x + Math.sin(b0.yaw) * 0.3, p.y + 0.5, p.z + Math.cos(b0.yaw) * 0.3 + 0.05];
    } else {
      const parts = torchArg.split(',');
      tp = parts.map((s) => (s.startsWith('b') ? boatFloor() + parseFloat(s.slice(1)) : parseFloat(s)));
    }
    const b = set.boat;
    const ahead = [b.x + Math.sin(b.yaw) * 4, set.water.levelAt(b.x) + 0.6, b.z + Math.cos(b.yaw) * 4];
    const ta = numList(P('aim')) || (torchInBoat ? ahead : view ? view.look : [8, 1, 0]);
    torch.position.set(tp[0], tp[1], tp[2]);
    torch.target.position.set(ta[0], ta[1], ta[2]);
    spill.position.set(tp[0] + 0.1, tp[1] + 0.05, tp[2]);
    room.add(torch, torch.target, spill);
    lights.push(torch, torch.target, spill);
  }

  // ---- timed things
  const pending = [];
  const at = (s, fn) => pending.push({ at: s, fn });
  const pulls = numList(P('pull'));
  if (pulls) at(0.1, () => pulls.forEach((id) => set.fuses.pull(id)));
  if (P('broken', '0') === '1') at(0.05, () => set.laylight.break());
  set.wtDoor.setShut(N('wtshut', 0));
  set.wtDoor.setLeak(N('wtleak', 0));
  if (P('release', '0') === '1') set.wtDoor.release();
  if (N('surge', 0) > 0) at(0.1, () => set.wtDoor.surge(N('surge', 1)));
  set.pump.setRunning(P('pump', '0') === '1');
  if (P('junction', '0') === '1') at(0.1, () => set.junction.setFlooded(true));
  if (P('bail', '0') !== '0') for (let s = 0.2; s < 30; s += 1.3) at(s, () => set.boat.bail(N('bail', 1)));
  const shove = numList(P('shove'));
  if (shove) at(0.1, () => set.floaters.shove(shove[0], shove[1], shove[2]));

  game.setBloom({ strength: 0.55, radius: 0.5, threshold: 0.8 });

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 62, 0.03, 200);
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0);
    camera.lookAt(lk);
  }

  return {
    scene,
    camera,
    view: { position: [0.6, 1.7, 0.6], target: [8, 1.0, 0], fov: 62 },
    update(dt, t) {
      for (const p of pending) {
        if (!p.done && t >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      if (boatAt && wash > 0) set.boat.wash(wash);
      set.update(dt, t);
      for (const f of figures) f.update(dt);
    },
    dispose() {
      for (const f of figures) f.dispose();
      for (const l of lights) l.removeFromParent();
      set.dispose();
    },
    api: { set, room, scene, figures, torch },
  };
}
