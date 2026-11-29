// Sandbox scene "player": the hero in the cabin under real keyboard control with the chase camera.
//
//   /sandbox.html?scene=player
//   /sandbox.html?scene=player&pose=mash&water=0.6&tilt=4
//
// Parameters
//   pose=bed|door|mash|wallN|wallS|wallE|wallW|cornerNE|cornerNW|cornerSE|cornerSW|doorway|corridor|centre
//        (or x=..&z=..&h=.. for any spot; N = +Z hull wall, S = -Z door wall, E = +X bow, W = -X)
//   water=0.3        flood surface height above the floor centre (world Y), default 0.3
//   tilt=3           list in degrees (trim is a third of it)
//   door=open        burst the door open (for the corridor)
//   fade=0           keep the hero visible even when the lens is inside him
//   walk=x,z         start a scripted walkTo there after load
// window.__sandbox: { player, cam, hero, cabin, flood, room, teleport(x, z, h), pose(name), setWater(y), info() }

import * as THREE from 'three';
import { DEG } from '../../core/mathx.js';
import { applyAttitude } from '../../core/attitude.js';
import { Cabin } from '../../world/cabin/Cabin.js';
import { FloodWater } from '../../world/flood/FloodWater.js';
import { Humanoid } from '../../characters/Humanoid.js';
import { PlayerController } from '../../player/PlayerController.js';
import { ThirdPersonCamera } from '../../player/ThirdPersonCamera.js';
import { CABIN, HERO, PALETTE } from '../../config.js';

const r = HERO.radius + 0.01;
const hx = CABIN.halfX - r;
const hz = CABIN.halfZ - r;
const A = CABIN.anchors;

