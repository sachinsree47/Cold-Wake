// Runs Part 9, "The Flare" (chapter 5, the last; the end of the game). Restart and quit are funnelled through here so
// the level never has to know about other states. A retry after a loss (or Restart from the pause menu) takes the part
// up again at its last checkpoint (in the boat before the climb, or on the top of the ice with the last cartridge) with
// the health saved there, else at dawn in the boat. The end of the part is the end of the game: the last card, the
// title, the credits and the totals for the whole game (Level9Flare._credits); the totals screen's Replay plays the
// part again, Menu goes to the title.
//   enter({ checkpoint, carry })   checkpoint: null | 'climb' | 'shelf'
//                                  carry: the chapter before has just handed over (no chapter card)

import { Level9Flare } from '../level/Level9Flare.js';
import { beginPart } from '../core/progress.js';

export class Level9State {
  constructor(game) {
    this.game = game;
    this._leaving = false;
  }

  async enter(params = {}) {
    const { game } = this;
    this._leaving = false;
    game.ui.fade(1, 0);
    game.ui.showLoading('Loading');
    this.level = new Level9Flare(game);
    await this.level.build();
    game.ui.hideLoading();
    this.level.onRestart = (checkpoint) => this._leave('level9', { checkpoint: checkpoint || null, carry: true });
    this.level.onQuit = () => this._leave('title', {});
    const checkpoint = params.checkpoint || null;
    if (!checkpoint) beginPart(5, true);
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
