// Sandbox scene for world/opensea: Part 8's set, "Cold Water" - the open sea round the sinking Meridian.
//
//   /sandbox.html?scene=opensea                                  orbit camera over the whole set
//   /sandbox.html?scene=opensea&view=poop&t=2&freeze=1           named camera (see VIEWS below)
//
// Views (each sets its own defaults for the toggles below; any toggle given in the URL wins)
//   poop        on the poop deck behind the rail, what the hero sees before climbing
//   railtop     standing on the top rail, looking down and out
//   ship0 ship35 ship80 ship100   the ship from a swimmer's eye height at the splash point, at sink 0 / .35 / .8 / 1
//   hatch door table              a piece of wreckage from a swimmer's eye height two metres off
//   hatch-top door-top table-top  from on top of it (lying on it, looking on toward the ice)
//   breaker     a breaker coming, from eye height (bage=<s> its age, default 2.4: still rising)
//   curl  bore  the same breaker pitching over (age 4.9) / collapsed into a bore (age 6.4)
//   lifeboat    the empty lifeboat against the ice
//   berg0 berg1 the berg at reveal 0 / 1         dawn0 dawn1   the sky at dawn 0 / 1
//   lastboat    the last boat pulling away        wide          an aerial view of the whole set
//   counter     the stern's raised letters from the water close under the counter (sink 0.5)
// Toggles
//   sink=0..1  lights=0..1  flicker=0..1  reveal=0..1  dawn=0..1  lantern=0..1
//   load=0..1 (the viewed wreck, or all)  breakup=1 (the viewed wreck comes apart at breakat=<s>, default t-0.8)
//   breaker=x,z,strength  a breaker that is bage=<s> old at t   splash=x,z,k  (at t - 0.1)
//   swimmer=0|1 the stand-in swimmer (head and shoulders in a lifebelt)   lying=0|1  a figure lying on the wreck
//   boat=x,z    the last boat's position     move=<m/s> the last boat pulls away from the ship at this speed
//   wake=<m/s>  the swimmer swims +X at this speed (calls wake())   fov=<deg>
// The sandbox's own cam=/look= override the view.

import * as THREE from 'three';
import { OpenSea } from '../../world/opensea/OpenSea.js';
import { OPENSEA } from '../../config.js';

const EYE = 0.42; // a swimmer's eye above the water

const VIEWS = {
  poop: { sink: 0 },
  railtop: { sink: 0 },
  ship0: { sink: 0, swimmer: 1 },
  ship35: { sink: 0.35, swimmer: 1, lights: 0.6 },
  ship80: { sink: 0.8, swimmer: 1, lights: 0 },
  ship100: { sink: 1, swimmer: 1, lights: 0 },
  hatch: { swimmer: 1, wreck: 0 },
  door: { swimmer: 1, wreck: 1 },
  table: { swimmer: 1, wreck: 2 },
  'hatch-top': { wreck: 0, load: 1 },
  'door-top': { wreck: 1, load: 1 },
  'table-top': { wreck: 2, load: 1 },
  breaker: { swimmer: 1, bage: 2.4, reveal: 0.3 },
  curl: { swimmer: 1, bage: 4.9, reveal: 0.3 },
  bore: { swimmer: 1, bage: 6.4, reveal: 0.3 },
  lifeboat: { swimmer: 1, reveal: 0.8, dawn: 0.7 },
  berg0: { swimmer: 1, reveal: 0 },
  berg1: { swimmer: 1, reveal: 1, dawn: 1 },
  dawn0: { dawn: 0 },
  dawn1: { dawn: 1, reveal: 1 },
  lastboat: { swimmer: 1, sink: 0.6, lights: 0 },
  wide: { sink: 0 },
  counter: { sink: 0.5, lights: 0.5 },
};

function standInSwimmer() {
  const g = new THREE.Group();
  g.name = 'StandInSwimmer';
  const skin = new THREE.MeshStandardMaterial({ color: 0xb89480, roughness: 0.6 });
  const coat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.5 });
  const belt = new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.7 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skin);
  head.position.y = 0.28;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), coat);
  hair.position.y = 0.29;
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.22, 4, 10).rotateZ(Math.PI / 2), coat);
  shoulders.position.y = 0.05;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 8, 20).rotateX(Math.PI / 2), belt);
  ring.position.y = 0.02;
  g.add(head, hair, shoulders, ring);
  g.userData.dispose = () => {
    g.traverse((o) => o.geometry?.dispose());
    for (const m of [skin, coat, belt]) m.dispose();
  };
  return g;
}

