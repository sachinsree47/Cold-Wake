// MashChallenge - the rules of the jammed cabin door (DOOR_MASH in config.js) as plain state, no rendering.
//
//   step(dt, presses)   advance one frame with this frame's number of F presses; afterwards:
//     hit               true if a press was accepted this frame
//     stageUp           the stage just reached this frame (1..stages.length) or 0
//   progress 0..1, stage (number of thresholds passed), presses (accepted), complete (progress >= 1)
//
// A press closer than minPressInterval to the previous one is ignored (key bounce). After decayDelay without a
// press the progress drains at decayPerSec, but never below the last stage threshold reached.

import { DOOR_MASH } from '../config.js';

export class MashChallenge {
  constructor(rules = DOOR_MASH) {
    this.rules = rules;
    this.reset();
  }

  reset() {
    this.progress = 0;
    this.stage = 0;
    this.presses = 0;
    this.sincePress = Infinity;
    this.hit = false;
    this.stageUp = 0;
  }

  get stages() {
    return this.rules.stages.length;
  }

  get floor() {
    return this.stage > 0 ? this.rules.stages[this.stage - 1] : 0;
  }

  get complete() {
    return this.progress >= 1;
  }

  step(dt, presses) {
    const r = this.rules;
    this.sincePress += dt;
    this.hit = false;
    this.stageUp = 0;
    if (presses > 0 && this.sincePress >= r.minPressInterval) {
      this.sincePress = 0;
      this.presses++;
      this.progress = Math.min(1, this.progress + r.perPress);
      this.hit = true;
    } else if (this.sincePress > r.decayDelay) {
      this.progress = Math.max(this.floor, this.progress - r.decayPerSec * dt);
    }
    // a tiny epsilon so that e.g. 8 x 0.043 counts as reaching 0.34 despite floating point
    while (this.stage < r.stages.length && this.progress >= r.stages[this.stage] - 1e-9) {
      this.stage++;
      this.stageUp = this.stage;
    }
  }
}
