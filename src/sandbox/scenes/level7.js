// Sandbox scene: Part 7, "The Last Boat", the real level (Level7Boat) before it is registered in main.js. For stills
// (tools/shot.mjs) and looking about.
//
//   /sandbox.html?scene=level7                       the part from its first frame
//   /sandbox.html?scene=level7&beat=davit            straight to a beat (Level7Boat.debug.skipTo)
//   /sandbox.html?scene=level7&checkpoint=run        a retry at a checkpoint
//   &freeze=1                                        the game's own clock stopped: step it with window.__sandbox.step(s)
//
// window.__sandbox: { level, step(seconds, dt = 1/60), skip(beat), info() }

import { setProfile } from '../../core/profile.js';
import { resetProgress, beginPart } from '../../core/progress.js';
import { Level7Boat } from '../../level/Level7Boat.js';

export default async function ({ game, DEBUG }) {
  resetProgress();
  beginPart(4, true);
  setProfile({ gender: DEBUG.str('gender', 'm'), firstName: 'Elias' });
  const level = new Level7Boat(game);
  await level.build();
  const cp = DEBUG.str('checkpoint', '');
  level.start(cp ? { checkpoint: cp } : {});
  const beat = DEBUG.str('beat', '');
  if (beat) level.debug.skipTo(beat);
  level.update(0);
  // (async: the level's scripted sequences await its own clock, so their promises must settle between frames)
  const step = async (seconds, dt = 1 / 60) => {
    const n = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < n; i++) {
      game.ui.update?.(dt);
      level.update(dt);
      game.input.endFrame?.();
      for (let k = 0; k < 6; k++) await null;
    }
    return level.debug.info();
  };
  const input = game.input;
  const vp = game.viewport;
  /** On the davit's arm: the mouse held against the lean (as a steady player would), W while steady. */
  const balance = async (seconds, walk = true) => {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      const a = level._arm;
      if (a && level.phase === 'arm') {
        const want = (2.6 * Math.sin(a.b) + 2.2 * a.v + 2.5 * a.b) / 3.12;
        input.simulatePointer(vp.width / 2 + Math.max(-1.25, Math.min(1.25, want)) * vp.width * 0.25, vp.height / 2, false);
        input.simulate('KeyW', walk && Math.abs(a.b) < 0.12);
      } else input.simulate('KeyW', false);
      await step(1 / 60);
    }
    input.simulate('KeyW', false);
    return level.debug.info();
  };
  return {
    scene: level.scene,
    camera: level.camera,
    update(dt) {
      level.update(dt);
    },
    dispose() {
      level.dispose();
    },
    api: { level, step, balance, input, skip: (b) => level.debug.skipTo(b), info: () => level.debug.info() },
  };
}
