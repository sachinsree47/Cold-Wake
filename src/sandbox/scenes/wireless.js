// Sandbox scene for world/wireless: Part 6's set, the wireless room, its roof and the night round it (no figures unless
// asked: the level adds them).
//
//   /sandbox.html?scene=wireless                                  orbit camera over the room
//   /sandbox.html?scene=wireless&view=send&t=1&freeze=1           named camera (see VIEWS below)
//   /sandbox.html?scene=wireless&view=anchor:keyStand             eye height at an anchor, facing its heading
//   /sandbox.html?scene=wireless&view=roof:wireStand              eye height at a ROOF anchor (the roof shown)
//   /sandbox.html?scene=wireless&view=game:keyStand               the chase camera behind a figure at an anchor
//   /sandbox.html?scene=wireless&view=send&torch=1&power=0        lit by the stand-in torch only (the set dark)
//
// Parameters
//   view=<name>          room: door send key transmitter ledge batteries desk wall aft overview plan
//                        hatch hatchLift hatchFly hatchOff skylight crashIn flood
//                        roof (the roof shown, the camera level in the WORLD): roofFwd roofAft roofSide wire wireHold
//                        wireFast gust rocket mastFalling mastDown roofPlan
//                        |  anchor:<name>  roof:<name>  game:<name>   (a view may set any toggle below; a URL wins)
//   power=0..1           set.setPower            warn=0..1     set.arcWarn         receive=0..1   set.receive
//   arc=<strength>       set.arc 0.25 s before t (so a still at t catches it)
//   die=<seconds>        set.die that long before t (0.6 = mid-fade, 3 = dark and smoking)
//   battery=0..1         battery.setLevel        keydown=0..1  key.setDown         door=0..1      door.setOpen
//   aerial=<seconds>     aerial.fall that long before t (0.25 = whipping down, 3 = hanging)
//   lift=0..1            hatch.setLift           throw=<seconds>  hatch.throwOff that long before t
//   crash=<seconds>      skylight.crash that long before t        flood=0..0.35  flood.setLevel
//   draught=0..1         the room's wind.setGust
//   roof=0|1             roof.setVisible         gust=0..1     roof.wind.setGust
//   wire=free|hold|fast  the lead-in: whipping / in the stand-in's hand / made fast on the post
//   hold=x,y,z           where the hand holding it is (room-local; default: by the stand-in at wireStand)
//   rocket=<seconds>     roof.rocket that long before t (1.75 = just burst)
//   mast=<seconds>       roof.mast.fall that long before t (1.2 = coming down, 5 = lying across the roof)
//   torch=1|send|door    a shadow-casting SpotLight standing in for the boy's torch: send = from the boy at tomStand
//                        onto the desk and key; door = from the doorway into the room; 1 = tpos / taim yourself
//   tpos=x,y,z  taim=x,y,z  tint=<candela>  tangle=<radians>     the torch's position, aim, intensity, cone
//   figs=1               stand-ins: a 1.78 m figure at keyStand (sending) and one at haleStand (leaning on the ledge),
//                        a 1.3 m one at tomStand (the hatch views: Hale bent over the desk, the hero at the hatch).
//                        hero=1  the hero only.   fig=x,z,ry  place one yourself (figy=<room y> to stand on the roof)
//   tilt=<deg>           trim the room bow down (default 7, as the level tilts it)   list=<deg>  heel to starboard (4)
//   fog=0  noceiling=1  outside=0  shadows=0     cam / look / fov: the sandbox's own fixed camera (overrides view)
// Named views are room-local (they tilt with the room) except the roof views, whose camera is level in the world.

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { WirelessRoom } from '../../world/wireless/WirelessRoom.js';
import { WIRELESS } from '../../config.js';

