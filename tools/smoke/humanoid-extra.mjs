// Extra tests for characters/Humanoid.js: foot locking, wake-up safety, rapid re-triggers, blends, eyes, caches,
// and the v0.2 avatar: one skeleton for both hero variants, hands, mouth, lifebelt, wet line, wet hair, shiver,
// look target, contact shadow, and that dispose() gives everything back.

import { Humanoid, GAIT } from '../../src/characters/Humanoid.js';
import { cacheStats } from '../../src/characters/body.js';
import { PLAYER, SLEEP } from '../../src/config.js';
import { simulate, finite } from './_util.mjs';

const mesh = (h, name) => {
  let found = null;
  h.group.traverse((o) => {
    if (o.isMesh && o.name.split('+').includes(name)) found = o;
  });
  return found;
};
const node = (h, name) => h.group.getObjectByName(name);
const bend = (o) => 2 * Math.acos(Math.min(1, Math.abs(o.quaternion.w)));

/** Largest horizontal drift of an ankle across any run of frames where it is planted flat (world frame). */
async function stanceDrift(THREE, h, clip, speed) {
  h.group.position.set(0, 0, 0);
  h.play(clip, { fade: 0 });
  const p = new THREE.Vector3();
  let worst = 0;
  let runs = 0;
  for (const bone of ['footL', 'footR']) {
    let run = null;
    await simulate(GAIT[clip] ? 3 : 0, (dt) => {
      h.group.position.z += speed * dt;
      h.update(dt);
      h.getBonePosition(bone, p);
      if (p.y < 0.0765) {
        if (!run) run = { min: p.z, max: p.z, n: 0 };
        run.min = Math.min(run.min, p.z);
        run.max = Math.max(run.max, p.z);
        run.n++;
      } else if (run) {
        if (run.n > 4) {
          worst = Math.max(worst, run.max - run.min);
          runs++;
        }
        run = null;
      }
    });
  }
  return { worst, runs };
}

