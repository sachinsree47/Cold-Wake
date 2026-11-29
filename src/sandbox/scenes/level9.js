// Sandbox scene: Part 9, "The Flare" (level/Level9Flare.js), run as it is in the game, for stills before the part is
// registered in main.js. The level drives its own camera.
//
//   /sandbox.html?scene=level9                     from the foot of the ice (the opening film)
//   /sandbox.html?scene=level9&checkpoint=reload   at a checkpoint ('shelf', 'reload')
//   /sandbox.html?scene=level9&beat=seen           at the start of a beat (debug.skipTo)
//   gender=f                                       the woman
// window.__sandbox.level is the level: tools/shot.mjs steps drive it with level.debug (timeScale(0) freezes it,
// step(seconds) runs it on frame by frame, win() finishes what is in hand).

import { Level9Flare } from '../../level/Level9Flare.js';
import { setProfile } from '../../core/profile.js';
import { beginPart, resetProgress, setFlag } from '../../core/progress.js';

export default async function ({ game, DEBUG }) {
  resetProgress();
  beginPart(5, true);
  setProfile({ gender: DEBUG.str('gender', 'm') === 'f' ? 'f' : 'm', firstName: 'Eli' });
  setFlag('photo', true);
  setFlag('cold', 0.6);
  const level = new Level9Flare(game);
  await level.build();
  const checkpoint = DEBUG.str('checkpoint', '') || null;
  level.start({ checkpoint, carry: true });
  const beat = DEBUG.str('beat', '');
  if (beat) level.debug.skipTo(beat);
  level.update(0);
  return {
    scene: level.scene,
    camera: level.camera,
    update(dt) {
      level.update(dt);
    },
    dispose() {
      level.dispose();
    },
    api: { level },
  };
}