// Named test spots: [x, z, heading]
const POSES = {
  centre: [0, 0, Math.PI],
  bed: [A.bedStand.x, A.bedStand.z, A.bedStand.ry],
  door: [A.doorStand.x, A.doorStand.z + 0.9, Math.PI],
  mash: [A.doorStand.x, A.doorStand.z, A.doorStand.ry],
  wallN: [-0.6, hz, Math.PI], // back to the hull wall, facing into the room
  wallS: [0.9, -hz, 0], // back to the door wall
  wallE: [hx, 0.2, -Math.PI / 2], // back to the bow wall
  wallW: [-hx, -1.2, Math.PI / 2], // back to the aft wall (beside the desk)
  cornerNE: [1.5, 0.9, Math.PI * 0.75], // between bed foot and nightstand corner
  cornerNW: [-1.25, hz, Math.PI * 0.75],
  cornerSE: [1.6, -hz, Math.PI * 0.25],
  cornerSW: [-hx, -hz, Math.PI * 0.25],
  doorway: [A.doorStand.x, CABIN.door.wallZ, Math.PI],
  corridor: [A.corridorExit.x - 0.8, A.corridorExit.z, -Math.PI / 2],
};

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.Fog(0x0a1218, 6, 16);

  const room = new THREE.Group();
  room.name = 'RoomRoot';
  scene.add(room);
  const tilt = DEBUG.num('tilt', 3);
  applyAttitude(room, tilt * DEG, (tilt / 3) * DEG);

  const cabin = new Cabin(game);
  room.add(cabin.group);
  cabin.setState?.('flooding');
  if (DEBUG.str('door') === 'open') {
    cabin.door.setOpen(1);
    // Stand-in for the swung-open leaf (the cabin does not collide it yet): hinge at hingeX on the corridor face of
    // the wall, the leaf rotated maxOpenDeg out into the corridor.
    const d = CABIN.door;
    const z0 = d.wallZ - CABIN.wall;
    const a = d.maxOpenDeg * DEG;
    const ex = d.hingeX + Math.cos(a) * d.width;
    const ez = z0 - Math.sin(a) * d.width;
    cabin.collision.addBox({
      min: [Math.min(d.hingeX, ex) - 0.04, 0, ez],
      max: [Math.max(d.hingeX, ex) + 0.04, d.height, z0],
      tag: 'doorLeafOpen',
    });
  }

  // The flood module may be mid-rewrite by its owner: fall back to a flat translucent plane.
  let flood;
  try {
    flood = new FloodWater(game, { room });
    scene.add(flood.group);
    flood.setFloatables?.(cabin.floatables);
  } catch (err) {
    console.warn('[sandbox:player] FloodWater unavailable, using a stand-in plane', err);
    flood = makeStandInWater(scene);
  }
  let waterY = DEBUG.num('water', 0.3);
  flood.setLevel(waterY);

  // Same for the Humanoid: a capsule stand-in keeps the camera and controls testable.
  let hero;
  try {
    hero = new Humanoid({ preset: 'hero' });
  } catch (err) {
    console.warn('[sandbox:player] Humanoid unavailable, using a stand-in capsule', err);
    hero = makeStandInHero();
  }
  room.add(hero.group);

  const player = new PlayerController(game, { humanoid: hero, collision: cabin.collision });
  const camera = game.makeCamera();
  const cam = new ThirdPersonCamera(game, {
    camera,
    collision: cabin.collision,
    room,
    fadeTarget: DEBUG.str('fade') === '0' ? null : hero.group,
  });

  const pose = (name) => {
    const p = POSES[name] || POSES.centre;
    player.teleport(p[0], p[1], p[2]);
    cam.snap();
  };
  const x = DEBUG.num('x', NaN);
  if (Number.isFinite(x)) {
    player.teleport(x, DEBUG.num('z', 0), DEBUG.num('h', Math.PI));
    cam.snap();
  } else pose(DEBUG.str('pose', 'bed'));
  cam.follow(player);
  if (DEBUG.str('pose') === 'mash') player.playAction('brace', { loop: true });
  const walk = (DEBUG.str('walk') || '').split(',').map(Number);
  if (walk.length === 2 && walk.every(Number.isFinite)) player.walkTo(walk[0], walk[1]);

  game.setBloom?.({ strength: 0.35, radius: 0.5, threshold: 0.85 });

  return {
    scene,
    camera,
    update(dt, t) {
      player.waterDepth = flood.depthAt(player.position.x, player.position.z);
      player.update(dt, cam.getYaw());
      hero.update(dt);
      cabin.update(dt, t);
      flood.update(dt, t);
      cam.update(dt);
    },
    dispose() {
      cam.dispose();
      player.dispose();
      flood.dispose();
      hero.dispose();
      cabin.dispose();
    },
    api: {
      player,
      cam,
      hero,
      cabin,
      flood,
      room,
      camera,
      teleport(tx, tz, th) {
        player.teleport(tx, tz, th);
        cam.snap();
      },
      pose,
      setWater(y) {
        waterY = y;
        flood.setLevel(y);
      },
      info() {
        const local = room.worldToLocal(camera.position.clone());
        return {
          x: +player.position.x.toFixed(3),
          z: +player.position.z.toFixed(3),
          heading: +player.heading.toFixed(3),
          speed: +player.speed.toFixed(3),
          moving: player.isMoving,
          running: player.isRunning,
          clip: hero.current,
          depth: +player.waterDepth.toFixed(3),
          camYaw: +cam.yaw.toFixed(3),
          arm: +cam.armLength.toFixed(3),
          squeeze: +cam.squeeze.toFixed(3),
          heroAlpha: cam.heroAlpha,
          camLocal: [+local.x.toFixed(3), +local.y.toFixed(3), +local.z.toFixed(3)],
          stats: player.stats,
          water: waterY,
        };
      },
    },
  };
}

/** Minimal capsule with the Humanoid calls PlayerController uses. */
function makeStandInHero() {
  const mat = new THREE.MeshLambertMaterial({ color: PALETTE.linen });
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, HERO.height - 0.44, 4, 10), mat);
  mesh.position.y = HERO.height / 2;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    current: 'idle',
    play(name) {
      this.current = name;
    },
    playOnce(name) {
      this.current = name;
      return new Promise((resolve) => setTimeout(resolve, 500));
    },
    setSpeed() {},
    duration: () => 0.5,
    update() {},
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
      group.removeFromParent();
    },
  };
}

/** Minimal flat water with the FloodWater calls this scene uses. */
function makeStandInWater(scene) {
  const mat = new THREE.MeshLambertMaterial({ color: PALETTE.floodWater, transparent: true, opacity: 0.7, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), mat);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);
  return {
    group: mesh,
    level: 0,
    setLevel(y) {
      this.level = y;
      mesh.position.y = y;
    },
    depthAt() {
      return Math.max(0, this.level);
    },
    update() {},
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
      mesh.removeFromParent();
    },
  };
}
