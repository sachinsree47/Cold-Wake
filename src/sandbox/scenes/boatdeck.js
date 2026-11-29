// Sandbox scene for world/boatdeck: Part 7's set, the boat deck at night, on the Seascape.
//
//   /sandbox.html?scene=boatdeck                               orbit camera over the whole strip
//   /sandbox.html?scene=boatdeck&view=crowd                    named camera (see VIEWS below)
//   /sandbox.html?scene=boatdeck&view=anchor:boatStand         eye height at an anchor, facing its heading
//
// Parameters (a view may set any of these; a parameter given in the URL wins)
//   view=<name>        door rocket burst crowd rope boat over doorShut doorBuck doorBurst awash washEdge aft stern
//                      whole end
//                      | anchor:<name>
//   trim=<deg>         bow down (BOATDECK.trimDeg 7)     list=<deg>  to starboard (4)     height=<m> deck above the sea (13)
//   tilt=0..1          the boat hanging crooked (1) .. level (0)     lower=0..1   lowered (x boat.drop)    away=1
//   jolt=<strength>    a jolt 0.3 s before the shot
//   fire=<s>           the rocket fired this many seconds before the shot (2.4 shows the burst)
//   door=0..1          the stair door open     bolttop=0..1  boltbottom=0..1     leak=0..1
//   buck=<strength>    a buck 0.12 s before the shot      burst=<s>   the door burst this many seconds before the shot
//   wash=<x>           the sea's edge on the deck (>= 17 hides it)   slide=0..1  the deck chairs
//   power=0..1  flicker=0..1    the deck lamps / windows        lantern=0..1  the hurricane lantern lit
//   startdoor=0..1     the start door open
//   figs=0             no stand-in figures (default on for the named views: one at each anchor, six in the crowd,
//                      the boy in the boat at boat.seat when tilt is 0)
//   cam / look / fov   the sandbox's own fixed camera (overrides view; world coordinates)
// Named views are deck-local (they tilt with the deck).

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { BoatDeck } from '../../world/boatdeck/BoatDeck.js';
import { BOATDECK } from '../../config.js';

