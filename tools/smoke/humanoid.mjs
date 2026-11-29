// Contract tests for characters/Humanoid.js
//
// Every check runs on BOTH hero variants (the man and the woman share one skeleton), a passenger and a crewman.

import { Humanoid, HUMANOID_CLIPS } from '../../src/characters/Humanoid.js';
import { HERO, SLEEP, DOOR_POSE } from '../../src/config.js';
import { simulate, finite } from './_util.mjs';
import { SWIM, GASP, SURFACE, PLATE, DESK, CRADLE, POST, climbOutOrigin } from '../../src/characters/clips.js';
import { LADDER_CLIMB, SKIFF, PADDLE, PUSH, LIEWALK, LIFTUP, COLLAR, BAIL, STRIKE, lieWalkPalm, liftThroughPath, boardBoatOrigin, wriggleOutOrigin } from '../../src/characters/clips.js';

const LOOPS = ['idle', 'walk', 'run', 'wade', 'wadeIdle', 'sleep', 'brace', 'stroll', 'leanRail', 'talk', 'lookout', 'gripHandle', 'braceWave', 'tread', 'crouchWalk', 'crouch', 'hose', 'keyDesk', 'swim', 'cling',
  // contact and rescue (WP23)
  'ladder', 'reachDown', 'kneelReach', 'axeReady', 'rideBrace', 'duck', 'holdChild', 'gripReach', 'hang', 'rideShoulders', 'piggyback', 'reachUp', 'dangle', 'hugSide',
  // the flooded deck, the hatch, the gale (WP26)
  'swimUnder', 'swimHover', 'gaspPocket', 'haulUnder', 'holdBelt', 'liftEdge', 'pinned', 'pullArm', 'cradleHand', 'windLean', 'windCrouch', 'wireReach', 'wireHaul', 'tieOff'];
const ONE_SHOTS = { wakeUp: [3.5, 9], tryDoor: [0.8, 2.6], ramDoor: [0.25, 0.9], burstThrough: [0.8, 2.6], flinch: [0.4, 2], stumble: [0.8, 3], point: [0.6, 2.5], jump: [0.5, 1.5], pullHandle: [0.3, 0.9], donLifebelt: [1, 2.4], knockdown: [1.5, 2.6], kick: [0.3, 0.9],
  haulUp: [1.2, 1.6], kneelHaul: [1.1, 1.5], axeStrike: [0.35, 0.6], elbowGlass: [0.6, 0.85], leap: [0.8, 1.1], boltDraw: [0.9, 1.2], liftChild: [1.5, 1.7], catchHigh: [0.4, 0.6], landTuck: [0.7, 1.0], shieldFace: [0.5, 0.7], mountShoulders: [1.5, 1.7], cheer: [0.8, 1.0],
  surfaceGasp: [1.3, 1.5], tugBelt: [0.6, 0.8], shoveOver: [0.8, 1.0], climbOut: [1.6, 1.8] };
// the wardrobe boat (WP31)
LOOPS.push('wadePush', 'paddleKneel', 'duckBoat', 'lieWalk', 'strikeUpReady', 'liftThrough', 'sitBoat', 'lieBoat', 'liftedThrough', 'haulCollar', 'bailBoat', 'ladderUp', 'ladderDown');
Object.assign(ONE_SHOTS, { boardBoat: [1.7, 1.9], strikeUp: [0.35, 0.45], wriggleOut: [1.1, 1.3] });
// other parts' clips not yet listed above (added only if absent, so that their own lists may take them over)
for (const n of ['railHaul', 'clingBack']) if (!LOOPS.includes(n)) LOOPS.push(n);
for (const [n, r] of Object.entries({ slideOff: [1.4, 1.6], swingLand: [1.7, 1.9] })) if (!(n in ONE_SHOTS)) ONE_SHOTS[n] = r;
// the leap out of the falling lift car (WP28, the lobby's builder)
LOOPS.push('edgeCrouch', 'edgeCrouchBoy');
Object.assign(ONE_SHOTS, { gateLeap: [2.4, 2.6], gateTumble: [2.3, 2.5] });
const CONTACT_LOOPS = LOOPS.slice(LOOPS.indexOf('ladder'));
const CONTACT_SHOTS = Object.keys(ONE_SHOTS).slice(Object.keys(ONE_SHOTS).indexOf('haulUp'));
const BONES = ['head', 'chest', 'hips', 'handL', 'handR', 'footL', 'footR'];

const VARIANTS = [
  ['hero:m', { preset: 'hero' }],
  ['hero:f', { preset: 'hero', female: true }],
  ['passenger', { preset: 'passenger', seed: 3 }],
  ['crew', { preset: 'crew', seed: 3 }],
];

// brief 5.4: proportions of the 1.78 m hero, [min, max] in metres (crotch: share of the height)
const PROPORTIONS = {
  'hero:m': { headHeight: [0.23, 0.24], shoulderWidth: [0.44, 0.46], waistWidth: [0.3, 0.32], hipWidth: [0.33, 0.35], crotch: [0.47, 0.49] },
  'hero:f': { headHeight: [0.22, 0.23], shoulderWidth: [0.38, 0.4], waistWidth: [0.25, 0.27], hipWidth: [0.35, 0.37], crotch: [0.48, 0.5] },
};
const BUDGET = { hero: 8000, passenger: 3500, crew: 3500 };

const mesh = (h, name) => {
  let found = null;
  h.group.traverse((o) => {
    if (o.isMesh && o.name === name) found = o;
  });
  return found;
};

/**
 * WP23: hand / foot targets, mounts, arm poses and the contact clips, on every preset (the boy included), and the
 * contacts between a hero and the boy.
 */