const A = WIRELESS.anchors;
const RA = WIRELESS.roof.anchors;
const RY = WIRELESS.height + 0.12; // the roof's surface, room-local
const POST_TOP = { x: WIRELESS.roof.post.x, y: RY + WIRELESS.roof.post.y, z: WIRELESS.roof.post.z };
const VIEWS = {
  door: { pos: [-2.05, 1.62, 0.25], look: [1.6, 1.05, -0.15], fov: 72 },
  send: { pos: [-0.35, 1.92, -0.62], look: [1.85, 1.02, 0.12], fov: 62, figs: 1 },
  key: { pos: [1.3, 1.42, -0.3], look: [1.86, 0.84, 0.06], fov: 50, keydown: 1 },
  transmitter: { pos: [0.55, 1.62, -1.05], look: [0.75, 1.32, 1.7], fov: 64 },
  ledge: { pos: [0.95, 1.75, 0.45], look: [0.95, 1.25, 1.65], fov: 62 },
  batteries: { pos: [-0.35, 1.55, 0.95], look: [-0.8, 1.05, -1.7], fov: 68, battery: 0.45 },
  desk: { pos: [1.12, 1.45, -0.32], look: [2.1, 0.95, -0.35], fov: 62 },
  wall: { pos: [0.35, 1.62, -0.32], look: [2.2, 1.62, -0.3], fov: 56 },
  aft: { pos: [1.0, 1.62, -0.2], look: [-2.2, 1.0, 0.4], fov: 68 },
  overview: { pos: [-2.0, 2.18, -1.5], look: [1.2, 0.8, 0.6], fov: 76 },
  plan: { pos: [0, 9.2, 0.01], look: [0, 0, 0], fov: 32, noceiling: true },
  // ---- the second Part 6, in the room
  hatch: { pos: [1.42, 1.62, 1.12], look: [1.78, 0.82, 0.02], fov: 64, hatchFigs: 1 },
  hatchLift: { pos: [1.42, 1.62, 1.12], look: [1.7, 0.95, 0.02], fov: 66, lift: 1, hatchFigs: 1 },
  hatchFly: { pos: [-0.6, 1.5, -1.0], look: [1.3, 0.6, 0.6], fov: 62, throwAt: 0.62 },
  hatchOff: { pos: [-0.5, 1.75, -0.9], look: [1.35, 0.35, 0.6], fov: 62, throwAt: 3 },
  skylight: { pos: [-1.85, 1.25, -1.05], look: [-0.85, 2.55, 0.35], fov: 66 },
  crashIn: { pos: [-1.95, 1.45, -1.1], look: [-0.7, 1.75, 0.55], fov: 70, crash: 3 },
  flood: { pos: [-1.9, 1.55, -1.2], look: [1.2, 0.0, 0.7], fov: 70, flood: 0.12, door: 0.9 },
  // ---- the roof (camera level in the world)
  roofFwd: { pos: [-0.9, RY + 1.7, -0.6], look: [40, RY - 9, 7], fov: 70, roof: 1, level: 1 },
  roofAft: { pos: [2.6, RY + 1.65, -1.2], look: [-22, RY + 4.5, 1.5], fov: 70, roof: 1, level: 1 },
  roofSide: { pos: [0.6, RY + 1.65, 2.05], look: [3.5, RY - 4.5, 12], fov: 72, roof: 1, level: 1 },
  wire: { pos: [-2.3, RY + 1.55, 1.75], look: [0.9, RY + 2.2, -0.9], fov: 68, roof: 1, level: 1, roofHero: 'wireStand' },
  wireHold: { pos: [-2.2, RY + 1.6, 1.6], look: [0.6, RY + 2.4, -0.6], fov: 66, roof: 1, level: 1, wire: 'hold', roofHero: 'wireStand' },
  wireFast: { pos: [-0.3, RY + 1.55, -0.6], look: [1.6, RY + 1.3, 1.15], fov: 62, roof: 1, level: 1, wire: 'fast', roofHero: 'postStand' },
  gust: { pos: [-2.2, RY + 1.6, -1.6], look: [2.5, RY + 1.0, 1.4], fov: 74, roof: 1, level: 1, gust: 1, roofHero: 'wireStand' },
  rocket: { pos: [-2.6, RY + 1.6, -1.6], look: [8, RY + 14, 10], fov: 78, roof: 1, level: 1, rocketAt: 1.9 },
  mastFalling: { pos: [-3.0, RY + 1.6, -1.9], look: [3.5, RY + 3.0, 0.6], fov: 74, roof: 1, level: 1, mastAt: 1.7 },
  mastDown: { pos: [-3.0, RY + 2.2, -2.0], look: [1.0, RY + 0.3, 0.6], fov: 72, roof: 1, level: 1, mastAt: 5 },
  roofPlan: { pos: [0, RY + 14, 0.01], look: [0, RY, 0], fov: 40, roof: 1 },
};

