// Seascape sandbox: the night sea, sky and iceberg, with a dark stand-in hull (196 x 20 x 22 m) at the origin.
//
//   /sandbox.html?scene=seascape
//   /sandbox.html?scene=seascape&cam=-40,2,30&look=-400,40,-700&t=2&freeze=1        low, along the glitter road
//   /sandbox.html?scene=seascape&berg=1&fog=0.004&cam=0,27,0&look=250,12,0&t=2&freeze=1
//
// Parameters:
//   berg=1            the iceberg 250 m ahead (bergx / bergz move it, bergry turns it, bergseed reseeds it)
//   brash=1           a field of brash ice round the iceberg
//   fog=<density>     FogExp2 density (default: the seascape's clear night)
//   waves=<scale>     wave scale (default 1)
//   ship=0            hide the stand-in hull
//   ride=<m/s>        the scene drives its own camera along +X at this speed, starting at from=x,y,z and looking
//                     along dir=x,y,z (use instead of cam / look; combine with t= and freeze=1 for frame pairs)
//   seed=<n>          seascape seed

import * as THREE from 'three';
import { Seascape, Iceberg, IceField } from '../../world/seascape/Seascape.js';
import { PALETTE } from '../../config.js';

function standInShip() {
  const group = new THREE.Group();
  group.name = 'StandInShip';
  const hull = new THREE.Mesh(new THREE.BoxGeometry(196, 20, 22), new THREE.MeshLambertMaterial({ color: PALETTE.hull }));
  hull.position.y = 1; // 9 m draft, 11 m freeboard
  const upper = new THREE.Mesh(new THREE.BoxGeometry(120, 6, 18), new THREE.MeshLambertMaterial({ color: PALETTE.superstructure }));
  upper.position.y = 14;
  // a strip of warm windows so the balance between moonlight and window light can be judged
  const windows = new THREE.Mesh(new THREE.BoxGeometry(110, 1.2, 18.2), new THREE.MeshBasicMaterial({ color: PALETTE.windowGlow }));
  windows.position.y = 14.6;
  group.add(hull, upper, windows);
  return group;
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  const sea = new Seascape(game, { seed: DEBUG.num('seed', 1) });
  sea.attach(scene);
  if (DEBUG.params.has('fog')) sea.setFog({ density: DEBUG.num('fog', 0.0016) });
  sea.setWaveScale(DEBUG.num('waves', 1));

  const ship = DEBUG.flag('ship', true) ? standInShip() : null;
  if (ship) scene.add(ship);

  let berg = null;
  let brash = null;
  if (DEBUG.flag('berg')) {
    berg = new Iceberg({ seed: DEBUG.num('bergseed', 7), sea });
    berg.group.position.set(DEBUG.num('bergx', 250), 0, DEBUG.num('bergz', 0));
    berg.group.rotation.y = DEBUG.num('bergry', 0);
    scene.add(berg.group);
    if (DEBUG.flag('brash')) {
      brash = new IceField({ seed: 5, count: 90, radius: 70, sea });
      brash.group.position.copy(berg.group.position);
      scene.add(brash.group);
    }
  }

  // the ride camera: moves at ship speed so swimming / popping can be checked between two frames
  const rideSpeed = DEBUG.params.has('ride') ? DEBUG.num('ride', 11) : null;
  let camera = null;
  const from = new THREE.Vector3().fromArray(DEBUG.vec('from', [-60, 2, 30]));
  const dir = new THREE.Vector3().fromArray(DEBUG.vec('dir', [1, 0, -0.35])).normalize();
  if (rideSpeed !== null) camera = game.makeCamera(DEBUG.num('fov', 50), 0.5, 6000);

  // the default orbit / fixed cameras come from the sandbox; it needs the camera every frame to centre the sea
  const sandboxCamera = () => camera || game.state?.camera;

  game.setBloom({ strength: 0.8, radius: 0.7, threshold: 0.7 });

  return {
    scene,
    camera: camera || undefined,
    view: { position: [-120, 30, 90], target: [0, 5, -60], fov: 50 },
    update(dt, t) {
      if (camera) {
        camera.position.copy(from).x += rideSpeed * t;
        camera.lookAt(camera.position.x + dir.x * 100, camera.position.y + dir.y * 100, camera.position.z + dir.z * 100);
      }
      sea.update(dt, sandboxCamera());
      berg?.update(dt);
      brash?.update(dt);
    },
    dispose() {
      brash?.dispose();
      berg?.dispose();
      if (ship) {
        ship.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
        ship.removeFromParent();
      }
      sea.dispose();
    },
    api: { sea, berg, brash, ship, scene },
  };
}