async function contactChecks(t) {
  const { THREE } = t;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const presets = [...VARIANTS, ['boy', { preset: 'boy' }]];
  for (const [name, opts] of presets) {
    const h = new Humanoid(opts);
    const scene = new THREE.Scene();
    scene.add(h.group);
    h.group.position.set(1.2, 0.3, -0.7);
    h.group.rotation.y = 0.6;
    h.group.updateMatrixWorld(true);

    // every contact clip, at several act / aim values, keeps every bone finite
    let sane = true;
    for (const clip of [...CONTACT_LOOPS, ...CONTACT_SHOTS]) {
      if (CONTACT_LOOPS.includes(clip)) h.play(clip, { fade: 0.1 });
      else h.playOnce(clip, { fade: 0.1 });
      for (let i = 0; i < 24; i++) {
        h.setAct((i % 6) / 5);
        h.setAim(-60 + i * 6, -30 + i * 5);
        h.update(1 / 20);
        for (const b of BONES) if (!finite(h.getBonePosition(b, v))) sane = false;
      }
    }
    h.setAct(0);
    h.setAim(0, 0);
    t.ok(sane, `${name}: the ${CONTACT_LOOPS.length + CONTACT_SHOTS.length} contact clips pose without a NaN at every act / aim`);

    // hand targets: reached within 2 cm wherever they are in reach (from idle and from walk), eased out on release
    for (const base of ['idle', 'walk']) {
      h.play(base, { fade: 0 });
      h.update(0.05);
      let worst = 0;
      let where = '';
      for (const side of ['L', 'R']) {
        const s = side === 'L' ? 1 : -1;
        h.group.updateMatrixWorld(true);
        const shoulder = h._joints[side === 'L' ? 6 : 10].getWorldPosition(new THREE.Vector3());
        const reach = h.height * 0.32;
        for (const d of [[0, -0.3, 1], [s, -0.5, 0.3], [0.2 * s, 0.6, 0.6], [s * 0.6, -0.9, 0.2], [-0.3 * s, -0.2, 0.9]]) {
          const target = new THREE.Vector3(d[0], d[1], d[2]).normalize().multiplyScalar(reach * 0.75).applyQuaternion(h.group.quaternion).add(shoulder);
          h.setHandTarget(side, target, { blend: 0.15 });
          await simulate(0.35, (dt) => h.update(dt));
          const e = Math.max(h.handError(side), h.getBonePosition(side === 'L' ? 'handL' : 'handR', v).distanceTo(target));
          if (e > worst) {
            worst = e;
            where = `${side} ${d.join(',')}`;
          }
        }
        h.setHandTarget(side, null);
      }
      t.ok(worst < 0.02, `${name}: hand targets in reach are met within 2 cm over ${base} (worst ${(worst * 100).toFixed(2)} cm, ${where})`);
    }
    // eased: half way through the blend the hand is between the clip and the target
    h.play('idle', { fade: 0 });
    await simulate(0.2, (dt) => h.update(dt));
    const rest = h.getBonePosition('handR', new THREE.Vector3());
    const goal = rest.clone().add(new THREE.Vector3(0, 0.25, 0.2).multiplyScalar(h.height / 1.78).applyQuaternion(h.group.quaternion));
    h.setHandTarget('R', goal, { blend: 0.3, grip: 1 });
    await simulate(0.15, (dt) => h.update(dt));
    const mid = h.getBonePosition('handR', v).distanceTo(goal);
    await simulate(0.4, (dt) => h.update(dt));
    t.ok(mid > 0.03 && h.handError('R') < 0.02, `${name}: setHandTarget eases in (${(mid * 100).toFixed(1)} cm left half way, ${(h.handError('R') * 100).toFixed(2)} at the end)`);
    t.ok(h.grip[1] > 0.95, `${name}: opts.grip closes the hand (${h.grip[1].toFixed(2)})`);
    // the caller may keep moving the vector
    goal.x += 0.05;
    goal.y -= 0.04;
    h.update(1 / 60);
    t.ok(h.handError('R') < 0.02, `${name}: a target moved by the caller is followed the next frame (${(h.handError('R') * 100).toFixed(2)} cm)`);
    h.setHandTarget('R', null);
    await simulate(0.5, (dt) => h.update(dt));
    t.ok(h.getBonePosition('handR', v).distanceTo(rest) < 0.04 && h.handError('R') === 0, `${name}: null gives the arm back to the clip (${(v.distanceTo(rest) * 100).toFixed(1)} cm from where it was)`);
    // palm direction
    const palmGoal = h.getBonePosition('chest', new THREE.Vector3()).add(new THREE.Vector3(-0.15, -0.1, 0.35).multiplyScalar(h.height / 1.78).applyQuaternion(h.group.quaternion));
    const up = new THREE.Vector3(0, 1, 0);
    h.setHandTarget('R', palmGoal, { blend: 0, palm: up });
    h.update(1 / 60);
    const m = h.mount('handR');
    const zAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion()));
    t.ok(h.handError('R') < 0.02 && zAxis.dot(up) > 0.9, `${name}: opts.palm turns the palm (palm normal . wanted = ${zAxis.dot(up).toFixed(2)})`);
    h.setHandTarget('R', null, { blend: 0 });
    // out of reach: the arm points at it
    const far = h.getBonePosition('chest', new THREE.Vector3()).add(new THREE.Vector3(-3, 0.5, 2).applyQuaternion(h.group.quaternion));
    h.setHandTarget('R', far, { blend: 0 });
    h.update(1 / 60);
    h._joints[10].getWorldPosition(w);
    const toHand = h.getBonePosition('handR', v).clone().sub(w).normalize();
    const toFar = far.clone().sub(w).normalize();
    t.ok(toHand.dot(toFar) > 0.97 && h.handError('R') > 1, `${name}: out of reach, the arm straightens toward the target (cos ${toHand.dot(toFar).toFixed(3)})`);
    h.setHandTarget('R', null, { blend: 0 });
    h.update(1 / 60);

    // foot targets
    h.play('idle', { fade: 0 });
    h.update(0.05);
    const ankle = h.getBonePosition('footL', new THREE.Vector3());
    const fGoal = ankle.clone().add(new THREE.Vector3(0.02, 0.25, 0.15).multiplyScalar(h.height / 1.78).applyQuaternion(h.group.quaternion));
    h.setFootTarget('L', fGoal, { blend: 0.1 });
    await simulate(0.3, (dt) => h.update(dt));
    t.ok(h.getBonePosition('footL', v).distanceTo(fGoal) < 0.02, `${name}: setFootTarget puts the ankle there (${(v.distanceTo(fGoal) * 100).toFixed(2)} cm)`);
    h.setFootTarget('L', null, { blend: 0 });
    h.update(1 / 60);

    // mounts follow the body (and the group), every frame
    h.play('walk', { fade: 0 });
    let follow = 0;
    const mounts = ['shoulders', 'back', 'handL', 'handR', 'belt', 'beltBack'].map((n) => [n, h.mount(n)]);
    for (let i = 0; i < 30; i++) {
      h.group.position.x += 0.02;
      h.group.updateMatrixWorld(true);
      h.update(1 / 30);
      follow = Math.max(follow, h.mount('handR').getWorldPosition(v).distanceTo(h.getBonePosition('handR', w)));
      follow = Math.max(follow, h.mount('handL').getWorldPosition(v).distanceTo(h.getBonePosition('handL', w)));
    }
    t.ok(follow < 0.002, `${name}: mount('handL' / 'handR') stays on the palm while walking (${(follow * 1000).toFixed(2)} mm)`);
    const local = (o) => h.group.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const [sh, bk, , , belt, bb] = mounts.map(([, o]) => local(o));
    const chest = h.group.worldToLocal(h.getBonePosition('chest', new THREE.Vector3()));
    const head = h.group.worldToLocal(h.getBonePosition('head', new THREE.Vector3()));
    t.ok(sh.y > chest.y && sh.y < head.y && Math.abs(sh.x) < 0.05, `${name}: mount('shoulders') sits at the base of the neck (y ${sh.y.toFixed(2)})`);
    t.ok(bk.z < chest.z - 0.06 && bk.y > chest.y - 0.15 && bk.y < sh.y, `${name}: mount('back') is on the upper back (z ${(bk.z - chest.z).toFixed(2)} behind the chest)`);
    t.ok(belt.x > 0.08 && belt.y > 0.5 * h.height && belt.y < 0.66 * h.height, `${name}: mount('belt') is on the left hip (${belt.x.toFixed(2)}, ${belt.y.toFixed(2)})`);
    const hipsL = h.group.worldToLocal(h.getBonePosition('hips', new THREE.Vector3()));
    const bbZ = new THREE.Vector3(0, 0, 1).applyQuaternion(h.mount('beltBack').quaternion);
    t.ok(Math.abs(bb.x) < 0.04 && Math.abs(bb.y - belt.y) < 0.03 && bb.z < hipsL.z - 0.06 && bbZ.z < -0.8, `: mount('beltBack') is on the small of the back at the belt (z ${(bb.z - hipsL.z).toFixed(2)} behind the hips, +Z out of the back)`);
    t.ok(h.mount('shoulders') === mounts[0][1] && mounts[0][1].parent === h.group, `${name}: a mount is made once, a child of the group`);

    // arm poses blend in and out, and hand targets win over them
    h.play('walk', { fade: 0 });
    h.update(0.1);
    const free = h.getBonePosition('handL', new THREE.Vector3());
    h.setArmPose('carryShoulders', { blend: 0.25 });
    h.update(0.1);
    const partway = h.getBonePosition('handL', new THREE.Vector3());
    await simulate(0.4, (dt) => h.update(dt));
    const held = h.getBonePosition('handL', new THREE.Vector3());
    const hc = h.group.worldToLocal(held.clone());
    t.ok(partway.distanceTo(free) > 0.01 && partway.distanceTo(held) > 0.01 && hc.y > 0.58 * h.height && hc.z > 0.08, `${name}: setArmPose('carryShoulders') blends in, the hands up in front of the chest (where a riding child's shins are) (${hc.y.toFixed(2)} m)`);
    h.setArmPose(null, { blend: 0.25 });
    await simulate(0.5, (dt) => h.update(dt));
    t.ok(h.group.worldToLocal(h.getBonePosition('handL', v)).y < 0.6 * h.height, `${name}: setArmPose(null) gives the arms back to the clip`);
    h.setArmPose('carryCage', { blend: 0 });
    h.update(1 / 60);
    t.ok(h.grip[0] > 0.85 && h.armPose === 'carryCage', `${name}: carryCage closes the left fist (${h.grip[0].toFixed(2)})`);
    h.setArmPose('axeCarry', { blend: 0 });
    h.update(1 / 60);
    t.ok(h.grip[1] > 0.85, `${name}: axeCarry closes the right fist`);
    const tgt = h.getBonePosition('chest', new THREE.Vector3()).add(new THREE.Vector3(-0.1, 0.1, 0.3).multiplyScalar(h.height / 1.78).applyQuaternion(h.group.quaternion));
    h.setHandTarget('R', tgt, { blend: 0 });
    h.update(1 / 60);
    t.ok(h.handError('R') < 0.02, `${name}: a hand target wins over an arm pose`);
    h.setHandTarget('R', null, { blend: 0 });
    h.setArmPose(null, { blend: 0 });
    h.update(1 / 60);
    t.noThrow(() => h.dispose(), `${name}: dispose with mounts and targets`);
    t.ok(!h.group.parent, `${name}: dispose removes the group`);
  }

  // the two figures together: a boy on a hero's shoulders, on his back, the hands that hold them
  for (const female of [false, true]) {
    const tag = female ? 'hero:f' : 'hero:m';
    const hero = new Humanoid({ preset: 'hero', female });
    const boy = new Humanoid({ preset: 'boy' });
    const scene = new THREE.Scene();
    scene.add(hero.group, boy.group);
    hero.group.position.set(0.4, 0, 0.3);
    hero.group.rotation.y = -0.5;
    const ride = async (adultClip, mountName, boyClip, pose, seconds = 0.6) => {
      hero.play(adultClip, { fade: 0 });
      boy.play(boyClip, { fade: 0 });
      hero.setArmPose(pose, { blend: 0 });
      const m = hero.mount(mountName);
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      await simulate(seconds, (dt) => {
        hero.group.updateMatrixWorld(true);
        hero.update(dt);
        m.matrixWorld.decompose(p, q, s);
        boy.group.position.copy(p);
        boy.group.quaternion.copy(q);
        boy.group.updateMatrixWorld(true);
        boy.update(dt);
      });
    };
    const shin = (side) => {
      const j = boy._joints[side === 'L' ? 14 : 17];
      boy.group.updateMatrixWorld(true);
      return j.localToWorld(new THREE.Vector3(0, -0.2, 0.04));
    };
    for (const clip of ['idle', 'walk', 'wade']) {
      await ride(clip, 'shoulders', 'rideShoulders', 'carryShoulders', 0.9);
      const dl = hero.getBonePosition('handL', v).distanceTo(shin('L'));
      const dr = hero.getBonePosition('handR', v).distanceTo(shin('R'));
      t.ok(Math.max(dl, dr) < 0.07, `${tag} ${clip}: carryShoulders hands are on the riding boy's shins (${(dl * 100).toFixed(1)}, ${(dr * 100).toFixed(1)} cm)`);
      // his palms on top of the adult's head
      const headTop = hero.getBonePosition('head', new THREE.Vector3());
      const up = new THREE.Vector3(0, 0.1, 0).applyQuaternion(hero._joints[4].getWorldQuaternion(new THREE.Quaternion()));
      headTop.add(up);
      const pl = boy.getBonePosition('handL', v).distanceTo(headTop);
      const pr = boy.getBonePosition('handR', v).distanceTo(headTop);
      t.ok(Math.max(pl, pr) < 0.12, `${tag} ${clip}: the boy's hands rest on top of the adult's head (${(pl * 100).toFixed(1)}, ${(pr * 100).toFixed(1)} cm from the crown)`);
      const seat = boy.getBonePosition('hips', v);
      t.ok(seat.y > hero.getBonePosition('chest', w).y + 0.2, `${tag} ${clip}: the boy sits above the adult's shoulders`);
    }
    // on the back while the adult hangs and swings
    hero.setArmPose(null, { blend: 0 });
    let worst = 0;
    for (const pitch of [-25, 0, 20, 45]) {
      hero.setAim(0, pitch);
      await ride('hang', 'back', 'piggyback', null, 0.3);
      const neck = hero.getBonePosition('chest', new THREE.Vector3());
      const d = Math.max(boy.getBonePosition('handL', v).distanceTo(neck), boy.getBonePosition('handR', v).distanceTo(neck));
      worst = Math.max(worst, d);
    }
    t.ok(worst < 0.32, `${tag} hang: the boy's clasped hands stay at the adult's chest through the swing (worst ${(worst * 100).toFixed(0)} cm from the chest joint)`);
    hero.setAim(0, 0);
    await ride('idle', 'back', 'piggyback', 'piggyback', 0.6);
    const thigh = (j) => boy._joints[j].localToWorld(new THREE.Vector3(0, -0.2, 0));
    const tl = hero.getBonePosition('handL', v).distanceTo(thigh(13));
    const tr = hero.getBonePosition('handR', v).distanceTo(thigh(16));
    t.ok(Math.max(tl, tr) < 0.1, `${tag}: the piggyback hands are under the boy's thighs (${(tl * 100).toFixed(1)}, ${(tr * 100).toFixed(1)} cm)`);
    hero.dispose();
    boy.dispose();
  }
}