/** Chase camera behind and above the look-at point of a figure at (x, z) facing ry. */
function gameCamera(x, z, ry, back = 2.3, y0 = 0) {
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  return { pos: [x - fx * back, y0 + 1.42 + 0.6, z - fz * back], look: [x + fx * 0.6, y0 + 1.2, z + fz * 0.6] };
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const listDeg = DEBUG.num('list', 4);
  const trimDeg = DEBUG.num('tilt', 7);
  applyAttitude(root, listDeg * DEG, trimDeg * DEG);

  const room = new WirelessRoom(game, { trimDeg, listDeg });
  root.add(room.group);

  // ---- view
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  let fig = DEBUG.vec('fig');
  let figY = DEBUG.num('figy', 0);
  if (viewName.startsWith('anchor:') || viewName.startsWith('game:') || viewName.startsWith('roof:')) {
    const [kind, name] = viewName.split(':');
    if (kind === 'roof') {
      const a = RA[name] || RA.up;
      const ry = a.ry ?? 0;
      view = { pos: [a.x, RY + 1.62, a.z], look: [a.x + Math.sin(ry) * 4, RY + 1.2, a.z + Math.cos(ry) * 4], fov: 66, roof: 1, level: 1 };
    } else {
      const a = A[name] || A.start;
      const ry = a.ry ?? 0;
      if (kind === 'anchor') {
        view = { pos: [a.x, 1.62, a.z], look: [a.x + Math.sin(ry) * 4, 1.2, a.z + Math.cos(ry) * 4], fov: 62 };
      } else {
        fig = fig || [a.x, a.z, ry];
        view = { ...gameCamera(a.x, a.z, ry), fov: 58, chase: true };
      }
    }
  }
  const has = (k) => DEBUG.params.has(k);
  const pick = (key, def) => (has(key) ? DEBUG.num(key, def) : view?.[key] ?? def);
  const roofOn = has('roof') ? DEBUG.flag('roof', false) : !!view?.roof;
  room.roof.setVisible(roofOn);
  if (DEBUG.flag('noceiling', false) || view?.noceiling) room.setCeilingVisible(false);
  if (!DEBUG.flag('outside', true)) room.setOutsideVisible(false);
  const atm = roofOn ? room.roof.atmosphere : room.atmosphere;
  scene.background = new THREE.Color(atm.background);
  if (DEBUG.flag('fog', true)) scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);

  // ---- the set
  const T = DEBUG.t;
  const pending = [];
  const at = (key, def, fn, viewKey = key) => {
    if (!has(key) && view?.[viewKey] === undefined) return;
    const v = has(key) ? DEBUG.num(key, def) : view[viewKey];
    pending.push({ at: Math.max(0, T - (key === 'arc' ? 0.25 : v)), fn: () => fn(v) });
  };
  room.set.setPower(pick('power', 1));
  room.set.arcWarn(pick('warn', 0));
  room.set.receive(pick('receive', 0));
  room.battery.setLevel(pick('battery', 0.8));
  room.key.setDown(pick('keydown', 0));
  room.door.setOpen(pick('door', 0));
  room.hatch.setLift(pick('lift', 0));
  room.flood.setLevel(pick('flood', 0));
  room.wind.setGust(pick('draught', 0));
  room.roof.wind.setGust(pick('gust', 0));
  at('arc', 1, (s) => room.set.arc(s));
  at('die', 0.6, () => room.set.die());
  at('aerial', 0.25, () => room.aerial.fall());
  at('throw', 1, () => room.hatch.throwOff(), 'throwAt');
  at('crash', 1, () => room.skylight.crash());
  at('rocket', 1.9, () => room.roof.rocket(), 'rocketAt');
  at('mast', 5, () => room.roof.mast.fall(), 'mastAt');

  // the lead-in
  const wireMode = DEBUG.str('wire', view?.wire || 'free');
  const holdAt = DEBUG.vec('hold', null);
  if (wireMode === 'fast') room.roof.wire.fasten();

  // ---- the torch (the level owns the real one: a shadow-casting SpotLight it moves every frame)
  let torch = null;
  const torchKind = DEBUG.str('torch', '');
  if (torchKind && torchKind !== '0') {
    const presets = {
      send: { pos: [A.tomStand.x + 0.05, 1.05, A.tomStand.z + 0.05], aim: [1.9, 0.85, 0.0] },
      door: { pos: [-2.0, 1.35, 0.25], aim: [1.4, 0.9, -0.2] },
    };
    const pr = presets[torchKind] || presets.door;
    const pos = DEBUG.vec('tpos', pr.pos);
    const aim = DEBUG.vec('taim', pr.aim);
    torch = new THREE.SpotLight(0xfff0d0, DEBUG.num('tint', 9), 16, DEBUG.num('tangle', 0.42), 0.45, 2);
    torch.name = 'sandbox:torch';
    torch.position.fromArray(pos);
    torch.target.position.fromArray(aim);
    if (DEBUG.flag('shadows', true) && game.quality?.shadows !== false) {
      torch.castShadow = true;
      torch.shadow.mapSize.set(1024, 1024);
      torch.shadow.camera.near = 0.05;
      torch.shadow.camera.far = 16;
      torch.shadow.bias = -0.0004;
      torch.shadow.normalBias = 0.002;
    }
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.6) }));
    lens.position.fromArray(pos);
    torch.userData.lens = lens;
    root.add(torch, torch.target, lens);
  }

  // ---- stand-in figures
  const figures = [];
  let roofFig = null;
  let handAt = () => {};
  const wantAll = DEBUG.flag('figs', !!view?.figs);
  const wantHatch = DEBUG.flag('figs', !!view?.hatchFigs);
  const roofHero = view?.roofHero || null;
  const wantHero = DEBUG.flag('hero', !!fig) || wantAll || wantHatch || !!roofHero;
  if (wantHero) {
    const mod = await import('../../characters/Humanoid.js').catch(() => null);
    if (mod) {
      const place = (preset, x, z, ry, clip, y = 0) => {
        try {
          const h = new mod.Humanoid({ preset, seed: 3 });
          h.group.position.set(x, y, z);
          h.group.rotation.y = ry;
          if (clip) h.play(clip, { fade: 0 });
          root.add(h.group);
          figures.push(h);
          return h;
        } catch (err) {
          console.warn('[wireless sandbox] Humanoid unavailable:', err && err.message);
          return null;
        }
      };
      handAt = (h, side, x, y, z) => {
        if (!h?.setHandTarget) return;
        const w = new THREE.Vector3(x, y, z);
        root.updateMatrixWorld(true);
        root.localToWorld(w);
        h.setHandTarget(side, w, { blend: 0, grip: true });
      };
      if (roofHero) {
        const a = RA[roofHero];
        roofFig = place('hero', a.x, a.z, a.ry ?? 0, 'idle', RY);
      } else if (wantHatch) {
        // Hale bent over the desk, his right hand under the plate; the hero at the hatch, both hands on its edge
        const hale = place('crew', room.haleSpot.x - 0.52, room.haleSpot.z - 0.3, Math.PI / 2, 'keyDesk');
        handAt(hale, 'R', room.haleSpot.x, room.haleSpot.y + 0.02, room.haleSpot.z);
        room.group.updateMatrixWorld(true);
        const e = room.hatch.anchor.getWorldPosition(new THREE.Vector3());
        root.worldToLocal(e);
        const hero = place('hero', e.x - 0.5, e.z, Math.PI / 2, room.hatch.lift > 0.5 ? 'gripHandle' : 'idle');
        handAt(hero, 'L', e.x - 0.02, e.y + 0.02, e.z - 0.2);
        handAt(hero, 'R', e.x - 0.02, e.y + 0.02, e.z + 0.2);
        place('boy', room.haleSpot.x - 0.75, room.haleSpot.z - 0.85, Math.PI / 3, 'idle');
      } else {
        const f = fig || [A.keyStand.x, A.keyStand.z, A.keyStand.ry];
        place('hero', f[0], f[1], f[2], 'idle', figY);
        if (wantAll) {
          place('crew', A.haleStand.x, A.haleStand.z, A.haleStand.ry, 'leanRail');
          place('boy', A.tomStand.x, A.tomStand.z, A.tomStand.ry, 'idle');
        }
      }
    }
  }
  // the hand that holds the wire: by the stand-in's right hand, up at head height
  const hand = new THREE.Vector3();
  if (holdAt) hand.fromArray(holdAt);
  else if (roofHero) {
    const a = RA[roofHero];
    hand.set(a.x + 0.35, RY + 1.62, a.z + 0.25);
  } else hand.set(RA.wireStand.x + 0.35, RY + 1.62, RA.wireStand.z + 0.25);
  if (roofFig && wireMode === 'hold') {
    if (!holdAt) {
      const a = RA[roofHero];
      hand.set(a.x + 0.3, RY + 1.85, a.z + 0.22);
    }
    handAt(roofFig, 'R', hand.x, hand.y, hand.z);
  }
  if (roofFig && wireMode === 'fast') handAt(roofFig, 'R', POST_TOP.x - 0.06, POST_TOP.y + 0.02, POST_TOP.z - 0.05);

  game.setBloom({ strength: 0.6, radius: 0.55, threshold: 0.78 });

  let camera;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.05, 700);
    if (view.chase) {
      const look = new THREE.Vector3(...view.look);
      const want = new THREE.Vector3(...view.pos);
      const dir = want.clone().sub(look);
      const dist = dir.length();
      dir.normalize();
      const d = room.collision.cameraDistance(look, dir, dist, 0.18);
      view.pos = look.clone().addScaledVector(dir, d).toArray();
    }
    root.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(root.matrixWorld);
    const lk = new THREE.Vector3(...view.look).applyMatrix4(root.matrixWorld);
    if (view.level) camera.up.set(0, 1, 0);
    else camera.up.set(0, 1, 0).transformDirection(root.matrixWorld);
    camera.lookAt(lk);
  }

  return {
    scene,
    camera,
    view: { position: [-2.0, 2.2, -1.5], target: [0.8, 0.9, 0.4], fov: 72 },
    update(dt, t) {
      for (const p of pending) {
        if (!p.done && t >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      if (wireMode === 'hold') room.roof.wire.hold(hand);
      room.update(dt, t);
      for (const f of figures) f.update(dt);
    },
    dispose() {
      for (const f of figures) f.dispose();
      if (torch) {
        torch.userData.lens.geometry.dispose();
        torch.userData.lens.material.dispose();
        torch.dispose();
      }
      room.dispose();
    },
    api: { room, root, scene, figures, torch, roofFig },
  };
}

