// Flood sandbox: the cabin in a tilted room with the flood water, leaks, a stand-in hero and scripted events.
//
//   /sandbox.html?scene=flood
// Parameters (all optional):
//   water=0.45          surface level (m above the floor centre)
//   tilt=3  trim=1      list / trim in degrees
//   rise=1              animate the level along FLOOD.timeline (and the attitude with it); riseSpeed=10 compresses time
//   leaks=jet,drip,sheet,spray   door-frame jet, ceiling drip, sheet under the door, spray at the porthole
//   jam=2               strength preset for the jet (1 or 2, like the door's jam stages)
//   hero=x,z,ry         stand-in hero at a room-local spot (default: in front of the door); hero=0 hides him
//   event=splash|wake|surge   fire a scripted event at time `at` (default 1 s); use t= to look at it afterwards
//   light=red           dim electric light and switch the water to the red emergency lamp; light=dark: power off
//   float=1             (default) hand the cabin's loose props to the flood
//
// Views worth checking (see the flood module brief):
//   ?scene=flood&water=0.15&tilt=4&trim=1.5&hero=0&cam=-0.6,1.65,1.6&look=0.6,0,-0.6&t=2&freeze=1
//   ?scene=flood&water=0.9&cam=0.25,1.9,1.95&look=0.25,0.9,-0.6&t=2&freeze=1

import * as THREE from 'three';
import { DEG, piecewise } from '../../core/mathx.js';
import { applyAttitude, attitudeAt } from '../../core/attitude.js';
import { CABIN, FLOOD, PALETTE } from '../../config.js';
import { FloodWater } from '../../world/flood/FloodWater.js';

/** The cabin module may be mid-rewrite while this runs: fall back to a plain floor and walls. */
async function makeCabin(game) {
  try {
    const { Cabin } = await import('../../world/cabin/Cabin.js');
    return new Cabin(game);
  } catch (err) {
    console.warn('[flood sandbox] Cabin unavailable, using a stand-in room', err);
    const group = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: PALETTE.carpet });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(CABIN.halfX * 2, 0.05, CABIN.halfZ * 2), mat);
    floor.position.y = -0.025;
    group.add(floor);
    const light = new THREE.PointLight(PALETTE.lampWarm, 12, 0, 2);
    light.position.set(0, 2.3, 0);
    group.add(light, new THREE.AmbientLight(0x404850, 0.6));
    return { group, floatables: [], update() {}, dispose() {}, lights: null };
  }
}

async function makeHero() {
  try {
    const { Humanoid } = await import('../../characters/Humanoid.js');
    return new Humanoid({ preset: 'hero' });
  } catch (err) {
    console.warn('[flood sandbox] Humanoid unavailable, using a capsule', err);
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.3, 4, 10), new THREE.MeshLambertMaterial({ color: 0x8a7a6a }));
    body.position.y = 0.89;
    group.add(body);
    return { group, play() {}, update() {}, dispose() {} };
  }
}