function standInLying() {
  const g = new THREE.Group();
  g.name = 'StandInLying';
  const coat = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.45 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb89480, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.7, 4, 10).rotateZ(Math.PI / 2), coat);
  body.position.set(0.15, 0.15, 0);
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.75, 4, 8).rotateZ(Math.PI / 2), coat);
  legs.position.set(-0.7, 0.11, 0.08);
  const legs2 = legs.clone();
  legs2.position.z = -0.12;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skin);
  head.position.set(0.82, 0.16, 0.05);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.55, 3, 6).rotateZ(Math.PI / 2 - 0.3), coat);
  arm.position.set(0.5, 0.12, 0.3);
  g.add(body, legs, legs2, head, arm);
  g.userData.dispose = () => {
    g.traverse((o) => o.geometry?.dispose());
    coat.dispose();
    skin.dispose();
  };
  return g;
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const os = new OpenSea(game);
  os.attach(scene);
  const viewName = DEBUG.str('view', '');
  const V = VIEWS[viewName] || {};
  const num = (k, d) => (DEBUG.params.has(k) ? DEBUG.num(k, d) : (V[k] ?? d));
  const T = DEBUG.t;

  os.ship.setSink(num('sink', 0));
  os.ship.setLights(num('lights', 1));
  os.ship.exterior.setFlicker(num('flicker', 0));
  os.berg.setReveal(num('reveal', 0));
  os.setDawn(num('dawn', 0));
  os.lastBoat.setLantern(num('lantern', 1));

  const wi = V.wreck;
  const pieces = wi === undefined ? os.wreckage : [os.wreckage[wi]];
  if (DEBUG.params.has('load') || V.load !== undefined) for (const p of pieces) p.setLoad(num('load', 0));
  const pending = [];
  if (DEBUG.flag('breakup', false)) {
    const at = DEBUG.num('breakat', Math.max(0, T - 0.8));
    for (const p of pieces) pending.push({ at, fn: () => p.breakUp() });
  }
  const bage = num('bage', null);
  let brk = DEBUG.vec('breaker');
  if (!brk && bage !== null) brk = [214, 0, 1];
  if (brk) {
    const age = bage ?? 2.4;
    pending.push({ at: Math.max(0, T - age), fn: () => os.breakers.spawn(brk[0], brk[1] ?? 0, brk[2] ?? 1) });
  }
  if (DEBUG.params.has('splash')) {
    const s = (DEBUG.str('splash') || '').split(',').map(parseFloat);
    pending.push({ at: Math.max(0, T - 0.1), fn: () => os.splash(s[0], os.getHeightAt(s[0], s[1]), s[1], s[2] ?? 1) });
  }
  const boat = DEBUG.vec('boat');
  if (boat) {
    os.lastBoat.x = boat[0];
    os.lastBoat.z = boat[1];
  }
  const move = DEBUG.num('move', viewName === 'lastboat' ? 1.4 : 0);
  const wakeSpeed = DEBUG.num('wake', 0);

  // ---- the camera
  const camera = game.makeCamera(DEBUG.num('fov', 58), 0.05, 7000);
  const swimmer = num('swimmer', 0) ? standInSwimmer() : null;
  if (swimmer) scene.add(swimmer);
  const lying = DEBUG.flag('lying', false) && wi !== undefined ? standInLying() : null;
  if (lying) {
    const p = os.wreckage[wi];
    lying.position.y = p.free + 0.02;
    lying.rotation.y = 0.05;
    p.object.add(lying);
  }
  const tmp = new THREE.Vector3();
  const look = new THREE.Vector3();
  const seaY = (x, z) => os.getHeightAt(x, z);
  // a swimmer's eye at (x, z) looking at (lx, ly, lz); the stand-in swimmer two metres ahead of it
  const water = (x, z, lx, ly, lz) => {
    const dx = lx - x;
    const dz = lz - z;
    const d = Math.hypot(dx, dz) || 1;
    camera.position.set(x, seaY(x, z) + EYE + 0.25, z);
    look.set(lx, ly, lz);
    if (swimmer) {
      // two metres ahead and a little to the right, so the stand-in never hides the subject
      const sx = x + (dx / d) * 2.1 - (dz / d) * 0.95;
      const sz = z + (dz / d) * 2.1 + (dx / d) * 0.95;
      swimmer.position.set(sx, seaY(sx, sz), sz);
      swimmer.rotation.y = Math.atan2(dx, dz);
    }
  };
  const world = (o) => o.getWorldPosition(new THREE.Vector3());
  const place = () => {
    os.group.updateMatrixWorld(true);
    switch (viewName) {
      case 'poop': {
        const d = world(os.rail.deck);
        const top = world(os.rail.top);
        const out = top.clone().sub(d).setY(0).normalize();
        camera.position.copy(d).addScaledVector(out, -1.9).setY(d.y + 1.62);
        look.copy(top).addScaledVector(out, 6).setY(top.y - 1.6);
        break;
      }
      case 'railtop': {
        const top = world(os.rail.top);
        const d = world(os.rail.deck);
        const out = top.clone().sub(d).setY(0).normalize();
        // along the rail toward her stern, down the curve of the counter to the sea
        const line = os._rail.line;
        const tip = os.ship.group.localToWorld(new THREE.Vector3(line[(line.length - 1) / 2].x, line[0].y, 0));
        camera.position.copy(top).setY(top.y + 1.62).addScaledVector(out, 0.15);
        look.copy(top).addScaledVector(out, 12).add(tip.clone().sub(top).multiplyScalar(0.8)).setY(top.y + 1.62 - 4.6);
        break;
      }
      case 'ship0':
      case 'ship35':
      case 'ship80': {
        const st = world(os.ship.stern);
        const k = os.ship.sink;
        water(OPENSEA.splash.x + 4, OPENSEA.splash.z + 3, st.x - 20 - 40 * k, k > 0.6 ? st.y * 0.45 : 6 + 4 * k, st.z + 8);
        break;
      }
      case 'ship100':
        water(OPENSEA.splash.x + 2, OPENSEA.splash.z + 2, os.ship.wreck.x, 1.5, os.ship.wreck.z);
        break;
      case 'counter': {
        // close under her stern, looking up at the name, the rudder and the screws as she lifts
        const st = world(os.ship.stern);
        const aft = new THREE.Vector3(Math.cos(OPENSEA.ship.heading), 0, -Math.sin(OPENSEA.ship.heading));
        water(st.x + aft.x * 16 + 4, st.z + aft.z * 16 - 6, st.x - aft.x * 4, st.y - 2, st.z - aft.z * 4);
        break;
      }
      case 'hatch':
      case 'door':
      case 'table': {
        const p = os.wreckage[wi];
        water(p.x - 2.0, p.z + 0.4, p.x, seaY(p.x, p.z) + 0.05, p.z);
        break;
      }
      case 'hatch-top':
      case 'door-top':
      case 'table-top': {
        const p = os.wreckage[wi];
        const top = p.object.position.y + p.free;
        camera.position.set(p.x - 0.55, top + 0.42, p.z + 0.1);
        look.set(p.x + 40, top - 1.2, p.z - 6);
        break;
      }
      case 'breaker':
      case 'curl':
      case 'bore': {
        const b = os.breakers.list[0];
        const bx = b ? b.x : 205;
        water(bx - 15, 1.5, bx + 10, 0.6, -1);
        break;
      }
      case 'lifeboat': {
        const lb = os.lifeboat;
        water(lb.x - 9, lb.z + 3.5, lb.x + 6, 2.2, lb.z - 1);
        break;
      }
      case 'berg0':
      case 'berg1':
        water(160, 2, OPENSEA.berg.x, 9, OPENSEA.berg.z);
        break;
      case 'dawn0':
      case 'dawn1':
        camera.position.set(60, 1.2, 0);
        look.set(300, 18, -20);
        break;
      case 'lastboat': {
        const lb = os.lastBoat;
        water(lb.x - 9, lb.z - 14, lb.x, 0.9, lb.z);
        break;
      }
      case 'wide':
        camera.position.set(-40, 55, 120);
        look.set(90, 0, -10);
        break;
      default:
        return false;
    }
    camera.lookAt(look);
    return true;
  };
  const fixed = place();

  game.setBloom({ strength: 0.75, radius: 0.65, threshold: 0.72 });

  let swimX = OPENSEA.splash.x;
  return {
    scene,
    camera: fixed ? camera : undefined,
    view: { position: [-60, 40, 110], target: [40, 0, 0], fov: 55 },
    update(dt, t) {
      for (const p of pending) {
        if (!p.done && t >= p.at) {
          p.done = true;
          p.fn();
        }
      }
      if (move > 0) {
        const d = Math.hypot(os.lastBoat.x, os.lastBoat.z) || 1;
        os.lastBoat.x += (os.lastBoat.x / d) * move * dt;
        os.lastBoat.z += (os.lastBoat.z / d) * move * dt;
      }
      if (wakeSpeed > 0) {
        swimX += wakeSpeed * dt;
        os.wake(swimX, 0, wakeSpeed);
      }
      if (fixed) place();
      const cam = fixed ? camera : game.state?.camera;
      os.update(dt, t, cam);
      if (swimmer && !fixed) swimmer.position.y = seaY(swimmer.position.x, swimmer.position.z);
    },
    dispose() {
      swimmer?.userData.dispose();
      lying?.userData.dispose();
      os.dispose();
    },
    api: { os, scene, camera },
  };
}
