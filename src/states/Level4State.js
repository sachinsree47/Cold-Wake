// Runs Part 4, "The Waterfall" (the second half of chapter 2, "Someone Inside"). Restart and quit are funnelled
// through here so the level never has to know about other states. A retry after a loss (or Restart from the pause
// menu) takes the part up again at its last checkpoint (the half landing, before the swing, or the top landing)
// with the health saved there, else in the flooded hall. The chapter's results screen comes at the end of this
// part; Continue then leads to chapter 3 when it is in the build.
//   enter({ checkpoint, carry })   checkpoint: null (the flooded hall) | 'landing' | 'swing' | 'top'
//                                  carry: the lift has just handed over (the chapter's figures so far are kept)

import { Level4Stairs } from '../level/Level4Stairs.js';
import { beginPart } from '../core/progress.js';

export class Level4State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level4Stairs(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = (checkpoint) => this._leave('level4', { checkpoint: checkpoint || null, carry: true });
    this.level.onQuit = () => this._leave('title', {});
    this.level.onReplayChapter = () => this._leave(game.hasState('level3') ? 'level3' : 'level4', {}); // Replay on the results: the chapter again
    if (game.hasState('level5')) this.level.onContinue = () => this._leave('level5', {});
    const checkpoint = params.checkpoint || null;
    if (!checkpoint) beginPart(2, false); // (a retry keeps the checkpoint and the health saved at it)
    this.level.start({ checkpoint, carry: !!params.carry });
    this.level.update(0);
    game.ui.fade(0, checkpoint ? 0.7 : 1.4);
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