/**
 * WP26: the boy towed on the adult's belt through the stroke, the heights the level relies on, and hand targets
 * reached where the clips say they can be.
 */
async function wp26Checks(t) {
  const { THREE } = t;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  // the boy's hands on mount('beltBack') through swimUnder at three pitches (his group: the mount's position, the
  // adult's yaw; his aim pitch = the adult's)
  for (const female of [false, true]) {
    const tag = female ? 'hero:f' : 'hero:m';
    const a = new Humanoid({ preset: 'hero', female });
    const b = new Humanoid({ preset: 'boy' });
    a.setLifebelt(true);
    a.group.position.set(0.5, 1.3, -0.4);
    a.group.rotation.y = 0.7;
    a.play('swimUnder', { fade: 0 });
    b.play('holdBelt', { fade: 0 });
    const m = a.mount('beltBack');
    for (const pitch of [-40, 0, 40]) {
      a.setAim(0, pitch);
      b.setAim(0, pitch);
      let worst = 0;
      let clear = 9;
      await simulate(SWIM.cycle, () => {
        a.group.updateMatrixWorld(true);
        a.update(1 / 60);
        m.matrixWorld.decompose(p, q, s);
        b.group.position.copy(p);
        b.group.rotation.set(0, a.group.rotation.y, 0);
        b.group.updateMatrixWorld(true);
        b.update(1 / 60);
        const mid = b.getBonePosition('handL', v).add(b.getBonePosition('handR', w)).multiplyScalar(0.5);
        worst = Math.max(worst, mid.distanceTo(p));
        // the adult's knees and ankles against the boy's hips, knees and ankles
        for (const j of [14, 15, 17, 18]) {
          a._joints[j].getWorldPosition(v);
          for (const k of [0, 14, 15, 17, 18]) clear = Math.min(clear, v.distanceTo(b._joints[k].getWorldPosition(w)));
        }
      });
      t.ok(worst < 0.03, `${tag} swimUnder pitch ${pitch}: the boy's hands stay on mount('beltBack') through the stroke (worst ${(worst * 100).toFixed(1)} cm)`);
      t.ok(clear > 0.14, `${tag} swimUnder pitch ${pitch}: the adult's kicking legs keep clear of the boy (closest joints ${(clear * 100).toFixed(0)} cm)`);
    }
    a.dispose();
    b.dispose();
  }

  // heights the level puts the water and the ceiling by (origin = the middle of the trunk)
  const h = new Humanoid({ preset: 'hero' });
  const scene = new THREE.Scene();
  scene.add(h.group);
  const mouth = () => h.group.worldToLocal(h._joints[4].localToWorld(v.set(0, -0.055, 0.085))).y;
  for (const k of [0, 1]) {
    h.setAct(k);
    h.play('gaspPocket', { fade: 0, restart: true });
    let lo = 9;
    await simulate(2.6, () => {
      h.update(1 / 60);
      lo = Math.min(lo, mouth());
    });
    const palm = h.group.worldToLocal(h.getBonePosition('handL', w));
    t.ok(Math.abs(lo - GASP.mouth) < 0.02 && lo > 0.26, `gaspPocket act ${k}: the mouth is ${lo.toFixed(3)} above the origin (GASP.mouth ${GASP.mouth}, the level needs > 0.26)`);
    t.ok(Math.abs(palm.y - GASP.palm) < 0.01 && palm.y < GASP.ceiling, `gaspPocket act ${k}: the raised palm at ${palm.y.toFixed(3)} (GASP.palm ${GASP.palm}), under the ceiling at ${GASP.ceiling}`);
  }
  h.setAct(0);
  h.playOnce('surfaceGasp', { fade: 0 });
  let lo = 9;
  await simulate(1.4, (dt, tt) => {
    h.update(dt);
    if (tt > 0.3) lo = Math.min(lo, mouth());
  });
  t.ok(lo > 0.26 && lo > SURFACE.y, `surfaceGasp: the mouth stays above 0.26 (and the surface at ${SURFACE.y}) after 0.3 s (lowest ${lo.toFixed(3)})`);
  const trunkEnd = h._joints[2].localToWorld(new THREE.Vector3(0, -0.04, 0));
  h.play('tread', { fade: 0 });
  h.update(0);
  h.group.position.y -= SURFACE.treadTrunk;
  h.update(0);
  t.ok(h._joints[2].localToWorld(new THREE.Vector3(0, -0.04, 0)).distanceTo(trunkEnd) < 0.03, 'surfaceGasp: hands over to tread (group lowered by SURFACE.treadTrunk) without a jump');
  h.group.position.y = 0;

  // hand targets reached where the clips say they can be
  const reach = async (clip, side, pts, act = 0.5, tol = 0.02) => {
    h.setAct(act);
    h.play(clip, { fade: 0 });
    const T = new THREE.Vector3();
    h.setHandTarget(side, T, { blend: 0 });
    let worst = 0;
    for (const pt of pts) {
      T.set(pt[0], pt[1], pt[2]);
      await simulate(0.3, () => h.update(1 / 60));
      worst = Math.max(worst, h.handError(side));
    }
    h.setHandTarget(side, null, { blend: 0 });
    h.update(1 / 60);
    t.ok(worst < tol, `${clip}: the ${side} hand meets targets ${JSON.stringify(pts.length > 3 ? `${pts.length} points` : pts)} (worst ${(worst * 100).toFixed(1)} cm)`);
  };
  for (const y of [PLATE.y0, (PLATE.y0 + PLATE.y1) / 2, PLATE.y1]) {
    for (const side of ['L', 'R']) await reach('liftEdge', side, [[(side === 'L' ? 1 : -1) * PLATE.half, y, PLATE.z]], 0.5);
  }
  await reach('pinned', 'R', [DESK.hand, [-0.2, 0.8, 0.7], [-0.1, 0.8, 0.8]]);
  const grid = [];
  for (const y of [1.2, 1.45, 1.7]) for (const a of [-90, -45, 0, 45, 90]) for (const d of [0.3, 0.8]) grid.push([Math.sin((a * Math.PI) / 180) * d, y, Math.cos((a * Math.PI) / 180) * d]);
  for (const a of [-60, 0, 60]) grid.push([Math.sin((a * Math.PI) / 180) * 0.3, 2.1, Math.cos((a * Math.PI) / 180) * 0.3]);
  await reach('wireReach', 'R', grid, 1, 0.03);
  const circle = [];
  for (let i = 0; i < 6; i++) circle.push([0.11 * Math.sin(i), POST.y - 0.05, POST.z - 0.11 * Math.cos(i)]);
  await reach('tieOff', 'R', circle, 0);
  await reach('windCrouch', 'R', [[-0.12, 0.1, 0.64], [0.05, 0.08, 0.55]]);
  await reach('haulUnder', 'L', [[0.14, 0.12, 0.42], [-0.1, 0.08, 0.32]]);
  for (const side of ['L', 'R']) await reach('wireHaul', side, [[0, 1.22, -0.02], [0, 1.25, 0.18]]);
  // cradleHand: the tapping fingertip on the ledge at act 1
  h.setAct(1);
  h.play('cradleHand', { fade: 0 });
  h.update(0.1);
  const tip = h.group.worldToLocal(h._joints[8].localToWorld(v.set(0, -0.174, 0.0295)));
  t.ok(tip.distanceTo(w.fromArray(CRADLE.tap)) < 0.02, `cradleHand act 1: the index fingertip is on CRADLE.tap (${(tip.distanceTo(w) * 100).toFixed(1)} cm)`);
  h.setAct(0);
  h.update(0.1);
  const up = h.group.worldToLocal(h._joints[8].localToWorld(v.set(0, -0.174, 0.0295)));
  t.ok(up.y > CRADLE.tap[1] + 0.05, `cradleHand act 0: the finger is raised (${((up.y - CRADLE.tap[1]) * 100).toFixed(1)} cm)`);
  // climbOut: the path starts on the ladder under the opening and ends on the roof beside it
  const o0 = climbOutOrigin(0, new THREE.Vector3());
  const o1 = climbOutOrigin(1.7, new THREE.Vector3());
  t.ok(o0.y < -1.4 && Math.abs(o0.x) < 0.35 && Math.abs(o0.z) < 0.35 && o1.y === 0 && Math.max(Math.abs(o1.x), Math.abs(o1.z)) > 0.35, 'climbOut: climbOutOrigin starts under the opening and ends on the roof beside it');
  // the standing clips keep their feet on the floor
  for (const clip of ['liftEdge', 'pinned', 'pullArm', 'cradleHand', 'windLean', 'wireHaul', 'tieOff']) {
    let hi = 0;
    for (const k of [0, 0.5, 1]) {
      h.setAct(k);
      h.play(clip, { fade: 0, restart: true });
      h.update(0.2);
      hi = Math.max(hi, Math.min(h.getBonePosition('footL', v).y, h.getBonePosition('footR', w).y));
    }
    t.ok(hi < 0.12, `${clip}: a foot stays on the floor at every act (lower ankle at most ${hi.toFixed(3)})`);
  }
  h.dispose();
}