export default async function (t) {
  const { THREE } = t;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const cachesAtStart = cacheStats();

  // gait tables use the game's numbers
  t.eq(GAIT.walk.speed, PLAYER.walkSpeed, 'walk gait speed = PLAYER.walkSpeed');
  t.eq(GAIT.run.step, PLAYER.stepLengthRun, 'run gait step = PLAYER.stepLengthRun');
  const hero = new Humanoid({ preset: 'hero' });
  t.near(hero.groundSpeed('walk'), PLAYER.walkSpeed, 1e-6, 'hero groundSpeed(walk) = PLAYER.walkSpeed');
  t.near(hero.duration('walk'), (2 * PLAYER.stepLengthWalk) / PLAYER.walkSpeed, 1e-6, 'walk cycle = two steps at walk speed');
  t.eq(hero.groundSpeed('idle'), 0, 'groundSpeed of a standing clip is 0');

  // feet do not skate while the group moves at the gait's ground speed (both hero variants)
  const heroine = new Humanoid({ preset: 'hero', female: true });
  for (const [who, h] of [['man', hero], ['woman', heroine]]) {
    for (const clip of ['walk', 'run', 'stroll', 'wade']) {
      const { worst, runs } = await stanceDrift(THREE, h, clip, h.groundSpeed(clip));
      t.ok(runs >= 2, `${who} ${clip}: feet plant on the ground (${runs} stance phases)`);
      t.ok(worst < 0.03, `${who} ${clip}: planted foot drifts ${(worst * 100).toFixed(1)} cm (< 3 cm)`);
    }
    h.group.position.set(0, 0, 0);
  }
  heroine.dispose();

  // wakeUp: the hips stay above the mattress while over it, and he ends on his feet
  hero.play('sleep', { fade: 0 });
  await simulate(0.3, (dt) => hero.update(dt));
  let lowest = Infinity;
  let maxStep = 0;
  const prev = new THREE.Vector3();
  hero.getBonePosition('head', prev);
  hero.playOnce('wakeUp', { fade: 0 });
  await simulate(hero.duration('wakeUp') + 0.2, (dt) => {
    hero.update(dt);
    hero.getBonePosition('hips', v);
    if (v.z < SLEEP.mattressNearZ) lowest = Math.min(lowest, v.y);
    hero.getBonePosition('head', w);
    maxStep = Math.max(maxStep, w.distanceTo(prev));
    prev.copy(w);
  });
  t.ok(lowest > SLEEP.mattressTopY + 0.06, `wakeUp: hips stay above the mattress while over it (lowest ${lowest.toFixed(2)})`);
  t.ok(maxStep < 0.06, `wakeUp: head never jumps (largest step ${(maxStep * 100).toFixed(1)} cm per frame)`);
  for (const f of ['footL', 'footR']) t.near(hero.getBonePosition(f, v).y, 0.075, 0.01, `wakeUp: ${f} ends on the floor`);

  // rapid ramDoor re-triggers (8 per second for 3 s): every promise resolves, pose stays sane
  hero.play('brace', { fade: 0 });
  await simulate(0.3, (dt) => hero.update(dt));
  let resolved = 0;
  let issued = 0;
  let sane = true;
  await simulate(3, (dt, time) => {
    if (Math.floor((time + dt) * 8) !== Math.floor(time * 8)) {
      issued++;
      hero.playOnce('ramDoor').then(() => resolved++);
    }
    hero.update(dt);
    hero.getBonePosition('head', v);
    if (!finite(v) || v.y < 1.0 || v.y > 1.9) sane = false;
  });
  await simulate(1, (dt) => hero.update(dt));
  await t.settle();
  t.eq(resolved, issued, `rapid ramDoor: all ${issued} promises resolve`);
  t.ok(sane, 'rapid ramDoor: head stays at a standing height');

  // a hard clip change blends: no frame-to-frame jump
  const maxHandStep = async (seconds) => {
    let m = 0;
    hero.getBonePosition('handR', prev);
    await simulate(seconds, (dt) => {
      hero.update(dt);
      m = Math.max(m, hero.getBonePosition('handR', w).distanceTo(prev));
      prev.copy(w);
    });
    return m;
  };
  hero.play('run', { fade: 0 });
  const steady = await maxHandStep(1);
  hero.play('walk', { fade: 0 });
  await simulate(0.4, (dt) => hero.update(dt));
  hero.play('run');
  const jump = await maxHandStep(0.4);
  t.ok(jump < steady * 1.25, `walk -> run cross-fade is smooth (hand step ${(jump * 100).toFixed(1)} cm, steady run ${(steady * 100).toFixed(1)} cm)`);

  // hold: false returns to the last loop
  hero.play('idle', { fade: 0 });
  hero.playOnce('flinch', { hold: false });
  await simulate(hero.duration('flinch') + 0.1, (dt) => hero.update(dt));
  t.eq(hero.current, 'idle', 'playOnce(hold: false) returns to the previous loop');

  // eyes
  let head = null;
  hero.group.traverse((o) => {
    if (o.isMesh && o.name === 'head') head = o;
  });
  hero.setEyesClosed(true);
  hero.update(0.01);
  const closedMap = head.material.map;
  let openSeen = false;
  hero.setEyesClosed(false);
  await simulate(0.5, (dt) => {
    hero.update(dt);
    if (head.material.map !== closedMap) openSeen = true;
  });
  t.ok(openSeen, 'setEyesClosed(true / false) swaps the face texture');
  hero.play('sleep', { fade: 0 });
  hero.update(0.01);
  t.ok(head.material.map === closedMap, 'sleep closes the eyes by itself');
  hero.play('idle', { fade: 0 });
  await simulate(0.3, (dt) => hero.update(dt));
  hero.dispose();
  t.ok(!hero.group.parent, 'dispose detaches the group');

  // every passenger seed builds within budget, and passengers vary
  const looks = new Set();
  let women = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const p = new Humanoid({ preset: 'passenger', seed });
    const n = t.count(p.group);
    p.setLifebelt(true);
    const worn = t.count(p.group);
    t.ok(worn.triangles <= 3500 && worn.meshes <= 12, `passenger ${seed}: ${worn.meshes} meshes, ${worn.triangles} triangles with a lifebelt (<= 12, <= 3500)`);
    t.ok(n.meshes <= 11, `passenger ${seed}: ${n.meshes} draw calls`);
    t.ok(p.height >= 1.55 && p.height <= 1.9, `passenger ${seed}: height ${p.height.toFixed(2)} in [1.55, 1.9]`);
    looks.add(`${p.outfit.top}:${p.outfit.cloth}:${p.outfit.hat}`);
    if (p.female) women++;
    p.play('stroll', { fade: 0 });
    await simulate(0.2, (dt) => p.update(dt));
    const b = t.bounds(p.group);
    t.ok(finite(b.min) && finite(b.max) && b.min.y > -0.05, `passenger ${seed}: strolling bounds sane`);
    p.dispose();
  }
  t.ok(looks.size >= 10, `16 passengers give ${looks.size} distinct outfits`);

  // QA: crowd figures merge their segments into rigidly skinned meshes - fewer draw calls, identical shape in motion
  for (const [preset, seed] of [['passenger', 3], ['passenger', 8], ['crew', 2]]) {
    const merged = new Humanoid({ preset, seed });
    const plain = new Humanoid({ preset, seed, merge: false });
    const nm = t.count(merged.group);
    const np = t.count(plain.group);
    t.ok(nm.meshes <= 12 && nm.meshes < np.meshes * 0.65, `${preset} ${seed}: merged ${nm.meshes} meshes (separate ${np.meshes})`);
    t.eq(nm.triangles, np.triangles, `${preset} ${seed}: merging keeps every triangle`);
    let worstBox = 0;
    for (const clip of ['stroll', 'stumble', 'leanRail']) {
      for (const h of [merged, plain]) {
        h.group.position.set(1.5, 0, -2);
        h.group.rotation.y = 0.7;
        h.play(clip, { fade: 0 });
      }
      await simulate(0.8, (dt) => {
        merged.update(dt);
        plain.update(dt);
      });
      const a = t.bounds(merged.group);
      const b = t.bounds(plain.group);
      worstBox = Math.max(worstBox, a.min.distanceTo(b.min), a.max.distanceTo(b.max));
    }
    t.ok(worstBox < 0.002, `${preset} ${seed}: merged body matches the separate meshes in motion (bounds differ by ${(worstBox * 1000).toFixed(2)} mm)`);
    t.ok(merged.getBonePosition('head', v).distanceTo(plain.getBonePosition('head', w)) < 1e-6, `${preset} ${seed}: bones unchanged by merging`);
    merged.dispose();
    plain.dispose();
  }
  const sep = new Humanoid({ preset: 'hero' });
  const heroCount = t.count(sep.group);
  sep.dispose();
  t.ok(heroCount.meshes >= 18, `the hero keeps separate meshes (${heroCount.meshes})`);
  t.ok(women >= 3 && women <= 13, `passengers include men and women (${women} women of 16)`);

  // ================================================================================== v0.2 avatar
  const man = new Humanoid({ preset: 'hero' });
  const man2 = new Humanoid({ preset: 'hero' });
  const woman = new Humanoid({ preset: 'hero', female: true });
  const stage = new THREE.Scene();
  stage.add(man.group, man2.group, woman.group);
  const both = (fn) => {
    fn(man);
    fn(man2);
    fn(woman);
  };

  // ---- one skeleton: the woman's joints are where the man's are, in every clip
  t.ok(woman.female === true && man.female === false, 'hero: female follows the option');
  t.eq(woman.height, man.height, 'both hero variants have the same height');
  t.eq(woman.outfit.key, 'hero:f', 'the woman has her own cache key');
  t.eq(man.outfit.key, 'hero:m', 'the man has his own cache key');
  let apart = 0;
  for (const clip of ['idle', 'walk', 'run', 'wade', 'wadeIdle', 'sleep', 'brace', 'leanRail', 'talk', 'lookout', 'stroll', 'wakeUp', 'tryDoor', 'ramDoor', 'burstThrough', 'flinch', 'stumble', 'point', 'jump']) {
    const loop = man.duration(clip) > 0 && ['idle', 'walk', 'run', 'wade', 'wadeIdle', 'sleep', 'brace', 'leanRail', 'talk', 'lookout', 'stroll'].includes(clip);
    for (const h of [man, woman]) loop ? h.play(clip, { fade: 0, restart: true }) : h.playOnce(clip, { fade: 0 });
    // stroll carries the hands differently for a woman (clasped in front): compare everything but the hands there
    const bones = clip === 'stroll' ? ['head', 'chest', 'hips', 'footL', 'footR'] : ['head', 'chest', 'hips', 'handL', 'handR', 'footL', 'footR'];
    await simulate(Math.min(1.2, man.duration(clip) + 0.2), (dt) => {
      man.update(dt);
      woman.update(dt);
      for (const b of bones) apart = Math.max(apart, man.getBonePosition(b, v).distanceTo(woman.getBonePosition(b, w)));
    });
  }
  t.ok(apart < 1e-9, `both hero variants move on the same skeleton (joints differ by ${apart.toExponential(1)} m at most)`);
  // ...while nothing of one body is reused for the other (trap T5), and two of the same variant do share
  for (const part of ['head', 'hair', 'chest', 'pelvis', 'thighL', 'upperArmL', 'hands']) {
    t.ok(mesh(man, part).geometry !== mesh(woman, part).geometry, `man and woman have their own ${part} geometry`);
    t.ok(mesh(man, part).geometry === mesh(man2, part).geometry, `two men share the ${part} geometry`);
  }
  t.ok(mesh(man, 'head').material !== mesh(man2, 'head').material, 'every figure has its own face material');
  const mm = man.measure();
  const wm = woman.measure();
  t.ok(wm.shoulderWidth < mm.shoulderWidth - 0.03 && wm.hipWidth > mm.hipWidth && wm.waistWidth < mm.waistWidth - 0.02, 'the woman is narrower in the shoulders and waist and wider in the hips than the man');
  t.near(wm.kneeHeight, mm.kneeHeight, 1e-9, 'same knee height');
  t.near(wm.hipJointHeight, mm.hipJointHeight, 1e-9, 'same hip joint height');

  // ---- hands: a grip per hand, set by the clips or overridden by the owner
  both((h) => h.play('idle', { fade: 0, restart: true }));
  both((h) => h.update(0.1));
  t.ok(man.grip[0] > 0.2 && man.grip[0] < 0.45 && man.grip[1] > 0.2 && man.grip[1] < 0.45, `idle: hands hang relaxed (grip ${man.grip[0].toFixed(2)})`);
  const reach = (h, side) => node(h, `finger${side}12`).getWorldPosition(v).distanceTo(h.getBonePosition(`hand${side}`, w));
  man.setGrip('R', 0);
  man.update(0.02);
  const open = reach(man, 'R');
  const leftBefore = reach(man, 'L');
  man.setGrip('R', 1);
  man.update(0.02);
  const fist = reach(man, 'R');
  t.ok(fist < open - 0.03, `setGrip('R', 1) curls the fingers into the palm (fingertip bone ${(open * 100).toFixed(1)} cm -> ${(fist * 100).toFixed(1)} cm from the palm)`);
  t.near(reach(man, 'L'), leftBefore, 1e-9, 'the other hand is not affected');
  t.eq(man.grip[1], 1, 'grip reports the override');
  man.setGrip('R', null);
  man.update(0.02);
  t.ok(man.grip[1] < 0.45, 'setGrip(side, null) hands the grip back to the clip');
  t.ok(node(man, 'thumbR0') && node(man, 'thumbR1') && node(man, 'thumbL1'), 'each hand has a thumb of its own');
  for (const [clip, lo, hi, what] of [['run', 0.7, 1, 'fists'], ['brace', 0, 0.16, 'open palms'], ['wade', 0, 0.2, 'flat hands'], ['walk', 0.25, 0.5, 'a loose curl']]) {
    woman.play(clip, { fade: 0 });
    woman.update(0.2);
    t.ok(woman.grip[0] >= lo && woman.grip[0] <= hi && woman.grip[1] >= lo && woman.grip[1] <= hi, `${clip}: ${what} (grip ${woman.grip[1].toFixed(2)})`);
  }
  const lookoutMan = new Humanoid({ preset: 'crew', seed: 2 });
  lookoutMan.playOnce('point', { fade: 0 });
  await simulate(0.8, (dt) => lookoutMan.update(dt));
  t.ok(bend(node(lookoutMan, 'fingerR00')) < 0.2 && bend(node(lookoutMan, 'fingerR10')) > 0.9, 'point: the index finger is stretched out, the others are curled');
  lookoutMan.dispose();
  woman.play('idle', { fade: 0 });

  // ---- mouth: closed / open / shout, by API and from clips (eyes held shut so a blink cannot interfere)
  const face = mesh(man, 'head');
  man.play('idle', { fade: 0, restart: true });
  man.setEyesClosed(true);
  man.update(0.02);
  const shutMap = face.material.map;
  man.setMouth('open');
  await simulate(0.4, (dt) => man.update(dt));
  const openMap = face.material.map;
  const openJaw = face.morphTargetInfluences[0];
  t.ok(openMap !== shutMap, "setMouth('open') swaps the face texture");
  t.ok(openJaw > 0.1 && openJaw < 0.6, `setMouth('open') drops the jaw a little (${openJaw.toFixed(2)})`);
  man.setMouth('shout');
  await simulate(0.4, (dt) => man.update(dt));
  t.ok(face.material.map !== shutMap && face.material.map !== openMap, "setMouth('shout') has its own face texture");
  t.ok(face.morphTargetInfluences[0] > 0.9, `setMouth('shout') drops the jaw fully (${face.morphTargetInfluences[0].toFixed(2)})`);
  t.eq(man.mouth, 'shout', 'mouth reports the state');
  man.setMouth('closed');
  await simulate(0.5, (dt) => man.update(dt));
  t.ok(face.material.map === shutMap && face.morphTargetInfluences[0] < 0.02, "setMouth('closed') restores the face");
  man.playOnce('flinch', { fade: 0 });
  await simulate(0.15, (dt) => man.update(dt));
  t.ok(face.material.map === openMap, 'flinch opens the mouth by itself (a gasp)');
  await simulate(1.2, (dt) => man.update(dt));
  t.ok(face.material.map === shutMap, '...and closes it again');
  man.setEyesClosed(false);

  // ---- lifebelt: its own mesh on the chest joint, hidden until asked for
  for (const h of [man, woman]) {
    const belt = mesh(h, 'lifebelt');
    t.ok(belt && belt.visible === false && belt.parent.name === 'chest', `${h.outfit.key}: lifebelt mesh on the chest joint, hidden by default`);
    h.setLifebelt(true);
    t.ok(belt.visible === true && h.lifebelt === true, `${h.outfit.key}: setLifebelt(true) shows it`);
    h.setLifebelt(false);
    t.ok(belt.visible === false && h.lifebelt === false, `${h.outfit.key}: setLifebelt(false) hides it`);
  }
  const pax = new Humanoid({ preset: 'passenger', seed: 3 });
  t.ok(!mesh(pax, 'lifebelt'), 'a passenger has no lifebelt mesh until one is asked for');
  pax.setLifebelt(true);
  t.ok(mesh(pax, 'lifebelt')?.visible === true, 'setLifebelt(true) works on a passenger');

  // ---- wet line: per figure, keeps the highest level, null dries
  const wetOf = (h) => mesh(h, 'thighL').material.userData.uWet?.value.z;
  t.ok(wetOf(man) < 0 && man.wetLevel === null, 'clothes start dry');
  man.setWetLevel(0.9);
  t.near(wetOf(man), 0.9, 1e-6, 'setWetLevel(0.9) puts the wet line 0.9 m above the feet');
  for (const part of ['pelvis', 'chest', 'upperArmL', 'forearmR', 'shinR']) t.near(mesh(man, part).material.userData.uWet.value.z, 0.9, 1e-6, `the wet line reaches the ${part} material`);
  t.ok(wetOf(man2) < 0, 'another figure of the same variant stays dry');
  t.ok(mesh(man, 'thighL').material !== mesh(man2, 'thighL').material, 'wet materials are per figure');
  man.setWetLevel(0.4);
  t.near(wetOf(man), 0.9, 1e-6, 'a lower level does not dry the clothes: the highest level counts');
  t.eq(man.wetLevel, 0.9, 'wetLevel reports the line');
  man.setWetLevel(1.3);
  t.near(wetOf(man), 1.3, 1e-6, 'a higher level raises the line');
  man.setWetLevel(null);
  t.ok(wetOf(man) < 0 && man.wetLevel === null, 'setWetLevel(null) dries the clothes');
  pax.setWetLevel(0.5);
  t.near(wetOf(pax), 0.5 / (pax.height / 1.78), 1e-6, 'the wet line works on a merged passenger (in its own scale)');
  pax.dispose();

  // ---- the woman's long hair: past the shoulders, on the head AND the back, never inside the body
  const hair = mesh(woman, 'hair');
  woman.play('idle', { fade: 0, restart: true });
  woman.update(0.02);
  woman.group.updateMatrixWorld(true);
  /** Hair vertices in the figure's own frame (the pose on screen, morphs and skinning applied). */
  const hairPoints = () => {
    const out = [];
    const inv = new THREE.Matrix4().copy(woman.group.matrixWorld).invert();
    for (let i = 0; i < hair.geometry.attributes.position.count; i++) out.push(hair.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(hair.matrixWorld).applyMatrix4(inv));
    return out;
  };
  const rest = hair.geometry.attributes.position;
  const sw = hair.geometry.attributes.skinWeight;
  const shoulderY = node(woman, 'armL').getWorldPosition(new THREE.Vector3()).y;
  const headY = node(woman, 'head').getWorldPosition(new THREE.Vector3()).y;
  let hairLow = Infinity;
  let downBack = 0;
  let inFront = 0;
  for (const p of hairPoints()) {
    hairLow = Math.min(hairLow, p.y);
    if (p.y < shoulderY - 0.05 && p.z < -0.05) downBack++;
    if (p.y < shoulderY - 0.03 && p.z > 0.03) inFront++;
  }
  t.ok(hair.isSkinnedMesh && hair.skeleton.bones.map((b) => b.name).join() === 'head,neck,chest', 'long hair is one mesh skinned between head, neck and chest');
  t.ok(hairLow < shoulderY - 0.15 && hairLow > shoulderY - 0.26, `her hair reaches the shoulder blades (${((shoulderY - hairLow) * 100).toFixed(0)} cm below the shoulder joints)`);
  t.ok(downBack >= 30, `a sheet of hair lies down the back (${downBack} vertices below the shoulders)`);
  t.ok(inFront >= 4, `strands hang in front of the shoulders (${inFront} vertices)`);
  let headBound = true;
  let chestBound = true;
  for (let i = 0; i < rest.count; i++) {
    if (rest.getY(i) > 1.6 && sw.getX(i) < 0.999) headBound = false; // above the chin: the head alone
    if (rest.getY(i) < 1.44 && sw.getZ(i) < 0.999) chestBound = false; // below the shoulders: the chest alone
  }
  t.ok(headBound && chestBound, 'hair on the head follows the head, hair below the shoulders follows the chest');
  // it never runs into the body: every vertex below the chin stays outside the neck, chest and shoulder meshes
  // (each part is a loft along its bone, so a ray ACROSS the bone crosses its surface an odd number of times exactly
  // when it starts inside; the proxies are double-sided because a raycast skips back faces otherwise)
  const twoSided = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const solid = ['neck', 'chest', 'upperArmL', 'upperArmR'].map((n) => {
    const src = mesh(woman, n);
    const proxy = new THREE.Mesh(src.geometry, twoSided);
    proxy.matrixAutoUpdate = false;
    return { src, proxy };
  });
  const ray = new THREE.Raycaster();
  const across = new THREE.Vector3();
  // (two rays, in opposite directions, must agree: the chest mesh carries the collar, an open strip of cloth, and a
  // single ray that happens to pass through it would count a point lying on the collar as inside the chest)
  const insidePart = ({ src, proxy }, p) => {
    for (const sign of [1, -1]) {
      // a direction at right angles to the part's bone (its local Y)
      across.set(0.31 * sign, 0, -0.95 * sign).applyQuaternion(src.getWorldQuaternion(new THREE.Quaternion())).normalize();
      ray.set(p, across);
      if (ray.intersectObject(proxy, false).length % 2 === 0) return false;
    }
    return true;
  };
  const insideBody = (p) => solid.some((part) => insidePart(part, p));
  // allow: vertices that may touch the body in this pose (the strands in front of the shoulders hang from the chest,
  // so arms thrust forward against a door come up through their ends; nothing moves hair out of an arm's way)
  const buried = (label, allow = 0) => {
    woman.group.updateMatrixWorld(true);
    for (const { src, proxy } of solid) proxy.matrixWorld.copy(src.matrixWorld);
    let n = 0;
    const where = [];
    for (let i = 0; i < rest.count; i++) {
      if (rest.getY(i) > 1.56) continue;
      const wp = hair.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(hair.matrixWorld);
      if (!insideBody(wp)) continue;
      n++;
      // which part, and where the vertex is at rest (rig space): enough to find it in characters/hair.js
      const part = solid.find((s) => insidePart(s, wp));
      if (where.length < 4) where.push(`#${i} ${part.src.name} rest ${rest.getX(i).toFixed(3)},${rest.getY(i).toFixed(3)},${rest.getZ(i).toFixed(3)}`);
    }
    t.ok(n <= allow, `${label}: no hair inside the neck, chest or shoulders (${n} vertices${where.length ? ': ' + where.join('; ') : ''})`);
  };
  buried('idle');
  woman.setLookTarget(new THREE.Vector3(3, 1.2, 0.5));
  await simulate(1.2, (dt) => woman.update(dt));
  buried('head turned to the side');
  woman.setLookTarget(null);
  for (const clip of ['run', 'brace', 'tread', 'sleep']) {
    woman.play(clip, { fade: 0, restart: true });
    await simulate(0.45, (dt) => woman.update(dt));
    buried(clip, clip === 'brace' ? 6 : 0);
  }
  woman.play('idle', { fade: 0, restart: true });
  await simulate(1.2, (dt) => woman.update(dt));
  // with the lifebelt on, the strands in front lie over its cushions
  const beltMesh = mesh(woman, 'lifebelt');
  const inBelt = () => {
    woman.group.updateMatrixWorld(true);
    let n = 0;
    for (let i = 0; i < rest.count; i++) {
      if (rest.getY(i) > 1.5) continue;
      ray.set(hair.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(hair.matrixWorld), new THREE.Vector3(0, 0, 1));
      // a cushion in FRONT of a strand that hangs in front of the body = the strand is under it
      if (rest.getZ(i) > 0.02 && ray.intersectObject(beltMesh, false).length > 0) n++;
    }
    return n;
  };
  woman.setLifebelt(true);
  t.eq(hair.morphTargetInfluences[1], 1, 'setLifebelt(true) lifts the front strands (hair morph 1)');
  t.eq(inBelt(), 0, 'no strand runs into the lifebelt cushions');
  woman.setLifebelt(false);
  t.eq(hair.morphTargetInfluences[1], 0, 'setLifebelt(false) lets them down again');
  t.ok(mesh(man, 'hair').isSkinnedMesh !== true && mesh(man, 'hair').parent.name === 'head', "the man's short hair stays a plain mesh on the head joint");
  twoSided.dispose();

  // ---- wet hair: flatter and darker, on this figure only
  const size = (o) => new THREE.Box3().setFromObject(o, true).getSize(new THREE.Vector3());
  woman.group.updateMatrixWorld(true);
  const dry = size(hair);
  woman.setWet(1);
  const soaked = size(hair);
  t.eq(hair.morphTargetInfluences[0], 1, 'setWet(1) drives the hair morph');
  t.ok(soaked.x + soaked.z < dry.x + dry.z - 0.015, `wet hair lies flatter (${(dry.x * 100).toFixed(1)} x ${(dry.z * 100).toFixed(1)} cm -> ${(soaked.x * 100).toFixed(1)} x ${(soaked.z * 100).toFixed(1)} cm across)`);
  t.ok(Math.abs(soaked.y - dry.y) < 0.02, `wet hair keeps its length (${(dry.y * 100).toFixed(1)} -> ${(soaked.y * 100).toFixed(1)} cm)`);
  buried('wet');
  t.ok(hair.material.color.r < 0.7, 'wet hair is darker');
  man.setWet(0.6);
  t.ok(mesh(man, 'hair').material !== mesh(man2, 'hair').material && mesh(man2, 'hair').material.color.r === 1, 'the shared hair material is untouched');
  t.eq(man.wet, 0.6, 'wet reports the amount');
  woman.setWet(0);
  man.setWet(0);

  // ---- shiver: a tremor on top of the clip, gone when switched off
  for (const h of [man, man2]) h.play('idle', { fade: 0, restart: true });
  let tremor = 0;
  man.setShiver(1);
  await simulate(1, (dt) => {
    man.update(dt);
    man2.update(dt);
    tremor = Math.max(tremor, man.getBonePosition('head', v).distanceTo(man2.getBonePosition('head', w)));
  });
  t.ok(tremor > 0.002 && tremor < 0.08, `setShiver(1) moves the head against the plain clip by up to ${(tremor * 100).toFixed(1)} cm`);
  for (const b of ['footL', 'footR']) t.ok(man.getBonePosition(b, v).distanceTo(man2.getBonePosition(b, w)) < 1e-9, `shiver leaves the planted ${b} alone`);
  man.setShiver(0);
  man.update(1 / 60);
  man2.update(1 / 60);
  t.ok(man.getBonePosition('head', v).distanceTo(man2.getBonePosition('head', w)) < 1e-9, 'setShiver(0) is exactly the clip again');

  // (two figures of their own: what follows must not move the clocks of the pair above)
  const wd = new Humanoid({ preset: 'hero' });
  const wd2 = new Humanoid({ preset: 'hero' });
  // ---- first person: posed, not drawn; the eyes are on the front of the head, at eye level
  let drawn = 0;
  const countDrawn = (h) => {
    drawn = 0;
    h.group.traverseVisible((o) => {
      if (o.isMesh && o.name !== 'groundShadow') drawn++;
    });
    return drawn;
  };
  const before = countDrawn(wd);
  wd.setFirstPerson(true);
  t.ok(wd.firstPerson === true && countDrawn(wd) <= 1, `setFirstPerson(true): the figure is not drawn (${before} meshes -> ${drawn})`);
  wd.update(1 / 60);
  const eyes = wd.getBonePosition('eyes', new THREE.Vector3());
  const headC = wd.getBonePosition('head', new THREE.Vector3());
  t.ok(eyes.z - headC.z > 0.05 && Math.abs(eyes.y - 1.63) < 0.04 && Math.abs(eyes.x) < 0.03, `the 'eyes' bone is on the face at eye level (${eyes.y.toFixed(3)} m up, ${((eyes.z - headC.z) * 100).toFixed(1)} cm ahead of the head centre)`);
  wd.setFirstPerson(false);
  t.ok(wd.firstPerson === false && countDrawn(wd) === before, 'setFirstPerson(false) shows it again');

  // ---- the walk in water: heavier with depth, same stride timing, feet still on the floor; gaits change in step
  for (const h of [wd, wd2]) h.play('walk', { fade: 0, restart: true });
  wd.setWade(1, true);
  let wadeLift = 0;
  let dryLift = 0;
  let wadeLow = Infinity;
  await simulate(1.6, (dt) => {
    wd.update(dt);
    wd2.update(dt);
    const a = wd.getBonePosition('footL', v).y;
    wadeLift = Math.max(wadeLift, a);
    wadeLow = Math.min(wadeLow, a);
    dryLift = Math.max(dryLift, wd2.getBonePosition('footL', w).y);
  });
  t.ok(wadeLift > dryLift + 0.05, `setWade(1): the walking foot is lifted clear of the water (${(wadeLift * 100).toFixed(1)} cm against ${(dryLift * 100).toFixed(1)} cm dry)`);
  t.ok(wadeLow > 0.07 && wadeLow < 0.08, `...and still comes down on the floor (ankle ${(wadeLow * 100).toFixed(1)} cm)`);
  t.ok(wd.duration('walk') === wd2.duration('walk') && wd.groundSpeed('walk') === GAIT.walk.speed, 'the stride keeps its timing and its ground speed');
  wd.setWade(0, true);
  wd.play('walk', { fade: 0, restart: true });
  await simulate(0.37, (dt) => wd.update(dt));
  const phase = (h, clip) => (h._clip.time / h.duration(clip)) % 1;
  const ph0 = phase(wd, 'walk');
  wd.play('wade', { fade: 0.5, sync: true });
  t.near(phase(wd, 'wade'), ph0, 1e-6, 'play(..., { sync: true }) starts the new gait at the same point of the stride');
  wd.dispose();
  wd2.dispose();

  // ---- look target: the head turns a little toward it, never past what a neck can do, and comes back
  const yawOf = (h) => {
    mesh(h, 'head').getWorldDirection(v);
    return Math.atan2(v.x, v.z);
  };
  man.setLookTarget(new THREE.Vector3(3, 1.6, 1.5));
  await simulate(1.5, (dt) => {
    man.update(dt);
    man2.update(dt);
  });
  const turned = yawOf(man) - yawOf(man2);
  t.ok(turned > 0.2 && turned < 0.8, `setLookTarget turns the head toward a point on his left (${((turned * 180) / Math.PI).toFixed(0)} deg)`);
  man.setLookTarget(new THREE.Vector3(-0.5, 1.6, -4));
  await simulate(2, (dt) => {
    man.update(dt);
    man2.update(dt);
  });
  const behind = yawOf(man) - yawOf(man2);
  t.ok(behind < -0.3 && behind > -0.8, `a target behind him is clamped (${((behind * 180) / Math.PI).toFixed(0)} deg)`);
  man.setLookTarget(null);
  await simulate(2, (dt) => {
    man.update(dt);
    man2.update(dt);
  });
  t.ok(Math.abs(yawOf(man) - yawOf(man2)) < 0.01, 'setLookTarget(null) lets the head go back to the clip');

  // ---- contact shadow: one shared quad and material, a child of the group, faded by the owner or by the pose
  const sa = mesh(man, 'groundShadow');
  const sb = mesh(woman, 'groundShadow');
  t.ok(sa && sa.parent === man.group, 'the contact shadow is a child of the figure group');
  t.ok(sa.geometry === sb.geometry && sa.material === sb.material, 'all figures share ONE shadow geometry and material');
  t.ok(sa.material.transparent && sa.material.depthWrite === false && sa.material.polygonOffset === true, 'shadow material: transparent, no depth write, polygon offset');
  t.ok(sa.renderOrder > 0 && sa.renderOrder < 5 && !sa.castShadow, `shadow render order ${sa.renderOrder} is above floors (0) and below the water (5)`);
  t.ok(sa.scale.x > 0.5 && sa.scale.x < 0.62 && sa.scale.z > 0.36 && sa.scale.z < 0.47, `shadow is about 0.55 x 0.40 m (${sa.scale.x.toFixed(2)} x ${sa.scale.z.toFixed(2)})`);
  t.near(sa.material.uniforms.uOpacity.value, 0.45, 1e-9, 'shadow opacity 0.45 at the centre');
  t.near(sa.scale.y / sa.scale.x, 1, 1e-6, 'full strength while standing on the floor');
  t.ok(sa.position.y > 0 && sa.position.y < 0.03, 'it lies just above the floor');
  man.setGroundShadow(0.5);
  t.near(sa.scale.y / sa.scale.x, 0.5, 1e-6, 'setGroundShadow(0.5) halves its strength');
  man.setGroundShadow(0);
  t.ok(sa.parent === null, 'setGroundShadow(0) removes it');
  man.setGroundShadow(1, 0.25);
  t.ok(sa.parent === man.group && Math.abs(sa.position.y - (0.012 - 0.25)) < 1e-6, 'lifted 0.25 m by the owner: the shadow stays on the floor');
  const low = [sa.scale.x, sa.scale.y / sa.scale.x];
  t.ok(low[0] < 0.5 && low[1] < 1, `0.25 m up: a smaller, fainter shadow (${low[0].toFixed(2)} m, strength ${low[1].toFixed(2)})`);
  man.setGroundShadow(1, 0.54);
  t.ok(sa.parent === man.group && sa.scale.x < low[0] && sa.scale.y / sa.scale.x < low[1] && sa.scale.y / sa.scale.x > 0.4, `at the top of a jump (0.54 m) it is smaller and fainter still, but there (${sa.scale.x.toFixed(2)} m, strength ${(sa.scale.y / sa.scale.x).toFixed(2)})`);
  man.setGroundShadow(1, 2);
  t.ok(sa.parent === null, 'high above the floor there is no shadow');
  man.setGroundShadow(1);
  const bare = new Humanoid({ preset: 'hero', female: true, groundShadow: false });
  t.ok(!mesh(bare, 'groundShadow'), 'groundShadow: false builds no shadow');
  t.noThrow(() => {
    bare.setGroundShadow(1, 0.2);
    bare.setEyesClosed(false);
    for (let i = 0; i < 4; i++) bare.update(1 / 30);
  }, 'a figure without a shadow still takes setGroundShadow and updates (the portrait cards)');
  bare.dispose();
  // the jump clip tucks the feet up: the shadow shrinks by itself
  woman.play('idle', { fade: 0 });
  woman.update(0.02);
  const standing = sb.scale.x;
  woman.playOnce('jump', { fade: 0 });
  await simulate(0.28, (dt) => woman.update(dt));
  t.ok(sb.scale.x < standing * 0.95, `jump: the shadow shrinks as the feet come up (${standing.toFixed(2)} -> ${sb.scale.x.toFixed(2)})`);
  await simulate(1, (dt) => woman.update(dt));

  // ---- dispose() gives back every shared geometry, texture and material
  man.dispose();
  man2.dispose();
  woman.dispose();
  t.ok(!man.group.parent && !woman.group.parent, 'dispose detaches the groups');
  for (let i = 0; i < 3; i++) {
    for (const opts of [{ preset: 'hero' }, { preset: 'hero', female: true }, { preset: 'passenger', seed: 5 + i }, { preset: 'crew', seed: 2 }]) {
      const h = new Humanoid(opts);
      h.setMouth('shout');
      h.setEyesClosed(true);
      h.setLifebelt(true);
      h.setWetLevel(1);
      h.setWet(1);
      h.setShiver(1);
      h.playOnce('flinch');
      for (let k = 0; k < 6; k++) h.update(1 / 30);
      h.dispose();
    }
  }
  const end = cacheStats();
  t.ok(end.geometries === cachesAtStart.geometries && end.textures === cachesAtStart.textures && end.materials === cachesAtStart.materials, `dispose() releases everything (caches: ${JSON.stringify(cachesAtStart)} -> ${JSON.stringify(end)})`);
}
