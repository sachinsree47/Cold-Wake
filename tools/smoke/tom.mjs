// Tom, the boy (characters preset 'boy'): a child's proportions on the common skeleton, every clip, budgets, disposal.

import { Humanoid, HUMANOID_CLIPS } from '../../src/characters/Humanoid.js';
import { cacheStats } from '../../src/characters/body.js';
import { simulate, finite } from './_util.mjs';

export default async function (t) {
  const THREE = await import('three');
  const before = cacheStats();
  const tom = new Humanoid({ preset: 'boy' });
  const man = new Humanoid({ preset: 'hero' });
  tom.update(0);
  man.update(0);

  const m = tom.measure();
  const a = man.measure();
  t.ok(tom.outfit.child === true && !tom.female, 'the boy preset is a child, and a boy');
  t.ok(m.height > 1.25 && m.height < 1.45, `the boy stands ${m.height.toFixed(2)} m (a nine-year-old: 1.25 .. 1.45)`);
  t.ok(m.height < a.height * 0.82, `he is clearly smaller than the hero (${m.height.toFixed(2)} against ${a.height.toFixed(2)})`);
  const heads = m.height / m.headHeight;
  const adult = a.height / a.headHeight;
  t.ok(heads > 5.4 && heads < 6.8, `a child's proportions: ${heads.toFixed(1)} heads tall (5.4 .. 6.8; the hero is ${adult.toFixed(1)})`);

  // every clip plays on the small figure without a NaN
  const p = new THREE.Vector3();
  let sane = true;
  for (const clip of HUMANOID_CLIPS) {
    tom.play(clip, { fade: 0 });
    await simulate(0.5, (dt) => {
      tom.update(dt);
      for (const bone of ['head', 'handL', 'handR', 'footL', 'footR']) if (!finite(tom.getBonePosition(bone, p))) sane = false;
    });
  }
  t.ok(sane, `all ${HUMANOID_CLIPS.length} clips pose the boy without a NaN`);

  // his gait covers less ground than a man's: the follower must run to keep up, which is what a child does
  t.ok(tom.groundSpeed('run') < man.groundSpeed('run') && tom.groundSpeed('run') > 2.2, `his run covers ${tom.groundSpeed('run').toFixed(2)} m/s (the hero ${man.groundSpeed('run').toFixed(2)})`);

  // budget: he is a crowd-class figure
  let triangles = 0;
  let meshes = 0;
  tom.group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    meshes++;
    const g = o.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  t.ok(triangles <= 3500 && meshes <= 12, `the boy: ${meshes} meshes, ${triangles} triangles (<= 12, <= 3500)`);

  // the feet are on the floor in the idle pose
  tom.play('idle', { fade: 0 });
  tom.update(0);
  t.ok(tom.getBonePosition('footL', p).y < 0.09 && p.y > 0.02, `his ankles are just above the floor (${p.y.toFixed(3)} m)`);
  t.ok(tom.getBonePosition('eyes', p).y > 1.0 && p.y < 1.32, `his eyes are at ${p.y.toFixed(2)} m`);

  tom.dispose();
  man.dispose();
  const after = cacheStats();
  t.ok(after.geometries === before.geometries && after.textures === before.textures && after.materials === before.materials, 'dispose gives every shared resource back');
}