export default async function ({ game, DEBUG }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.Fog(0x0a1416, 6, 22);

  const room = new THREE.Group();
  scene.add(room);
  const rise = DEBUG.flag('rise');
  const riseSpeed = DEBUG.num('riseSpeed', 1);
  const setAttitude = (t) => {
    if (rise) {
      const a = attitudeAt(t * riseSpeed);
      applyAttitude(room, a.list, a.trim);
    } else applyAttitude(room, DEBUG.num('tilt', 3) * DEG, DEBUG.num('trim', 1) * DEG);
  };
  setAttitude(0);

  const cabin = await makeCabin(game);
  room.add(cabin.group);
  try {
    cabin.setState?.('flooding');
  } catch (err) {
    console.warn('[flood sandbox] cabin.setState failed', err);
  }

  const flood = new FloodWater(game, { room });
  scene.add(flood.group);
  if (DEBUG.flag('float', true)) flood.setFloatables(cabin.floatables);
  const baseLevel = DEBUG.num('water', 0.45);
  flood.setLevel(rise ? piecewise(FLOOD.timeline, 0) : baseLevel);

  if (DEBUG.str('light') === 'red') {
    try {
      cabin.lights?.setPower(0.08);
      cabin.lights?.setEmergency(true);
    } catch (err) {
      console.warn('[flood sandbox] cabin lights failed', err);
    }
    flood.setLight({ position: new THREE.Vector3(CABIN.door.centerX, 2.25, -2.05), color: PALETTE.emergencyRed, intensity: 0.55 });
  } else if (DEBUG.str('light') === 'dark') {
    try {
      cabin.lights?.setPower(0);
    } catch (err) {
      console.warn('[flood sandbox] cabin lights failed', err);
    }
    flood.setLight({ intensity: 0 });
  }

  // leaks
  const leakNames = (DEBUG.str('leaks') || '').split(',').filter(Boolean);
  const jam = DEBUG.num('jam', 2);
  const leaks = [];
  for (const name of leakNames) {
    if (name === 'jet') {
      leaks.push(flood.addLeak({ kind: 'jet', position: new THREE.Vector3(-1.06, 1.25, -2.18), direction: new THREE.Vector3(0.12, 0.05, 1), strength: jam >= 2 ? 1 : 0.55 }));
    } else if (name === 'drip') {
      leaks.push(flood.addLeak({ kind: 'drip', position: new THREE.Vector3(0.45, 2.42, -0.35), direction: new THREE.Vector3(0, -1, 0), strength: 1.4 }));
    } else if (name === 'sheet') {
      leaks.push(flood.addLeak({ kind: 'sheet', position: new THREE.Vector3(CABIN.door.centerX, 0.025, -2.17), direction: new THREE.Vector3(0, 0, 1), strength: 1, width: 0.8 }));
    } else if (name === 'spray') {
      leaks.push(flood.addLeak({ kind: 'spray', position: new THREE.Vector3(CABIN.porthole.x - 0.2, CABIN.porthole.y - 0.18, 2.17), direction: new THREE.Vector3(0, -0.25, -1), strength: 0.8 }));
    }
  }

  // stand-in hero
  const heroSpec = DEBUG.str('hero', '-0.2,-0.5,3.1416');
  let hero = null;
  if (heroSpec !== '0') {
    hero = await makeHero();
    const [hx, hz, hry] = heroSpec.split(',').map(Number);
    hero.group.position.set(hx || 0, 0, hz || 0);
    hero.group.rotation.y = Number.isFinite(hry) ? hry : Math.PI;
    room.add(hero.group);
    try {
      hero.play(baseLevel > 0.55 ? 'wadeIdle' : 'idle', { fade: 0 });
    } catch (err) {
      console.warn('[flood sandbox] hero.play failed', err);
    }
  }

  // scripted events
  const event = DEBUG.str('event');
  const at = DEBUG.num('at', 1);
  let fired = false;
  const wakePath = { from: new THREE.Vector2(1.1, 0.9), to: new THREE.Vector2(-1.2, -0.6), speed: 1.4 };
  const wakeLen = wakePath.from.distanceTo(wakePath.to);

  game.setBloom({ strength: 0.4, radius: 0.5, threshold: 0.82 });

  return {
    scene,
    view: { position: [0.4, 2.0, 1.9], target: [-0.8, 0.5, -1.2], fov: 60 },
    update(dt, t) {
      setAttitude(t);
      if (rise) flood.setLevel(piecewise(FLOOD.timeline, t * riseSpeed));
      if (event && !fired && t >= at) {
        fired = true;
        if (event === 'splash') {
          flood.splash(0.3, -0.2, 1);
          flood.splash(-0.9, 0.6, 0.5);
        }
        if (event === 'surge') flood.surge(1);
      }
      if (event === 'wake' && hero && t >= at) {
        const d = Math.min(wakeLen, (t - at) * wakePath.speed);
        const k = d / wakeLen;
        const x = wakePath.from.x + (wakePath.to.x - wakePath.from.x) * k;
        const z = wakePath.from.y + (wakePath.to.y - wakePath.from.y) * k;
        hero.group.position.set(x, 0, z);
        hero.group.rotation.y = Math.atan2(wakePath.to.x - wakePath.from.x, wakePath.to.y - wakePath.from.y);
        flood.wake(x, z, d < wakeLen ? wakePath.speed : 0);
      } else if (hero) {
        // a body standing in the water still has its contact ring and makes small rings
        flood.wake(hero.group.position.x, hero.group.position.z, 0);
      }
      cabin.update?.(dt, t);
      hero?.update(dt);
      flood.update(dt, t);
    },
    dispose() {
      for (const l of leaks) l.remove();
      flood.dispose();
      hero?.dispose();
      cabin.dispose?.();
    },
    api: { cabin, flood, hero, room, leaks },
  };
}