/** Figure-local bounding box of the figure's meshes (no ground shadow), optionally only the meshes `keep` accepts. */
function localBox(THREE, h, keep = () => true) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  h.group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.group.matrixWorld).invert();
  h.group.traverse((o) => {
    if (!o.isMesh || o.name === 'groundShadow' || !keep(o.name)) return;
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) box.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(inv));
  });
  return box;
}

/**
 * WP31, the wardrobe boat: heights under the gunwale / ceiling, hand targets met, the paddle clear of the boat and the
 * boy, the pairs, the paths of the one-shots, bailBoat's base and timing.
 */
async function wp31Checks(t) {
  const { THREE } = t;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const pose = (h, clip, k, time = 0.1, yaw = 0) => {
    h.setAct(k);
    h.setAim(yaw, 0);
    if (h.duration(clip) && ['boardBoat', 'strikeUp', 'wriggleOut'].includes(clip)) h.playOnce(clip, { fade: 0 });
    else h.play(clip, { fade: 0, restart: true });
    h.update(time);
    return localBox(THREE, h);
  };
  const heroes = [['hero:m', { preset: 'hero' }], ['hero:f', { preset: 'hero', female: true }]];
  for (const [tag, opts] of heroes) {
    const h = new Humanoid(opts);
    h.setLifebelt(true);
    new THREE.Scene().add(h.group);
    // duckBoat: below the gunwale (+3 cm) when flat
    const d0 = pose(h, 'duckBoat', 0).max.y;
    const d5 = pose(h, 'duckBoat', 0.5).max.y;
    const d1 = pose(h, 'duckBoat', 1).max.y;
    t.info(`${tag} duckBoat: highest point ${d0.toFixed(3)} / ${d5.toFixed(3)} / ${d1.toFixed(3)} at act 0 / 0.5 / 1`);
    t.ok(d1 <= 0.5, `${tag} duckBoat act 1: nothing above 0.50 (highest ${d1.toFixed(3)})`);
    const db = pose(h, 'duckBoat', 1);
    t.ok(db.min.x > -SKIFF.half + 0.02 && db.max.x < SKIFF.half, `${tag} duckBoat act 1: inside the boat, clear of the board on the right wall (x ${db.min.x.toFixed(3)}..${db.max.x.toFixed(3)})`);
    // paddleKneel: the head top, and nothing behind the stern's inside (0.475 behind the origin)
    let back = -9;
    let top = 0;
    for (const yaw of [30, -30]) for (const k of [0, 0.5, 1]) for (const tt of [0.05, 0.5, 0.9]) {
      const b = pose(h, 'paddleKneel', k, tt, yaw);
      back = Math.max(back, -b.min.z);
      if (k === 0) top = Math.max(top, b.max.y);
    }
    t.info(`${tag} paddleKneel: top of the head ${top.toFixed(3)} above the origin at rest; reaches ${back.toFixed(3)} behind it`);
    t.ok(back < 0.475, `${tag} paddleKneel: nothing reaches the stern wall 0.475 behind the origin (${back.toFixed(3)})`);
    // lieWalk: the knees under the gunwale, everything but the arms under it, the feet clear of the stern
    const legs = (n) => /thigh|shin|foot|pelvis|abdomen|chest|lifebelt|head|hair|neck/.test(n);
    let knee = 0;
    let lo = 9;
    for (const k of [0, 1]) for (const tt of [0.1, 0.5, 0.9, 1.3]) {
      pose(h, 'lieWalk', k, tt);
      knee = Math.max(knee, localBox(THREE, h, legs).max.y);
      lo = Math.min(lo, localBox(THREE, h).min.z);
    }
    t.info(`${tag} lieWalk: knees (and all but the arms) up to ${knee.toFixed(3)}; toes ${(-lo).toFixed(3)} behind the origin`);
    t.ok(knee < SKIFF.depth, `${tag} lieWalk: nothing but the arms above the gunwale (${knee.toFixed(3)})`);
    t.ok(-lo < 0.72, `${tag} lieWalk: the toes clear of the stern wall 0.725 behind the origin (${(-lo).toFixed(3)})`);
    // lieWalk palms on the ceiling where lieWalkPalm says, for ceilings 0.5 .. 0.7
    for (const ceil of [0.5, 0.6, 0.7]) {
      h.setAct(0.5);
      h.play('lieWalk', { fade: 0, restart: true });
      const T = [new THREE.Vector3(), new THREE.Vector3()];
      h.setHandTarget('L', T[0], { blend: 0 });
      h.setHandTarget('R', T[1], { blend: 0 });
      let worst = 0;
      for (let i = 0; i < 96; i++) {
        lieWalkPalm(h._clip.time + 1 / 60, 0, ceil, T[0]);
        lieWalkPalm(h._clip.time + 1 / 60, 1, ceil, T[1]);
        h.update(1 / 60);
        if (i > 2) worst = Math.max(worst, h.handError('L'), h.handError('R'));
      }
      h.setHandTarget('L', null, { blend: 0 });
      h.setHandTarget('R', null, { blend: 0 });
      t.ok(worst < 0.02, `${tag} lieWalk ceiling ${ceil}: both palms on the lieWalkPalm points through the cycle (worst ${(worst * 100).toFixed(1)} cm)`);
    }
    // wadePush: the palms on the edge 0.95 .. 1.15 high through a stride
    for (const y of [PUSH.edge[0], 1.05, PUSH.edge[1]]) {
      h.setAct(0.5);
      h.play('wadePush', { fade: 0 });
      const L = new THREE.Vector3(PUSH.half, y, PUSH.z);
      const R = new THREE.Vector3(-PUSH.half, y, PUSH.z);
      h.setHandTarget('L', L, { blend: 0 });
      h.setHandTarget('R', R, { blend: 0 });
      let worst = 0;
      await simulate(h.duration('wadePush'), () => {
        h.update(1 / 60);
        worst = Math.max(worst, h.handError('L'), h.handError('R'));
      });
      h.setHandTarget('L', null, { blend: 0 });
      h.setHandTarget('R', null, { blend: 0 });
      t.ok(worst < 0.02, `${tag} wadePush: palms on an edge ${y} high through a stride (worst ${(worst * 100).toFixed(1)} cm)`);
    }
    // bailBoat: kneels exactly as paddleKneel; lowest at BAIL.scoop, the hat over the starboard gunwale at BAIL.tip
    pose(h, 'paddleKneel', 0, 0.1);
    const kneeP = [h._joints[14].getWorldPosition(new THREE.Vector3()), h._joints[17].getWorldPosition(new THREE.Vector3()), h._joints[15].getWorldPosition(new THREE.Vector3())];
    pose(h, 'bailBoat', 0, BAIL.scoop * BAIL.cycle);
    const slide = Math.max(kneeP[0].distanceTo(h._joints[14].getWorldPosition(v)), kneeP[1].distanceTo(h._joints[17].getWorldPosition(v)), kneeP[2].distanceTo(h._joints[15].getWorldPosition(v)));
    t.ok(slide < 0.01, `${tag} bailBoat: knees and feet where paddleKneel has them (${(slide * 100).toFixed(1)} cm)`);
    const hy = Math.max(h.getBonePosition('handL', v).y, h.getBonePosition('handR', w).y);
    t.ok(hy > 0.08 && hy < 0.2, `${tag} bailBoat at BAIL.scoop: the hands ${hy.toFixed(3)} over the floor`);
    pose(h, 'bailBoat', 0, BAIL.tip * BAIL.cycle);
    const hat = h.mount('handR').localToWorld(v.fromArray(BAIL.hat.position));
    t.ok(hat.x < -SKIFF.width / 2 + 0.02 && hat.y > 0.6 && hat.y < 1.0, `${tag} bailBoat at BAIL.tip: the hat out over the starboard gunwale at chest height (${hat.x.toFixed(2)}, ${hat.y.toFixed(2)})`);
    pose(h, 'bailBoat', 0, 0.0001);
    const a0 = h.getBonePosition('handR', new THREE.Vector3());
    pose(h, 'bailBoat', 0, BAIL.cycle - 0.0001);
    t.ok(a0.distanceTo(h.getBonePosition('handR', v)) < 0.01, `${tag} bailBoat: no pop at the loop point`);
    h.dispose();
  }

  // the paddle: clear of both gunwales, the stern, the hull and the boy (sitBoat 1.0 ahead) through whole strokes,
  // on either side, and through the change of side
  {
    const a = new Humanoid({ preset: 'hero' });
    const b = new Humanoid({ preset: 'boy' });
    a.setLifebelt(true);
    const sc = new THREE.Scene();
    sc.add(a.group, b.group);
    b.group.position.set(0, 0, 0.88); // (the boy 0.52 behind the bow end, the adult 0.50 ahead of the stern end)
    b.play('sitBoat', { fade: 0 });
    b.update(0.1);
    const boyJ = b._joints.map((j) => j.getWorldPosition(new THREE.Vector3()));
    const M = new THREE.Matrix4();
    const B = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(PADDLE.inTop.position), new THREE.Quaternion().fromArray(PADDLE.inTop.quaternion), new THREE.Vector3(1, 1, 1));
    const S = PADDLE.size;
    const check = (label) => {
      const top = a.mount(a._ctx.aimYaw >= PADDLE.switchYaw ? 'handR' : 'handL');
      M.multiplyMatrices(top.matrixWorld, B);
      const head = a._joints[4].getWorldPosition(w);
      let wall = 0;
      let boy = 9;
      let hd = 9;
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 12; j++) for (const zz of [-1, 1]) {
        v.set((i / 6 - 0.5) * S[0], (j / 12 - 0.5) * S[1], zz * S[2] * 0.5).applyMatrix4(M);
        const ax = Math.abs(v.x);
        const zb = v.z - 0.45; // boat frame: the adult's origin 0.50 ahead of the stern end
        if (ax > SKIFF.half - 0.005 && ax < SKIFF.width / 2 + 0.005 && v.y < SKIFF.depth - 0.003 && v.y > -0.03) wall++;
        if (ax < SKIFF.width / 2 && v.y < -0.03) wall++;
        if (ax < SKIFF.width / 2 && zb < -SKIFF.length / 2 + SKIFF.wall + 0.005 && v.y < SKIFF.depth) wall++;
        for (const p of boyJ) boy = Math.min(boy, p.distanceTo(v));
        hd = Math.min(hd, head.distanceTo(v));
      }
      return { wall, boy, hd, label };
    };
    for (const [yaw, k] of [[30, 0.6], [30, 1], [-30, 0.6], [-30, 1], [0, 0]]) {
      a.setAct(k);
      a.setAim(yaw, 0);
      a.play('paddleKneel', { fade: 0, restart: true });
      let wall = 0;
      let boy = 9;
      let hd = 9;
      await simulate(PADDLE.cycle, () => {
        a.update(1 / 60);
        const r = check();
        wall += r.wall;
        boy = Math.min(boy, r.boy);
        hd = Math.min(hd, r.hd);
      });
      t.ok(wall === 0, `paddleKneel aim ${yaw} act ${k}: the board never cuts a gunwale, the stern or the hull (${wall} points in)`);
      t.ok(boy > 0.2, `paddleKneel aim ${yaw} act ${k}: the board clears the boy 0.88 m ahead (closest joint ${boy.toFixed(2)} m)`);
      t.ok(hd > 0.12, `paddleKneel aim ${yaw} act ${k}: the board clears the paddler's head (${hd.toFixed(2)} m from its centre)`);
    }
    // the change of side: the aim swept from +30 to -30 over 1.2 s (the board in the right hand, then the left)
    a.setAct(0.7);
    let wall = 0;
    let hd = 9;
    let i = 0;
    await simulate(1.6, () => {
      a.setAim(Math.max(-30, 30 - 60 * (i++ / 72)), 0);
      a.update(1 / 60);
      const r = check();
      wall += r.wall;
      hd = Math.min(hd, r.hd);
    });
    t.ok(wall === 0 && hd > 0.1, `paddleKneel: the change of side keeps the board clear of the boat (${wall}) and the head (${hd.toFixed(2)} m)`);
    a.dispose();
    b.dispose();
  }

  // the boy: heights
  {
    const h = new Humanoid({ preset: 'boy' });
    new THREE.Scene().add(h.group);
    const s0 = pose(h, 'sitBoat', 0).max.y;
    const s1 = pose(h, 'sitBoat', 1).max.y;
    t.info(`boy sitBoat: top of the head ${s0.toFixed(3)} sitting up, ${s1.toFixed(3)} ducked`);
    t.ok(s1 < SKIFF.depth, `boy sitBoat act 1: nothing above the gunwale (${s1.toFixed(3)})`);
    // below the gunwale nothing reaches the bow's inside (above it the torch arm may reach out over the bow)
    let ahead = 0;
    for (const k of [0, 0.5, 1]) {
      pose(h, 'sitBoat', k);
      h.group.updateMatrixWorld(true);
      h.group.traverse((o) => {
        if (!o.isMesh || o.name === 'groundShadow') return;
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i++) {
          o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
          if (v.y < SKIFF.depth - 0.01) ahead = Math.max(ahead, v.z);
        }
      });
    }
    t.ok(ahead < 0.495, `boy sitBoat: below the gunwale nothing reaches the bow's inside 0.495 ahead of the origin (${ahead.toFixed(3)})`);
    for (const k of [0, 1]) {
      const l = pose(h, 'lieBoat', k).max.y;
      t.ok(l < SKIFF.depth, `boy lieBoat act ${k}: nothing above the gunwale (${l.toFixed(3)})`);
    }
    // haulCollar: the fists on the strap wherever COLLAR.reach says
    for (const y of [COLLAR.reach[0], (COLLAR.reach[0] + COLLAR.reach[1]) / 2, COLLAR.reach[1]]) {
      h.setAct(0.5);
      h.play('haulCollar', { fade: 0 });
      const L = new THREE.Vector3(COLLAR.hand[0], y, COLLAR.hand[2]);
      const R = new THREE.Vector3(-COLLAR.hand[0], y, COLLAR.hand[2]);
      h.setHandTarget('L', L, { blend: 0 });
      h.setHandTarget('R', R, { blend: 0 });
      let worst = 0;
      await simulate(0.9, () => {
        h.update(1 / 60);
        worst = Math.max(worst, h.handError('L'), h.handError('R'));
      });
      h.setHandTarget('L', null, { blend: 0 });
      h.setHandTarget('R', null, { blend: 0 });
      t.ok(worst < 0.02, `boy haulCollar: fists on a strap ${(-y).toFixed(2)} below the knees, 0.35 ahead (worst ${(worst * 100).toFixed(1)} cm)`);
    }
    h.dispose();
  }

  // liftThrough with liftedThrough: the adult's palms on the boy's waist, neither through the other
  for (const [tag, opts] of heroes) {
    const a = new Humanoid(opts);
    const b = new Humanoid({ preset: 'boy' });
    a.setLifebelt(true);
    new THREE.Scene().add(a.group, b.group);
    a.play('liftThrough', { fade: 0 });
    b.play('liftedThrough', { fade: 0 });
    for (const k of [0, 0.5, 1]) {
      a.setAct(k);
      b.setAct(k);
      a.update(0.1);
      liftThroughPath(k, b.group.position);
      b.update(0.1);
      let worst = 0;
      for (let i = 0; i < 2; i++) {
        const waist = b._joints[1].localToWorld(v.set((i ? -1 : 1) * LIFTUP.waist[0], LIFTUP.waist[1], LIFTUP.waist[2]));
        worst = Math.max(worst, waist.distanceTo(a.getBonePosition(i ? 'handR' : 'handL', w)));
      }
      let clear = 9;
      for (const j of [0, 1, 2, 3, 4]) for (const kk of [0, 1, 2, 4, 14, 15, 17, 18]) clear = Math.min(clear, a._joints[j].getWorldPosition(v).distanceTo(b._joints[kk].getWorldPosition(w)));
      t.ok(worst < 0.02, `${tag} liftThrough act ${k}: the palms on the boy's waist (worst ${(worst * 100).toFixed(1)} cm)`);
      t.ok(clear > 0.2, `${tag} liftThrough act ${k}: the boy's body clear of the adult's trunk and head (closest joints ${clear.toFixed(2)} m)`);
    }
    a.dispose();
    b.dispose();
  }

  // ladderUp / ladderDown: the group moved one rung a cycle, every limb climbs one rung in turn, a holding limb stays
  // on its rung (in the world), the loop has no seam
  for (const [clip, dir] of [['ladderUp', 1], ['ladderDown', -1]]) {
    const h = new Humanoid({ preset: 'hero' });
    new THREE.Scene().add(h.group);
    h.play(clip, { fade: 0 });
    const bones = ['handL', 'handR', 'footL', 'footR'];
    const lo = bones.map(() => 9);
    const hi = bones.map(() => -9);
    let slip = 0;
    const prev = bones.map(() => new THREE.Vector3());
    const vel = bones.map(() => 0);
    let first = null;
    for (let i = 0; i <= 60; i++) {
      h.group.position.y = dir * LADDER_CLIMB.speed * (h._clip.time + (i ? 1 / 60 : 0));
      h.group.updateMatrixWorld(true);
      h.update(i ? 1 / 60 : 0);
      if (i === 0) first = bones.map((b) => h.group.worldToLocal(h.getBonePosition(b, new THREE.Vector3())));
      bones.forEach((b, k) => {
        const p = h.getBonePosition(b, v);
        lo[k] = Math.min(lo[k], p.y);
        hi[k] = Math.max(hi[k], p.y);
        if (i) vel[k] = Math.abs(p.y - prev[k].y) * 60;
        prev[k].copy(p);
      });
      // the limbs that are not moving (all but the fastest) stay put in the world
      const sorted = vel.slice().sort((a, b) => a - b);
      if (i > 1) slip = Math.max(slip, sorted[2]);
    }
    const moved = bones.map((b, k) => hi[k] - lo[k]);
    t.ok(moved.every((m) => m > 0.25 && m < 0.36), `${clip}: each hand and foot moves one rung (${LADDER_CLIMB.rung}) a cycle (${moved.map((m) => m.toFixed(2)).join(', ')})`);
    t.ok(slip < 0.06, `${clip}: the holding limbs stay on their rungs while the body climbs (slowest three under ${slip.toFixed(3)} m/s)`);
    const last = bones.map((b) => h.group.worldToLocal(h.getBonePosition(b, new THREE.Vector3())));
    const seam = Math.max(...last.map((p, k) => p.distanceTo(first[k])));
    t.ok(seam < 0.02, `${clip}: no seam at the loop point (${(seam * 100).toFixed(1)} cm)`);
    h.dispose();
  }

  // the one-shots' paths
  const o0 = boardBoatOrigin(0, new THREE.Vector3());
  const o1 = boardBoatOrigin(1.8, new THREE.Vector3());
  t.ok(o0.distanceTo(w.set(0, -0.63, -0.95)) < 1e-9 && o1.length() < 1e-9, 'boardBoat: the path starts on the passage floor 0.45 behind the stern and ends at the paddleKneel origin');
  const r0 = wriggleOutOrigin(0, new THREE.Vector3());
  const r1 = wriggleOutOrigin(1.2, new THREE.Vector3());
  const hips1 = liftThroughPath(1, new THREE.Vector3()).sub(w.fromArray(LIFTUP.rim));
  t.ok(r0.distanceTo(hips1) < 0.005 && Math.abs(r1.z - 0.5) < 1e-9 && r1.y === 0, 'wriggleOut: the path starts at liftedThrough act 1 and ends kneeling 0.5 m from the rim');
  {
    // boardBoat ends exactly in paddleKneel at act 0
    const h = new Humanoid({ preset: 'hero' });
    new THREE.Scene().add(h.group);
    h.playOnce('boardBoat', { fade: 0 });
    h.update(1.8);
    const end = h._joints.map((j) => j.getWorldPosition(new THREE.Vector3()));
    h.setAct(0);
    h.play('paddleKneel', { fade: 0 });
    h.update(0);
    const d = Math.max(...h._joints.map((j, i) => j.getWorldPosition(v).distanceTo(end[i])));
    t.ok(d < 0.01, `boardBoat ends exactly in paddleKneel at act 0 (${(d * 100).toFixed(2)} cm)`);
    // strikeUp: the board's upper end at STRIKE.point at STRIKE.time
    h.setAct(1);
    h.playOnce('strikeUp', { fade: 0 });
    h.update(STRIKE.time);
    const M = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(STRIKE.inR.position), new THREE.Quaternion().fromArray(STRIKE.inR.quaternion), new THREE.Vector3(1, 1, 1));
    const tip = v.set(0, 0.45, 0).applyMatrix4(M).applyMatrix4(h.mount('handR').matrixWorld);
    t.ok(tip.distanceTo(w.fromArray(STRIKE.point)) < 0.03, `strikeUp: the board's upper end at STRIKE.point at STRIKE.time (${(tip.distanceTo(w) * 100).toFixed(1)} cm)`);
    const headTop = localBox(THREE, h, (n) => /head|hair/.test(n)).max.y;
    t.info(`strikeUp: top of the head ${headTop.toFixed(3)} at the blow`);
    t.ok(headTop < STRIKE.point[1] - 0.02, `strikeUp: the head stays under the glass at the blow (top ${headTop.toFixed(3)})`);
    h.dispose();
  }
}