const A = BOATDECK.anchors;
const VIEWS = {
  door: { pos: [-14.6, 2.0, -1.75], look: [2, 0.9, 1.2], fov: 62 },
  rocket: { pos: [-11.6, 1.55, -0.9], look: [-7.4, 2.2, 3.0], fov: 62 },
  burst: { pos: [-12.5, 1.6, -1.9], look: [-6, 9, 8], fov: 75, fire: 2.5 },
  crowd: { pos: [-4.6, 1.72, -0.4], look: [10, 1.0, 2.4], fov: 60 },
  rope: { pos: [7.5, 1.68, -2.0], look: [12.2, 0.9, 3.5], fov: 62, tilt: 1 },
  boat: { pos: [10.3, 1.65, 1.2], look: [12.1, 0.55, 3.3], fov: 62, tilt: 0 },
  over: { pos: [-2.6, 1.55, 3.05], look: [9, -10, 3.4], fov: 72 },
  doorShut: { pos: [7.7, 1.5, 0.3], look: [6.0, 1.0, -2.6], fov: 60, bolttop: 1, boltbottom: 1, tilt: 0 },
  doorBuck: { pos: [7.7, 1.5, 0.3], look: [6.0, 1.0, -2.6], fov: 60, bolttop: 1, boltbottom: 0.3, leak: 0.7, buck: 1.4, tilt: 0 },
  doorBurst: { pos: [9.6, 1.7, 1.4], look: [5.6, 0.4, -1.2], fov: 64, burst: 0.9, lower: 0.25, tilt: 0 },
  awash: { pos: [5.0, 1.62, -1.8], look: [16, 0.2, 1.0], fov: 64, height: 1.3, wash: 'auto', burst: 6, lower: 1, away: 1, tilt: 0 },
  washEdge: { pos: [6.2, 1.7, -1.6], look: [13, 0, 1.0], fov: 62, wash: 11.5, lower: 1, away: 1, tilt: 0, figs: 0 },
  aft: { pos: [2.5, 1.7, 0.9], look: [-30, 1.4, -0.2], fov: 60, slide: 0.35 },
  stern: { pos: [-26.4, 1.65, 1.3], look: [-30, 1.0, -0.5], fov: 62 },
  whole: { pos: [24, 15, 22], look: [-6, -1.5, 0], fov: 55 },
  end: { pos: [-15, 1.7, 0.4], look: [10, -0.5, 0.6], fov: 64, trim: 20, height: 3, wash: 'auto', slide: 1, lower: 1, away: 1, burst: 8, power: 0.2, flicker: 1 },
};

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const viewName = DEBUG.str('view', '');
  let view = VIEWS[viewName] ? { ...VIEWS[viewName] } : null;
  if (viewName.startsWith('anchor:')) {
    const a = A[viewName.slice(7)] || A.start;
    view = { pos: [a.x, 1.6, a.z], look: [a.x + Math.sin(a.ry) * 4, 1.2, a.z + Math.cos(a.ry) * 4], fov: 62 };
  }
  const has = (k) => DEBUG.params.has(k);
  const pick = (key, def) => (has(key) ? DEBUG.num(key, def) : view?.[key] ?? def);

  // ---- the sea, and the deck tilted and raised above it
  let sea = null;
  try {
    const { Seascape } = await import('../../world/seascape/Seascape.js');
    sea = new Seascape(game);
    sea.attach(scene);
  } catch (err) {
    console.warn('[boatdeck sandbox] Seascape unavailable', err);
    scene.background = new THREE.Color(0x0b1522);
    scene.add(new THREE.HemisphereLight(0x3a5684, 0x0b1622, 1.6));
  }
  const room = new THREE.Group();
  room.name = 'room';
  scene.add(room);
  room.position.y = pick('height', 13);
  applyAttitude(room, pick('list', BOATDECK.listDeg) * DEG, pick('trim', BOATDECK.trimDeg) * DEG);

  const set = new BoatDeck(game);
  room.add(set.group);

  // ---- set state
  set.boat.setTilt(pick('tilt', 1));
  set.boat.setLower(pick('lower', 0));
  if (pick('away', 0) > 0) set.boat.away();
  set.stairDoor.setOpen(pick('door', 0));
  set.stairDoor.setBolt('top', pick('bolttop', 0));
  set.stairDoor.setBolt('bottom', pick('boltbottom', 0));
  set.stairDoor.leak(pick('leak', 0));
  set.startDoor.setOpen(pick('startdoor', 0));
  // wash=auto: where the sea's mean level meets the tilted deck's centreline
  const autoWash = room.position.y / Math.max(0.01, Math.sin(pick('trim', BOATDECK.trimDeg) * DEG));
  const washParam = has('wash') ? DEBUG.str('wash') : view?.wash;
  set.wash.setLine(washParam === 'auto' ? autoWash : washParam === undefined || washParam === null ? BOATDECK.bowX : Number(washParam));
  set.chairs.setSlide(pick('slide', 0));
  set.lights.setPower(pick('power', 1));
  set.lights.setFlicker(pick('flicker', 0.25));
  set.lantern.setLit(pick('lantern', 1));

  // timed events, relative to the moment of the shot (t + the view's own lead time)
  const lead = Math.max(3, pick('fire', 0), pick('burst', 0)) + 0.5;
  const shotAt = has('t') ? DEBUG.t : lead;
  const pending = [];
  const at = (sec, fn) => pending.push({ at: Math.max(0, shotAt - sec), fn });
  if (pick('fire', 0) > 0) at(pick('fire', 0), () => set.rocket.fire());
  if (pick('burst', 0) > 0) at(pick('burst', 0), () => set.stairDoor.burst());
  if (pick('buck', 0) > 0) at(0.12, () => set.stairDoor.buck(pick('buck', 1)));
  if (pick('jolt', 0) > 0) at(0.3, () => set.boat.jolt(pick('jolt', 1)));

  // ---- stand-in figures: one at each anchor, six in the crowd, the boy in the boat
  const figures = [];
  if (DEBUG.flag('figs', !!view && view.figs !== 0)) {
    const mod = await import('../../characters/Humanoid.js').catch(() => null);
    if (mod) {
      const cam = view?.pos;
      const place = (preset, parent, x, z, ry, clip = 'idle', seed = 1, y = 0) => {
        // nobody stands in the lens
        if (cam && parent === set.group && Math.hypot(x - cam[0], z - cam[2]) < 1.3) return null;
        try {
          const h = new mod.Humanoid({ preset, seed });
          h.group.position.set(x, y, z);
          h.group.rotation.y = ry;
          parent.add(h.group);
          h.play?.(clip);
          figures.push(h);
          return h;
        } catch (err) {
          console.warn('[boatdeck sandbox] Humanoid failed', err && err.message);
          return null;
        }
      };
      const crewAt = new Set(['officer', 'handRope', 'boatOfficer']);
      let seed = 3;
      for (const [name, a] of Object.entries(A)) {
        if (name === 'start' || name === 'crowdEdge' || name === 'crowdEnd') continue;
        place(crewAt.has(name) ? 'crew' : name === 'pellRope' ? 'passenger' : 'hero', set.group, a.x, a.z, a.ry, 'idle', seed++);
      }
      // the hero and the boy coming out of the start door
      place('hero', set.group, A.start.x, A.start.z, A.start.ry + 0.6, 'idle', 1);
      place('boy', set.group, A.start.x - 0.7, A.start.z - 0.1, A.start.ry + 0.9, 'idle', 2);
      for (const spot of set.anchors.crowdSpots.children) place('passenger', set.group, spot.position.x, spot.position.z, spot.rotation.y, 'idle', seed++);
      if (set.boat.tilt < 0.05 && !set.boat.isAway) {
        const boy = place('boy', set.boat.seat, 0, 0, 0, 'crouch', 9);
        if (boy) boy.group.position.y = -0.35;
      }
    }
  }

  game.setBloom({ strength: 0.6, radius: 0.6, threshold: 0.8 });

  // ---- the camera
  let camera = null;
  if (view) {
    camera = game.makeCamera(view.fov || 60, 0.05, 3000);
    room.updateMatrixWorld(true);
    camera.position.fromArray(view.pos).applyMatrix4(room.matrixWorld);
    camera.up.set(0, 1, 0);
    camera.lookAt(new THREE.Vector3(...view.look).applyMatrix4(room.matrixWorld));
  }

  const step = (dt, t) => {
    for (const p of pending) {
      if (!p.done && t >= p.at) {
        p.done = true;
        p.fn();
      }
    }
    set.update(dt, t);
    for (const f of figures) f.update?.(dt);
    sea?.update(dt, camera || game.state?.camera);
  };
  const extraT = has('t') ? 0 : view ? lead : 0;
  for (let i = 0; i < Math.round(extraT * 60); i++) step(1 / 60, i / 60);

  return {
    scene,
    camera: camera || undefined,
    view: { position: [30, 32, 34], target: [-6, 12, 0], fov: 55 },
    update(dt, t) {
      step(dt, t + extraT);
    },
    dispose() {
      for (const f of figures) f.dispose?.();
      set.dispose();
      sea?.dispose();
    },
    api: { set, room, scene, figures, sea },
  };
}
