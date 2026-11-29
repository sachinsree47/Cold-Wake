// Runs Part 3, "The Lift Shaft" (the first half of chapter 2, "Someone Inside"). Restart and quit are funnelled
// through here so the level never has to know about other states. A retry after a loss (or Restart from the pause
// menu) takes the part up again at its last checkpoint (on the ladder, on the car's roof before the brake, or back
// in the lobby) with the health saved there.
// The part has no results screen when Part 4 is in the build: it runs straight on into the grand staircase.
//   enter({ checkpoint })   checkpoint: null (the beginning) | 'climb' | 'brake' | 'lobby'

import { Level3Lift } from '../level/Level3Lift.js';
import { beginPart } from '../core/progress.js';

export class Level3State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level3Lift(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = (checkpoint) => this._leave('level3', { checkpoint: checkpoint || null });
    this.level.onQuit = () => this._leave('title', {});
    if (game.hasState('level4')) this.level.onNextPart = () => this._leave('level4', { carry: true }, 0.2);
    const checkpoint = params.checkpoint || null;
    if (!checkpoint) beginPart(2, true); // (a retry keeps the checkpoint and the health saved at it)
    this.level.start({ checkpoint });
    this.level.update(0);
    game.ui.fade(0, checkpoint ? 0.7 : 1.8);
  }

  get scene() {
    return this.level.scene;
  }

  get camera() {
    return this.level.camera;
  }

  async _leave(next, params, fade = 0.6) {
    if (this._leaving) return;
    this._leaving = true;
    const { game } = this;
    game.ui.hidePause();
    game.ui.hideLevelComplete();
    game.ui.hideGameOver();
    game.setPaused(false);
    game.audio.stopAll({ fade });
    await game.ui.fade(1, fade);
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
