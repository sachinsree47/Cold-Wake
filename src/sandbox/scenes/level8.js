// Sandbox scene: Part 8, "Cold Water" (level/Level8Sea.js), run as it is in the game, for stills before the part is
// registered in main.js. The level drives its own camera.
//
//   /sandbox.html?scene=level8                     from the rail (the opening film)
//   /sandbox.html?scene=level8&checkpoint=swim     at a checkpoint ('under', 'swim', 'wreck1' .. 'wreck3')
//   /sandbox.html?scene=level8&beat=breakers       at the start of a beat (debug.skipTo)
//   gender=f                                       the woman
// window.__sandbox.level is the level: tools/shot.mjs steps drive it with level.debug (timeScale(0) freezes it,
// step(seconds) runs it on frame by frame), and window.__game.input.simulatePointer / simulate for the mouse and keys.

import { Level8Sea } from '../../level/Level8Sea.js';
import { setProfile } from '../../core/profile.js';
import { beginPart, resetProgress, setFlag } from '../../core/progress.js';

export default async function ({ game, DEBUG }) {
  resetProgress();
  beginPart(4, false);
  setProfile({ gender: DEBUG.str('gender', 'm') === 'f' ? 'f' : 'm', firstName: 'Eli' });
  setFlag('photo', true);
  const level = new Level8Sea(game);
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
