// MorseTask - send a message on a Morse key. A short press of the key is a dot, a longer one a dash; the message
// is a list of groups (one per letter or figure) and a wrong mark means that group is sent again from its first
// mark. Used in the wireless room: SOS, then the ship's position.
//
//   new MorseTask({
//     key = 'F',
//     groups = ['...', '---', '...'],     one string of '.' and '-' per character
//     names = [],                          what each group is ('S', 'O', 'S'), for the prompt strip; optional
//     dash = 0.24,                         a press held this long or longer is a dash
//     tooLong = 1.5,                       ...and held this long it is no mark at all: the group starts again
//   })
//   group                index of the group being sent (0-based)          groups: their number is `count`
//   index                marks of that group sent so far                  pattern: the group's marks ('.-')
//   expected             '.' | '-' | null: the mark wanted next           name: the group's name ('' if none given)
//   holding              the key is down now                              held: seconds it has been down
//   mark                 this frame: the mark just sent ('.' or '-'), right or wrong; else null
//   cue === 'group'      on the frame a group is finished (the level lets the next one be tapped out)
//   shock()              the level calls it when the set arcs with the key down: the group starts again, and the
//                        key must be let go before it counts again. A slip of kind 'shock'.
//   skipTo(group)        start again at the first mark of `group` (a retry from a checkpoint)
//   lock()               ignore the key until it has been let go (a press begun before the key was the player's)
//   slip kinds: 'wrong' (a dot for a dash or a dash for a dot), 'long' (held far too long), 'shock'
//   progress             marks sent of all the marks in the message (it falls back when a group starts again)
// See Task.js for the members every task has.

import { Task } from './Task.js';

export class MorseTask extends Task {
  constructor({ key = 'F', groups = ['...', '---', '...'], names = [], dash = 0.24, tooLong = 1.5 } = {}) {
    super();
    this.key = key;
    this.patterns = groups.map((g) => String(g).replace(/[^.-]/g, '')).filter((g) => g.length > 0);
    this.names = names.slice();
    this.count = this.patterns.length;
    this.dash = dash;
    this.tooLong = tooLong;
    this._total = this.patterns.reduce((n, g) => n + g.length, 0) || 1;
    this._before = [];
    let n = 0;
    for (const g of this.patterns) {
      this._before.push(n);
      n += g.length;
    }
    this.reset();
  }

  reset() {
    super.reset();
    this.group = 0;
    this.index = 0;
    this.holding = false;
    this.held = 0;
    this.mark = null;
    this._down = false; // a press in progress that will become a mark
    this._locked = false; // the key must come up before it counts again
  }

  get pattern() {
    return this.patterns[Math.min(this.group, this.count - 1)] || '';
  }

  get name() {
    return this.names[this.group] || '';
  }

  get expected() {
    if (this.complete || this.failed) return null;
    return this.pattern[this.index] || null;
  }

  skipTo(group) {
    this.group = Math.max(0, Math.min(this.count - 1, Math.round(group) || 0));
    this.index = 0;
    this._down = false;
    this.held = 0;
    this._setProgress();
  }

  lock() {
    this._down = false;
    this._locked = true;
    this.held = 0;
  }

  shock() {
    if (this.complete || this.failed) return;
    this.index = 0;
    this._down = false;
    this._locked = true;
    this.held = 0;
    this._slip('shock');
    this._setProgress();
  }

  step(dt, snap) {
    const h = this._begin(dt);
    this.mark = null;
    if (this.complete || this.failed) return this;
    const down = !!snap.down[this.key];
    const pressed = snap.pressed[this.key] > 0;
    this.holding = down;
    if (this._locked) {
      if (!down) this._locked = false;
      this.held = 0;
      return this;
    }
    if (this._down) {
      this.held += h;
      if (this.held >= this.tooLong) {
        // leaning on the key is not a dash: nothing is sent, and the group has to be begun again
        this._down = false;
        this._locked = down;
        this.held = 0;
        this.index = 0;
        this._slip('long');
        this._setProgress();
      } else if (!down) {
        this._down = false;
        this._send(this.held >= this.dash ? '-' : '.');
        this.held = 0;
      }
    } else if (down) {
      this._down = true;
      this.held = 0;
    } else if (pressed) {
      this._send('.'); // down and up again inside one frame
    }
    return this;
  }

  _send(mark) {
    this.mark = mark;
    if (mark === this.expected) {
      this._hit();
      this.index++;
      if (this.index >= this.pattern.length) {
        this.group++;
        this.index = 0;
        this.cue = 'group';
        if (this.group >= this.count) {
          this.group = this.count - 1;
          this.index = this.pattern.length;
          this._finish();
          return;
        }
      }
    } else {
      this.index = 0;
      this._slip('wrong');
    }
    this._setProgress();
  }

  _setProgress() {
    this.progress = Math.min(0.999, ((this._before[this.group] || 0) + this.index) / this._total);
  }

  keys() {
    // (key 'M' is the left mouse button: the key on the desk is worked with the mouse from the second Part 6 on)
    return [{ key: this.key === 'M' ? 'Mouse' : this.key, state: this.holding ? 'hold' : 'next' }];
  }
}

/** International Morse for the letters and figures a ship's position needs. */
export const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
};

/** The groups and names of a text: toMorse('SOS') -> { groups: ['...', '---', '...'], names: ['S', 'O', 'S'] }. */
export function toMorse(text) {
  const groups = [];
  const names = [];
  for (const ch of String(text).toUpperCase()) {
    if (!MORSE[ch]) continue;
    groups.push(MORSE[ch]);
    names.push(ch);
  }
  return { groups, names };
}