/** setExpression / setTalking / setShiver: blended in ~0.2 s, back to neutral, the jaw working, every preset. */
async function faceChecks(t) {
  const { THREE } = t;
  const v = new THREE.Vector3();
  for (const opts of [{ preset: 'hero' }, { preset: 'hero', female: true }, { preset: 'crew', seed: 2 }, { preset: 'boy' }]) {
    const h = new Humanoid(opts);
    new THREE.Scene().add(h.group);
    h.play('idle', { fade: 0 });
    let sane = true;
    for (const e of ['pain', 'strain', 'fear', 'effort', 'relief']) {
      h.setExpression(e);
      await simulate(0.34, () => h.update(1 / 60));
      if (h._exprCur !== e || h._exprW < 0.99) sane = false;
      if (!Number.isFinite(h.getBonePosition('head', v).x)) sane = false;
    }
    t.ok(sane, `${opts.preset}${opts.female ? ':f' : ''}: setExpression blends each expression fully in within 0.34 s of the last (out through neutral in 0.1, in 0.2)`);
    h.setExpression(null);
    await simulate(0.25, () => h.update(1 / 60));
    t.ok(h._exprW === 0 && h._exprCur === null && h.expression === null, `${opts.preset}: setExpression(null) returns to neutral`);
    h.setTalking(true);
    let lo = 9;
    let hi = 0;
    await simulate(3, () => {
      h.update(1 / 60);
      lo = Math.min(lo, h._jaw);
      hi = Math.max(hi, h._jaw);
    });
    t.ok(h.talking && hi - lo > 0.25, `${opts.preset}: setTalking works the jaw (${lo.toFixed(2)} .. ${hi.toFixed(2)})`);
    h.setTalking(false);
    h.setShiver(1);
    const a = [];
    for (let i = 0; i < 12; i++) {
      h.update(1 / 60);
      a.push(h.getBonePosition('handL', new THREE.Vector3()));
    }
    let move = 0;
    for (let i = 1; i < a.length; i++) move = Math.max(move, a[i].distanceTo(a[i - 1]));
    t.ok(move > 0.003, `${opts.preset}: setShiver(1) trembles the hands frame to frame (${(move * 1000).toFixed(1)} mm)`);
    h.setShiver(0);
    // hands that hold something stay on it with any expression at 1 and the shiver at 1: the level's targets (one and
    // two hands) and the clip's own grips (paddleKneel's fists on the board)
    const s = h.height / 1.78;
    const TL = new THREE.Vector3(0.22 * s, 1.0 * s, 0.35 * s);
    const TR = new THREE.Vector3(-0.22 * s, 1.05 * s, 0.32 * s);
    const run = async (two, e, sv) => {
      h.setHandTarget('R', TR, { blend: 0 });
      h.setHandTarget('L', two ? TL : null, { blend: 0 });
      h.setExpression(e);
      h.setShiver(sv);
      let worst = 0;
      for (let i = 0; i < 60; i++) {
        h.update(1 / 60);
        if (i > 24) worst = Math.max(worst, h.handError('R'), two ? h.handError('L') : 0);
      }
      return worst;
    };
    h.play('idle', { fade: 0 });
    for (const two of [false, true]) {
      const base = await run(two, null, 0);
      let worst = 0;
      for (const e of ['pain', 'strain', 'fear', 'effort', 'relief']) worst = Math.max(worst, await run(two, e, 1));
      t.ok(worst < base + 0.005 && worst < 0.02, `${opts.preset}${opts.female ? ':f' : ''}: ${two ? 'two hands' : 'a hand'} on targets stay put with every expression at 1 and the shiver at 1 (${(worst * 100).toFixed(2)} cm; neutral ${(base * 100).toFixed(2)})`);
    }
    h.setHandTarget('R', null, { blend: 0 });
    h.setHandTarget('L', null, { blend: 0 });
    h.setExpression(null);
    h.setShiver(0);
    h.setAct(0.7);
    h.play('paddleKneel', { fade: 0, restart: true });
    await simulate(0.4, () => h.update(1 / 60));
    h.play('paddleKneel', { fade: 0, restart: true });
    h.update(0.3);
    const p0 = [h.getBonePosition('handL', new THREE.Vector3()), h.getBonePosition('handR', new THREE.Vector3())];
    h.setExpression('pain');
    h.setShiver(1);
    await simulate(0.4, () => h.update(1 / 60));
    h.play('paddleKneel', { fade: 0, restart: true });
    h.update(0.3);
    const dg = Math.max(p0[0].distanceTo(h.getBonePosition('handL', v)), p0[1].distanceTo(h.getBonePosition('handR', v)));
    // (adults: the board's grips are out of a boy's reach, so his arms only straighten toward them)
    if (opts.preset !== 'boy') t.ok(dg < 0.015, `${opts.preset}: the clip's own grips (paddleKneel) stay on the board with pain and the shiver (${(dg * 100).toFixed(2)} cm)`);
    h.setExpression(null);
    h.setShiver(0);
    t.noThrow(() => h.dispose(), `${opts.preset}: dispose after expressions`);
  }
}

