// Sandbox: the S.S. Meridian at night on the Seascape, with passengers on the starboard promenade and a lookout in
// the crow's nest for scale.
//
//   /sandbox.html?scene=ship                                     orbit camera
//   &lights=0..1  &flicker=0..1  &speed=0..1  &damage=0..1       ship controls
//   &move=1        sail the group forward at speed x cruise speed with the effects attached to the scene
//   &list=4 &trim=1.5   list to starboard / trim by the bow (degrees)
//   &people=0      hide the stand-in people
//
// Useful fixed views (add &t=6&freeze=1):
//   broadside starboard  &cam=0,20,350&look=0,12,0          broadside port  &cam=0,20,-350&look=0,12,0
//   bow three-quarter    &cam=190,4,110&look=40,10,0        stern three-quarter  &cam=-190,14,120&look=-40,10,0
//   promenade aft        &cam=40,14.7,8.9&look=0,14.4,8.9    promenade forward    &cam=-40,14.7,8.9&look=0,14.4,8.9
//   crow's nest          &cam=62.3,28.7,0&look=120,8,0&fov=60
//   impact view          &cam=95,1.5,45&look=76,2,8           aerial               &cam=-160,190,160&look=0,0,0

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { SHIP } from '../../config.js';
import { ShipExterior } from '../../world/ship/ShipExterior.js';

// Other engineers' modules may be mid-edit: load them defensively and fall back to stand-ins.
async function loadOptional(load, name) {
  try {
    const mod = await load();
    return mod[name];
  } catch (err) {
    console.warn(`[sandbox:ship] ${name} unavailable, using a stand-in`, err);
    return null;
  }
}

function fallbackSea(scene) {
  scene.background = new THREE.Color(0x0b1522);
  scene.fog = new THREE.FogExp2(0x0b1522, 0.0018);
  const g = new THREE.Group();
  g.add(new THREE.HemisphereLight(0x3a5684, 0x0b1622, 1.6));
  const moon = new THREE.DirectionalLight(0xb8cbef, 2);
  moon.position.set(-200, 190, -360);
  g.add(moon);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ color: 0x0a1c2b }));
  sea.rotation.x = -Math.PI / 2;
  g.add(sea);
  scene.add(g);
  return { update() {}, dispose: () => g.traverse((o) => o.geometry?.dispose()) };
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const Seascape = await loadOptional(() => import('../../world/seascape/Seascape.js'), 'Seascape');
  let sea;
  try {
    if (!Seascape) throw new Error('no Seascape');
    sea = new Seascape(game);
    sea.attach(scene);
  } catch (err) {
    if (Seascape) console.warn('[sandbox:ship] Seascape failed, using a stand-in', err);
    sea = fallbackSea(scene);
  }

  const ship = new ShipExterior(game);
  scene.add(ship.group);
  if (sea.getHeightAt) ship.setSea(sea);
  applyAttitude(ship.group, DEBUG.num('list', 0) * DEG, DEBUG.num('trim', 0) * DEG);
  ship.setLights(DEBUG.num('lights', 1));
  ship.setFlicker(DEBUG.num('flicker', 0));
  ship.setSpeed(DEBUG.num('speed', 1));
  ship.showDamage(DEBUG.num('damage', 0));
  const moving = DEBUG.flag('move');
  if (moving) ship.attachEffects(scene);

  // stand-in people for scale
  const people = [];
  const Humanoid = DEBUG.flag('people', true) ? await loadOptional(() => import('../../characters/Humanoid.js'), 'Humanoid') : null;
  if (Humanoid) {
    const A = ship.anchors;
    const place = (preset, seed, anchor, clip, offset = [0, 0, 0], ry) => {
      try {
        const h = new Humanoid({ preset, seed });
        h.group.position.copy(anchor.getWorldPosition(new THREE.Vector3()));
        ship.group.worldToLocal(h.group.position);
        h.group.position.x += offset[0];
        h.group.position.y += offset[1];
        h.group.position.z += offset[2];
        h.group.rotation.y = ry ?? anchor.rotation.y + (anchor.parent !== ship.group ? anchor.parent.rotation.y : 0);
        ship.group.add(h.group);
        h.play(clip);
        people.push(h);
      } catch (err) {
        console.warn('[sandbox:ship] Humanoid failed', err);
      }
    };
    place('crew', 3, A.crowsNest, 'lookout');
    const spots = A.railSpots.children;
    place('passenger', 11, spots[2], 'leanRail');
    place('passenger', 12, spots[3], 'leanRail');
    place('passenger', 13, A.promenadeFwd, 'stroll', [-9, 0, 0]);
    place('passenger', 14, A.promenadeFwd, 'stroll', [-14, 0, -0.5], Math.PI / 2);
    place('passenger', 15, A.promenadeFwd, 'talk', [-21, 0, 0.6], -Math.PI / 2);
    place('crew', 16, A.bridgeWing, 'idle');
    place('crew', 17, A.forecastle, 'idle');
  }

  game.setBloom({ strength: 0.8, radius: 0.7, threshold: 0.7 });

  return {
    scene,
    view: { position: [150, 40, 160], target: [0, 12, 0], fov: 50 },
    update(dt, t) {
      if (moving) ship.group.position.x += ship.speed * SHIP.cruiseSpeed * dt;
      ship.update(dt, t);
      for (const p of people) p.update(dt);
      sea.update(dt, game.state?.camera);
    },
    dispose() {
      for (const p of people) p.dispose();
      ship.dispose();
      sea.dispose();
    },
    api: { ship, sea, people, scene },
  };
}
