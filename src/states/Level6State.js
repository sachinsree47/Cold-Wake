// Runs Part 6, "The Wireless Room" (the second half of chapter 3, "The Message"). Restart and quit are funnelled
// through here so the level never has to know about other states. A retry after a loss (or Restart from the pause
// menu) takes the part up again at its checkpoint - the hatch off, the wire fast, or SOS sent - with the health saved
// there, else at the door. The chapter's results screen comes at the end of this part; Continue then leads to
// chapter 4 when it is in the build.
//   enter({ checkpoint, carry })   checkpoint: null (the door) | 'roof' | 'sos' | 'position'
//                                  carry: the drowned deck has just handed over (the chapter's figures so far are kept)

import { Level6Wireless } from '../level/Level6Wireless.js';
import { beginPart } from '../core/progress.js';

export class Level6State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level6Wireless(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = (checkpoint) => this._leave('level6', { checkpoint: checkpoint || null, carry: true });
    this.level.onQuit = () => this._leave('title', {});
    this.level.onReplayChapter = () => this._leave(game.hasState('level5') ? 'level5' : 'level6', {}); // Replay on the results: the chapter again
    // (from the wireless room: the short boarding scene, 'level7', which runs straight on into the ice, 'level9')
    if (game.hasState('level7') || game.hasState('level9')) this.level.onContinue = () => this._leave(game.hasState('level7') ? 'level7' : 'level9', {});
    const checkpoint = params.checkpoint || null;
    if (!checkpoint) beginPart(3, false); // (a retry keeps the checkpoint and the health saved at it)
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