export default async function (t) {
  await wp26Checks(t);
  await wp31Checks(t);
  await faceChecks(t);
  const { THREE } = t;
  for (const name of [...LOOPS, ...Object.keys(ONE_SHOTS)]) t.ok(HUMANOID_CLIPS.includes(name), `HUMANOID_CLIPS lists "${name}"`);
  t.eq(HUMANOID_CLIPS.length, LOOPS.length + Object.keys(ONE_SHOTS).length, 'the tests cover every clip in HUMANOID_CLIPS');

  for (const [preset, opts] of VARIANTS) {
    const h = t.noThrow(() => new Humanoid(opts), `construct Humanoid ${preset}`);
    if (!h) continue;
    const hero = opts.preset === 'hero';
    const scene = new THREE.Scene();
    scene.add(h.group);
    t.ok(h.group && h.group.isObject3D, `${preset}: group`);
    t.eq(h.preset, opts.preset, `${preset}: preset as constructed`);
    if (hero) t.eq(h.female, !!opts.female, `${preset}: female === ${!!opts.female}`);
    t.ok(Array.isArray(h.clips) && HUMANOID_CLIPS.every((c) => h.clips.includes(c)), `${preset}: supports every clip`);

    // standing proportions
    h.play('idle', { fade: 0 });
    await simulate(0.5, (dt) => h.update(dt));
    const box = t.bounds(h.group);
    const height = box.max.y - box.min.y;
    t.ok(height > 1.5 && height < 2.15, `${preset}: standing height plausible (${height.toFixed(2)} m)`);
    t.ok(Math.abs(box.min.y) < 0.09, `${preset}: feet on the ground (min y ${box.min.y.toFixed(3)})`);
    t.ok(Math.abs((box.min.x + box.max.x) / 2) < 0.2 && Math.abs((box.min.z + box.max.z) / 2) < 0.3, `${preset}: centred on its origin`);
    t.ok(box.max.x - box.min.x < 1.3 && box.max.z - box.min.z < 1.1, `${preset}: idle silhouette is compact`);
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (const b of BONES) t.ok(finite(h.getBonePosition(b, v)), `${preset}: getBonePosition(${b}) is finite`);
    t.ok(h.getBonePosition('handL', v).x > h.getBonePosition('handR', w).x, `${preset}: left hand is toward +X (figure faces +Z)`);
    t.ok(h.getBonePosition('head', v).y > h.getBonePosition('chest', w).y && w.y > h.getBonePosition('hips', v).y, `${preset}: head above chest above hips`);

    // every looping clip plays
    for (const clip of LOOPS) {
      t.noThrow(() => h.play(clip, { fade: 0.1 }), `${preset}: play(${clip})`);
      await simulate(0.6, (dt) => h.update(dt));
      t.eq(h.current, clip, `${preset}: current === "${clip}" while it plays`);
      const b = t.bounds(h.group);
      t.ok(finite(b.min) && finite(b.max), `${preset}: ${clip} keeps finite bounds`);
      t.ok(h.grip.every((g) => g >= 0 && g <= 1), `${preset}: ${clip} keeps both grips within 0..1`);
    }

    // one-shots resolve
    for (const [clip, [lo, hi]] of Object.entries(ONE_SHOTS)) {
      const dur = h.duration(clip);
      t.ok(dur >= lo && dur <= hi, `${preset}: duration(${clip}) = ${dur} within [${lo}, ${hi}]`);
      let done = false;
      const p = t.noThrow(() => h.playOnce(clip), `${preset}: playOnce(${clip})`);
      t.ok(p && typeof p.then === 'function', `${preset}: playOnce(${clip}) returns a promise`);
      p?.then(() => (done = true));
      await simulate(Math.max(dur - 0.3, 0.05), (dt) => h.update(dt));
      const early = done;
      const mid = t.bounds(h.group);
      t.ok(finite(mid.min) && finite(mid.max), `${preset}: ${clip} keeps finite bounds`);
      await simulate(0.9, (dt) => h.update(dt));
      await t.settle();
      t.ok(done, `${preset}: playOnce(${clip}) resolves at the end of the clip`);
      if (dur > 0.6) t.ok(!early, `${preset}: playOnce(${clip}) does not resolve early`);
    }

    // restarting a one-shot mid-way must still resolve the first promise (rapid ramDoor)
    let first = false;
    let second = false;
    h.playOnce('ramDoor').then(() => (first = true));
    await simulate(0.1, (dt) => h.update(dt));
    h.playOnce('ramDoor').then(() => (second = true));
    await simulate(1.5, (dt) => h.update(dt));
    await t.settle();
    t.ok(first && second, `${preset}: overlapping playOnce calls both resolve`);

    t.noThrow(() => {
      h.setSpeed(1.4);
      h.setEyesClosed(true);
      h.setEyesClosed(false);
    }, `${preset}: setSpeed / setEyesClosed`);

    // the v0.2 additions exist and take their arguments on every preset
    t.noThrow(() => {
      h.setMouth('open');
      h.setMouth('shout');
      h.setMouth('closed');
      h.setGrip('L', 1);
      h.setGrip('both', null);
      h.setWet(0.5);
      h.setWet(0);
      h.setWetLevel(0.6);
      h.setWetLevel(null);
      h.setShiver(0.7);
      h.setShiver(0);
      h.setLookTarget(new THREE.Vector3(2, 1.5, 2));
      h.setLookTarget(null);
      h.setGroundShadow(0.5, 0.1);
      h.setGroundShadow(1);
      h.update(1 / 60);
    }, `${preset}: setMouth / setGrip / setWet / setWetLevel / setShiver / setLookTarget / setGroundShadow`);
    t.eq(h.mouth, 'closed', `${preset}: mouth reports the state last set`);
    t.eq(h.lifebelt, false, `${preset}: no lifebelt by default`);

    if (hero) {
      t.near(h.height, HERO.height, 1e-9, `${preset}: height is HERO.height`);

      // proportions, measured on the meshes in the rest pose
      const m = h.measure();
      const P = PROPORTIONS[preset];
      t.info(`${preset}: head ${m.headHeight.toFixed(3)}  shoulders ${m.shoulderWidth.toFixed(3)}  waist ${m.waistWidth.toFixed(3)}  hips ${m.hipWidth.toFixed(3)}  crotch ${(m.crotchHeight / m.height).toFixed(3)} of height  fingertips ${m.fingertipHeight.toFixed(3)} m`);
      t.near(m.height, HERO.height, 0.006, `${preset}: crown of the head at HERO.height`);
      for (const key of ['headHeight', 'shoulderWidth', 'waistWidth', 'hipWidth']) {
        t.ok(m[key] >= P[key][0] && m[key] <= P[key][1], `${preset}: ${key} ${m[key].toFixed(3)} m within [${P[key][0]}, ${P[key][1]}]`);
      }
      const crotch = m.crotchHeight / m.height;
      t.ok(crotch >= P.crotch[0] && crotch <= P.crotch[1], `${preset}: crotch at ${crotch.toFixed(3)} of the height, within [${P.crotch[0]}, ${P.crotch[1]}]`);
      const onThigh = (m.fingertipHeight - m.kneeHeight) / (m.hipJointHeight - m.kneeHeight);
      t.ok(onThigh > 0.35 && onThigh < 0.65, `${preset}: fingertips of the hanging arm at mid-thigh (${onThigh.toFixed(2)} of the way from knee to hip)`);
      // independent of measure(): the head mesh itself, chin to crown
      const pos = mesh(h, 'head').geometry.attributes.position;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        lo = Math.min(lo, pos.getY(i));
        hi = Math.max(hi, pos.getY(i));
      }
      t.near(hi - lo, m.headHeight, 0.001, `${preset}: head mesh is ${(hi - lo).toFixed(3)} m chin to crown`);
      // measuring leaves the pose alone
      h.play('idle', { fade: 0 });
      h.update(0.2);
      const before = h.getBonePosition('handR', new THREE.Vector3());
      h.measure();
      t.ok(h.getBonePosition('handR', w).distanceTo(before) < 1e-9, `${preset}: measure() puts the pose back`);

      // sleeping pose sits on the bed defined by SLEEP (humanoid-local frame)
      h.play('sleep', { fade: 0 });
      await simulate(1.2, (dt) => h.update(dt));
      const sb = t.bounds(h.group);
      t.ok(sb.min.y >= SLEEP.mattressTopY - 0.12, `${preset} sleep: nothing sinks into the mattress (min y ${sb.min.y.toFixed(2)})`);
      t.ok(sb.max.y <= SLEEP.mattressTopY + 0.75, `${preset} sleep: lying down, not sitting (max y ${sb.max.y.toFixed(2)})`);
      t.ok(sb.max.x - sb.min.x >= 1.35, `${preset} sleep: body lies along local X (span ${(sb.max.x - sb.min.x).toFixed(2)} m)`);
      t.ok(sb.min.x >= SLEEP.mattressMinX - 0.12 && sb.max.x <= SLEEP.mattressMaxX + 0.12, `${preset} sleep: fits the mattress length (${sb.min.x.toFixed(2)}..${sb.max.x.toFixed(2)})`);
      t.ok(sb.min.z >= SLEEP.mattressFarZ - 0.05 && sb.max.z <= SLEEP.mattressNearZ + 0.08, `${preset} sleep: fits the mattress width (${sb.min.z.toFixed(2)}..${sb.max.z.toFixed(2)})`);
      const head = h.getBonePosition('head', new THREE.Vector3());
      t.ok(head.x < -0.35, `${preset} sleep: head toward local -X (head x ${head.x.toFixed(2)})`);
      t.ok(Math.abs(head.z - SLEEP.bodyLineZ) < 0.35, `${preset} sleep: head near the body line`);
      const foot = h.getBonePosition('footL', new THREE.Vector3());
      t.ok(foot.x > 0.3, `${preset} sleep: feet toward local +X (foot x ${foot.x.toFixed(2)})`);
      t.ok(!mesh(h, 'groundShadow'), `${preset} sleep: no contact shadow on the floor while lying on the bed`);

      // wakeUp starts lying and ends standing at the origin
      let woke = false;
      h.playOnce('wakeUp', { fade: 0 }).then(() => (woke = true));
      await simulate(0.15, (dt) => h.update(dt));
      const hips0 = h.getBonePosition('hips', new THREE.Vector3());
      t.ok(hips0.z < -0.4 && hips0.y < 1.1, `${preset} wakeUp: begins on the bed (hips at y ${hips0.y.toFixed(2)}, z ${hips0.z.toFixed(2)})`);
      await simulate(h.duration('wakeUp') + 0.5, (dt) => h.update(dt));
      await t.settle();
      t.ok(woke, `${preset} wakeUp resolves`);
      const hips = h.getBonePosition('hips', new THREE.Vector3());
      const head2 = h.getBonePosition('head', new THREE.Vector3());
      t.ok(Math.abs(hips.x) < 0.2 && Math.abs(hips.z) < 0.25, `${preset} wakeUp: ends standing over the origin (hips ${hips.x.toFixed(2)}, ${hips.z.toFixed(2)})`);
      t.ok(head2.y > 1.45, `${preset} wakeUp: ends upright (head y ${head2.y.toFixed(2)})`);
      t.ok(!!mesh(h, 'groundShadow'), `${preset} wakeUp: the contact shadow is back once the feet are on the floor`);
      // ...and matches idle so the hand-over to gameplay does not pop
      h.play('idle', { fade: 0 });
      await simulate(0.05, (dt) => h.update(dt));
      const headIdle = h.getBonePosition('head', new THREE.Vector3());
      t.ok(headIdle.distanceTo(head2) < 0.12, `${preset} wakeUp: final pose matches idle (head moved ${headIdle.distanceTo(head2).toFixed(3)} m)`);

      // tryDoor: the right hand closes round the handle of DOOR_POSE
      h.playOnce('tryDoor', { fade: 0 });
      await simulate(0.7, (dt) => h.update(dt));
      const knob = new THREE.Vector3(DOOR_POSE.handleX, DOOR_POSE.handleY, DOOR_POSE.planeZ - 0.06);
      const palm = h.getBonePosition('handR', new THREE.Vector3());
      t.ok(palm.distanceTo(knob) < 0.07, `${preset} tryDoor: right palm at the handle (${(palm.distanceTo(knob) * 100).toFixed(1)} cm from the knob)`);
      t.ok(h.grip[1] > 0.6, `${preset} tryDoor: right hand closed on the handle (grip ${h.grip[1].toFixed(2)})`);
      await simulate(1, (dt) => h.update(dt));
    }

    // budgets, with everything the figure can wear switched on
    h.setLifebelt(true);
    h.update(1 / 60);
    const n = t.count(h.group);
    t.info(`${preset}: ${n.meshes} meshes, ${n.triangles} triangles (lifebelt on)`);
    const budget = BUDGET[opts.preset];
    t.ok(n.triangles <= budget, `${preset}: triangle budget (<= ${budget}), got ${n.triangles}`);
    t.ok(n.meshes <= (hero ? 22 : 12), `${preset}: draw-call budget (<= ${hero ? 22 : 12} meshes), got ${n.meshes}`);
    t.noThrow(() => h.dispose(), `${preset}: dispose`);
  }

  await contactChecks(t);

  // passengers vary with the seed, and are repeatable
  const a = new Humanoid({ preset: 'passenger', seed: 1 });
  const b = new Humanoid({ preset: 'passenger', seed: 1 });
  t.eq(t.count(a.group).triangles, t.count(b.group).triangles, 'same seed builds the same passenger');
  a.dispose();
  b.dispose();
}
