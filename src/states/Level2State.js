// Runs Part 2, "The Flooded Corridor" (the second half of chapter 1). Restart and quit are funnelled through here
// so the level never has to know about other states. A retry after a death (or Restart from the pause menu) takes
// the part up again at its last checkpoint - before the wedge, before the fire door - with the health saved there.
// The chapter's results screen comes at the end of this part; Continue then leads to chapter 2.
//   enter({ checkpoint, carry })   checkpoint: null (the beginning) | 'wedge' | 'firedoor'
//                                  carry: the cabin has just handed over (the chapter's figures so far are kept)

import { Level2Corridor } from '../level/Level2Corridor.js';
import { beginPart } from '../core/progress.js';

export class Level2State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level2Corridor(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = (checkpoint) => this._leave('level2', { checkpoint: checkpoint || null, carry: true });
    this.level.onQuit = () => this._leave('title', {});
    this.level.onReplayChapter = () => this._leave('level1', { skipIntro: true }); // Replay on the results: the chapter again
    if (game.hasState('level3')) this.level.onContinue = () => this._leave('level3', {});
    const checkpoint = params.checkpoint || null;
    if (!checkpoint) beginPart(1, false); // (a retry keeps the checkpoint and the health saved at it)
    this.level.start({ checkpoint, carry: !!params.carry });
    this.level.update(0);
    game.ui.fade(0, checkpoint ? 0.7 : 1.8);
  }

  get scene() {
    return this.level.scene;
  }

  get camera() {
    return this.level.camera;
  }

  async _leave(next, params) {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    game.ui.hidePause();
    game.ui.hideLevelComplete();
    game.ui.hideGameOver();
    game.setPaused(false);
    game.audio.stopAll({ fade: 0.6 });
    await game.ui.fade(1, 0.6);
    game.setState(next, params);
  }

  // While fading out to the next state the level holds still, so no scripted beat can start under the fade.
  update(dt) {
    if (!this._leaving) this.level.update(dt);
  }

  exit() {
    const { ui } = this.game;
    ui.hidePause();
    ui.hideLevelComplete();
    ui.hideGameOver();
    ui.setLetterbox(false, 0);
    this.level.dispose();
  }
}
