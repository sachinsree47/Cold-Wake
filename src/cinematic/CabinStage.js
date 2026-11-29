// CabinStage - the interior set of the opening film: stateroom C-47 with Elias asleep, first calm, then flooding.
//
// The room root is tilted with the ship's attitude and the flood surface stays level with the world, exactly as
// Level 1 does it, so the film's last frame hands over to the level's first.
//   setMood('calm' | 'flooding')      dress the room for a shot (re-seats the loose props, so call it on cuts / seeks)
//   pose(t)                           attitude, water level, lamp flicker (pure functions of the film time)

import * as THREE from 'three';
import { CABIN, FLOOD } from '../config.js';
import { applyAttitude, attitudeAt } from '../core/attitude.js';
import { lerp, piecewise, smoothstep } from '../core/mathx.js';
import { Cabin } from '../world/cabin/Cabin.js';
import { FloodWater } from '../world/flood/FloodWater.js';
import { Humanoid } from '../characters/Humanoid.js';
import { getProfile } from '../core/profile.js';
import { T } from './timeline.js';

const START_LEVEL = FLOOD.timeline[0][1];

export class CabinStage {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070a);
    this.camera = game.makeCamera(50, 0.04, 80);
    this.mood = null;
  }

  build() {
    const { game, scene } = this;
    this.room = new THREE.Group();
    this.room.name = 'RoomRoot';
    scene.add(this.room);
    this.cabin = new Cabin(game);
    this.room.add(this.cabin.group);
    this.flood = new FloodWater(game, { room: this.room });
    scene.add(this.flood.group);

    this.hero = new Humanoid({ preset: 'hero', female: getProfile().gender === 'f' }); // the sleeper is the chosen avatar
    const s = CABIN.anchors.bedStand;
    this.hero.group.position.set(s.x, 0, s.z);
    this.hero.group.rotation.y = s.ry;
    this.room.add(this.hero.group);
    this.hero.play('sleep', { fade: 0 });
    this.hero.setEyesClosed(true);
    this.setMood('calm');
  }

  setMood(mood) {
    this.mood = mood;
    this.cabin.setState(mood);
    this.flood.setFloatables(this.cabin.floatables);
    this._seep?.remove();
    this._seep = null;
    if (mood === 'flooding') {
      this._seep = this.flood.addLeak({
        position: new THREE.Vector3(-1.5, 0.025, -2.17),
        direction: new THREE.Vector3(0, 0, 1),
        kind: 'sheet',
        width: 0.8,
        strength: 0.8,
      });
    }
  }

  /** The water climbs from a dry floor to the level Level 1 starts at. */
  levelAt(t) {
    const k = Math.min(1, Math.max(0, (t - T.flood) / (T.end - T.flood)));
    return lerp(0.04, START_LEVEL, k * (2 - k));
  }

  pose(t) {
    const { cabin, flood, room } = this;
    if (this.mood === 'flooding') {
      const k = smoothstep(T.flood - 2, T.end, t);
      const a = attitudeAt(0);
      applyAttitude(room, lerp(a.list * 0.75, a.list, k), lerp(a.trim * 0.75, a.trim, k));
      const flicker = piecewise([[T.flood, 0.55], [T.flood + 4, 0.3], [T.end, 0.4]], t);
      cabin.lights.setPower(0.85);
      cabin.lights.setFlicker(flicker);
      flood.setLevel(this.levelAt(t));
      flood.setLight({ intensity: 0.85 });
      cabin.setOutsideSea(null);
    } else {
      applyAttitude(room, 0, 0);
      cabin.lights.setPower(1);
      cabin.lights.setFlicker(0);
      flood.setLevel(-0.5);
      flood.setLight({ intensity: 1 });
      cabin.setOutsideSea(null);
    }
  }

  update(dt, t) {
    this.cabin.update(dt, t);
    this.hero.update(dt);
    this.flood.update(dt, t);
  }

  dispose() {
    this._seep?.remove();
    this.hero.dispose();
    this.flood.dispose();
    this.cabin.dispose();
    this.room.removeFromParent();
  }
}
