// =====================================================================================================
// voice.js - spoken narration and dialogue, through the browser's built-in speech synthesis (Web Speech API).
//
// There are still no audio files: the words are spoken by whatever voices the player's browser and operating
// system provide. Each speaker in the story is a ROLE with its own voice, pitch and pace:
//   narrator    the film's narration and the closing line              a calm, low man's voice
//   hero        the player's character                                  a WOMAN's voice when the chosen avatar is the
//                                                                       woman, a MAN's voice when it is the man
//   lookout, steward (Amos Pell), officer, bosun, crewman, passenger, voice (someone heard through a door)
// Where the machine has several voices, the narrator, the hero and the others get different ones; where it has
// one or two, pitch and pace keep them apart. With no voice of the right sex installed, the nearest voice is
// shifted in pitch instead.
//
// CONTRACT (owned by AudioEngine, which applies mute, pause and stopAll to it)
//   new VoiceOver()
//   available: boolean                the browser can speak
//   enabled: boolean                  false = stay silent (set from ?voice=0)
//   say(text, opts?) -> boolean       speak a line. opts: { role?, speaker?, urgent?, onStart?, onEnd? }
//                                       role     one of VOICE_ROLES; when absent it is worked out from `speaker`
//                                                (no speaker = narrator; a known label such as 'Lookout' = that
//                                                role; anything else = the hero)
//                                       urgent   cut off the line being spoken (and drop those waiting) instead of
//                                                waiting behind them
//                                       onStart  called when the line becomes audible (the subtitle goes up then)
//                                       onEnd    called once when it is over, with 'done' (spoken to the end),
//                                                'cut' (cut off, or dropped before its turn) or 'failed' (the
//                                                browser would not speak it: the caller should fall back to time)
//                                     Returns true when the line was accepted for speaking.
//   speaking: boolean                 a line is being spoken or waiting
//   stop()                            silence, and forget anything waiting
//   setMuted(bool)  setPaused(bool)  setVolume(0..1)
//   log: { role, gender, text }[]     the last 40 lines requested, spoken or not (tests read this)
//   describe() -> { role: voiceName } which installed voice each role would use (for the sandbox and debugging)
//   dispose()
//
// BEHAVIOUR
//   * One line is spoken at a time; up to four more wait their turn, in order (no line of the story is skipped
//     because the one before it ran long). The subtitles follow the VOICE, not a timer: UI.showSubtitle puts the
//     text up at onStart and takes it down at onEnd, so text and voice cannot drift apart.
//   * Text is made speakable first: 'C-47' is read as 'C 47', a leading '...' is dropped, quotation marks go.
//   * Every call is safe without a browser (Node, tests): say() then only records the request.
// =====================================================================================================

import { getProfile } from '../core/profile.js';

export const VOICE_ROLES = ['narrator', 'hero', 'lookout', 'steward', 'officer', 'bosun', 'crewman', 'passenger', 'voice'];

// How each role sounds. `prefer` lists fragments of voice names, best first; the first installed match wins.
// pitch / rate are for the plain voices every Windows browser has (David, Mark, George, Hazel, Susan, Zira): those
// are thin, so the leads are taken well down in pitch and a little down in pace, which is what makes them sound
// bolder and less like a machine reading out. `natural` is used instead when the browser offers one of the far
// better "Natural" voices (Microsoft Edge does): those already have body, and a heavy pitch shift only spoils them.
//   narrator   warm, low, unhurried: someone you can listen to for the whole story
//   hero:m     a deep, rough man's voice              hero:f     a bold, grown woman's voice - never a girl's
const CAST = {
  narrator: { gender: 'm', pitch: 0.9, rate: 0.86, natural: { pitch: 0.96, rate: 0.9 }, prefer: ['ryan', 'thomas', 'george', 'william', 'oliver', 'arthur', 'daniel', 'uk english male', 'david'] },
  'hero:m': { gender: 'm', pitch: 0.7, rate: 0.96, natural: { pitch: 0.84, rate: 0.98 }, prefer: ['christopher', 'davis', 'eric', 'guy', 'roger', 'steffan', 'andrew', 'brian', 'david', 'mark', 'alex'] },
  'hero:f': { gender: 'f', pitch: 0.8, rate: 0.95, natural: { pitch: 0.9, rate: 0.97 }, prefer: ['sonia', 'michelle', 'aria', 'emma', 'ava', 'libby', 'susan', 'hazel', 'jenny', 'samantha', 'uk english female', 'zira'] },
  lookout: { gender: 'm', pitch: 1.18, rate: 1.22, prefer: ['mark', 'eric', 'brian'] },
  steward: { gender: 'm', pitch: 0.68, rate: 0.94, prefer: ['george', 'thomas', 'david', 'daniel'] },
  officer: { gender: 'm', pitch: 0.9, rate: 1.1, prefer: ['ryan', 'william', 'mark', 'david'] },
  bosun: { gender: 'm', pitch: 0.58, rate: 1.12, prefer: ['mark', 'david'] },
  crewman: { gender: 'm', pitch: 0.96, rate: 1.12, prefer: ['eric', 'mark', 'david'] },
  passenger: { gender: 'f', pitch: 1.22, rate: 1.16, prefer: ['zira', 'hazel', 'aria', 'jenny'] },
  voice: { gender: 'm', pitch: 0.72, rate: 1.0, volume: 0.55, prefer: ['george', 'thomas', 'david', 'daniel'] },
};

// Speaker labels as they appear on subtitles -> role.
const LABELS = {
  narrator: 'narrator',
  lookout: 'lookout',
  pell: 'steward',
  'amos pell': 'steward',
  steward: 'steward',
  officer: 'officer',
  bosun: 'bosun',
  crewman: 'crewman',
  passenger: 'passenger',
  voice: 'voice',
};

// Voice names say nothing formal about the speaker's sex, so known names are sorted by hand. Whole words only:
// 'eric' must not match "American", nor 'ana' "Canada".
const FEMALE = new Set(['zira', 'hazel', 'susan', 'jenny', 'aria', 'sonia', 'libby', 'michelle', 'emma', 'ava', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'catherine', 'heera', 'linda', 'natasha', 'clara', 'molly', 'maisie', 'jane', 'sara', 'amy', 'joanna', 'kendra', 'kimberly', 'salli', 'ivy', 'nicole', 'olivia', 'emily', 'abbi', 'bella', 'hollie', 'elsie', 'neerja', 'swara', 'heather', 'allison', 'serena', 'martha', 'nora', 'zoe', 'kate', 'veena', 'luna', 'ana', 'eva', 'isla', 'mia', 'nancy', 'sally', 'lisa', 'ellen', 'anna', 'alice']); // prettier-ignore
const MALE = new Set(['david', 'mark', 'george', 'ryan', 'guy', 'christopher', 'eric', 'brian', 'andrew', 'thomas', 'daniel', 'alex', 'fred', 'james', 'ravi', 'richard', 'sean', 'william', 'liam', 'roger', 'steffan', 'davis', 'tony', 'jason', 'jacob', 'brandon', 'arthur', 'oliver', 'noah', 'ethan', 'alfie', 'elliot', 'duncan', 'connor', 'mitchell', 'prabhat', 'rishi', 'aaron', 'gordon', 'ralph', 'albert', 'bruce', 'junior', 'reed', 'rocko', 'eddy', 'grandpa', 'tom', 'john', 'paul', 'peter', 'henry', 'lee', 'neil', 'steve']); // prettier-ignore

const wordsOf = (name) => String(name || '').toLowerCase().split(/[^a-z]+/).filter(Boolean); // prettier-ignore

/** Does a voice name contain this fragment? A single word must match a whole word; a phrase may match anywhere. */
function nameHas(name, words, fragment) {
  return fragment.includes(' ') ? String(name).toLowerCase().includes(fragment) : words.includes(fragment);
}

/** 'f' | 'm' | null for an installed voice, from its name. */
export function voiceGender(name) {
  const words = wordsOf(name);
  if (words.includes('female')) return 'f';
  if (words.includes('male')) return 'm';
  for (const w of words) {
    if (FEMALE.has(w)) return 'f';
    if (MALE.has(w)) return 'm';
  }
  if (String(name || '').toLowerCase().includes('google us english')) return 'f'; // that voice carries no name
  return null;
}

/** Turn a subtitle into something a speech engine reads well. */
export function speakable(text) {
  return String(text ?? '')
    .replace(/[“”"]/g, '') // quotation marks
    .replace(/\b([A-Z])-(\d+)\b/g, '$1 $2') // C-47 -> C 47 (not "C minus 47")
    .replace(/^\s*(\.\.\.|…)\s*/, '') // a leading ellipsis is a pause already taken
    .replace(/\s*(\.\.\.|…)\s*/g, '... ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Which role speaks a line: an explicit role wins, then the speaker label, else narration / the hero. */
export function roleFor(role, speaker) {
  if (role && (VOICE_ROLES.includes(role) || role === 'hero')) return role;
  if (!speaker) return 'narrator';
  return LABELS[String(speaker).trim().toLowerCase()] || 'hero';
}

const synth = () => (typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** The "Natural" / "Neural" voices some browsers stream from a service: much closer to a person than the built-in ones. */
const isNatural = (name) => /natural|neural/i.test(String(name || ''));
const MAX_WAITING = 4; // lines that may wait behind the one being spoken
// Seconds after which a line counts as begun even if the browser has not said so. Windows' own voices report the
// start late or not at all, and the text must not wait for them: a quarter of a second is the engine's usual lag.
const START_GRACE = 0.28;

export class VoiceOver {
  constructor() {
    this.enabled = true;
    this.log = [];
    this._muted = false;
    this._paused = false;
    this._volume = 1;
    this._current = null; // the line being spoken: { utterance, watchdog, startdog, started, onStart, onEnd }
    this._queue = []; // lines waiting their turn, oldest first
    this._voices = null; // installed voices, English first; null = not read yet
    this._choice = new Map(); // cast key -> { voice, pitchFix }
    this._onVoices = () => {
      this._voices = null;
      this._choice.clear();
    };
    const s = synth();
    if (s && typeof s.addEventListener === 'function') s.addEventListener('voiceschanged', this._onVoices);
  }

  get available() {
    return !!synth() && typeof window.SpeechSynthesisUtterance === 'function';
  }

  /** A line is being spoken or is waiting its turn. */
  get speaking() {
    return !!this._current || this._queue.length > 0;
  }

  say(text, opts = {}) {
    const role = roleFor(opts.role, opts.speaker);
    const gender = role === 'hero' ? getProfile().gender : CAST[role]?.gender || 'm';
    const line = speakable(text);
    if (!line) return false;
    this.log.push({ role, gender, text: line });
    if (this.log.length > 40) this.log.shift();
    if (!this.enabled || this._muted || !this.available) return false;

    try {
      const key = role === 'hero' ? `hero:${gender}` : role;
      const cast = CAST[key] || CAST.narrator;
      const pick = this._pick(key, cast);
      const u = new window.SpeechSynthesisUtterance(line);
      let tune = cast;
      if (pick.voice) {
        u.voice = pick.voice;
        u.lang = pick.voice.lang;
        if (cast.natural && isNatural(pick.voice.name)) tune = cast.natural;
      } else {
        u.lang = 'en-GB';
      }
      u.pitch = clamp(tune.pitch * pick.pitchFix, 0.1, 2);
      u.rate = clamp(tune.rate, 0.5, 2);
      u.volume = clamp((cast.volume ?? 1) * this._volume, 0, 1);
      const entry = { utterance: u, watchdog: 0, startdog: 0, started: false, onStart: opts.onStart || null, onEnd: opts.onEnd || null };
      if (opts.urgent) {
        this._dropQueue();
        this._cancelCurrent();
      }
      if (this._current) {
        // lines wait their turn, in order; if the story has run far ahead of the voice the oldest one waiting goes
        if (this._queue.length >= MAX_WAITING) this._ended(this._queue.shift(), 'cut');
        this._queue.push(entry);
      } else {
        this._speak(entry);
      }
      return true;
    } catch {
      return false; // speech must never break the game
    }
  }

  stop() {
    this._dropQueue();
    this._cancelCurrent();
  }

  setMuted(muted) {
    this._muted = !!muted;
    if (this._muted) this.stop();
  }

  setPaused(paused) {
    paused = !!paused;
    if (paused === this._paused) return;
    this._paused = paused;
    const s = synth();
    if (!s) return;
    try {
      if (paused) s.pause();
      else s.resume();
    } catch {
      /* ignore */
    }
  }

  setVolume(v) {
    this._volume = clamp(Number(v) || 0, 0, 1);
  }

  describe() {
    const out = {};
    for (const key of Object.keys(CAST)) {
      const pick = this.available ? this._pick(key, CAST[key]) : { voice: null };
      out[key] = pick.voice ? pick.voice.name : null;
    }
    return out;
  }

  dispose() {
    this.stop();
    const s = synth();
    if (s && typeof s.removeEventListener === 'function') s.removeEventListener('voiceschanged', this._onVoices);
  }

  // ------------------------------------------------------------------------------------------- internals

  _speak(entry) {
    const s = synth();
    if (!s) {
      this._ended(entry, 'failed');
      return;
    }
    const u = entry.utterance;
    const started = () => {
      if (this._current === entry) this._started(entry);
    };
    const finish = (how) => {
      if (this._current !== entry) return;
      clearTimeout(entry.watchdog);
      clearTimeout(entry.startdog);
      this._current = null;
      if (how === 'done') this._started(entry); // a browser that reports the end but never the start
      this._ended(entry, how);
      const next = this._queue.shift();
      if (next) this._speak(next);
    };
    const done = () => finish('done');
    u.onstart = started;
    u.onend = done;
    // an error before a sound was made (speech blocked until the first key press, a missing voice): not spoken
    u.onerror = () => finish(entry.started ? 'done' : 'failed');
    this._current = entry;
    // Some browsers never report the start or the end of an utterance: the caller is still told it began (so
    // its subtitle appears), and one line can never block the next for ever.
    entry.startdog = setTimeout(started, START_GRACE * 1000);
    const seconds = (u.text.length * 0.11) / u.rate + 4;
    entry.watchdog = setTimeout(() => {
      if (this._current !== entry) return;
      try {
        s.cancel();
      } catch {
        /* ignore */
      }
      done();
    }, seconds * 1000);
    try {
      if (this._paused) s.resume(); // a paused engine would swallow the line
      s.speak(u);
      if (this._paused) s.pause();
    } catch {
      done();
    }
  }

  /** The line is audible now: tell whoever asked for it (once). */
  _started(entry) {
    if (entry.started) return;
    entry.started = true;
    clearTimeout(entry.startdog);
    try {
      entry.onStart?.();
    } catch {
      /* a listener must never break speech */
    }
  }

  /** The line is over. how: 'done' (spoken to the end), 'cut' (cut off, or dropped before its turn), 'failed'. */
  _ended(entry, how = 'cut') {
    const cb = entry.onEnd;
    entry.onEnd = null;
    try {
      cb?.(how);
    } catch {
      /* ignore */
    }
  }

  _dropQueue() {
    const waiting = this._queue.splice(0);
    for (const entry of waiting) this._ended(entry, 'cut');
  }

  _cancelCurrent() {
    const entry = this._current;
    this._current = null;
    if (entry) {
      clearTimeout(entry.watchdog);
      clearTimeout(entry.startdog);
      entry.utterance.onstart = entry.utterance.onend = entry.utterance.onerror = null;
      this._ended(entry, 'cut');
    }
    try {
      synth()?.cancel();
    } catch {
      /* ignore */
    }
  }

  /** Installed voices: English ones when there are any, otherwise all of them. */
  _list() {
    if (this._voices) return this._voices;
    let all = [];
    try {
      all = synth()?.getVoices() || [];
    } catch {
      all = [];
    }
    const english = all.filter((v) => /^en([-_]|$)/i.test(v.lang || ''));
    const list = english.length ? english : all;
    if (list.length) this._voices = list; // an empty list may only mean "not loaded yet": ask again next time
    return list;
  }

  /** The voice for a cast entry, and a pitch correction when no voice of the right sex is installed. */
  _pick(key, cast) {
    const cached = this._choice.get(key);
    if (cached) return cached;
    const voices = this._list();
    if (!voices.length) return { voice: null, pitchFix: 1 };

    const right = voices.filter((v) => voiceGender(v.name) === cast.gender);
    const unknown = voices.filter((v) => voiceGender(v.name) === null);
    let pool = right;
    let pitchFix = 1;
    if (!pool.length) {
      pool = unknown.length ? unknown : voices;
      // only the other sex is installed: move the pitch toward the one wanted
      if (!unknown.length) pitchFix = cast.gender === 'f' ? 1.5 : 0.62;
    }
    // Keep the narrator and the two heroes on different voices where the machine has enough of them.
    const taken = new Set();
    for (const [other, choice] of this._choice) {
      if (other !== key && (other === 'narrator' || other.startsWith('hero:')) && choice.voice) taken.add(choice.voice.name);
    }
    const free = pool.filter((v) => !taken.has(v.name));
    const from = free.length ? free : pool;

    const score = (v) => {
      const n = v.name.toLowerCase();
      const words = wordsOf(v.name);
      let s = 0;
      const i = cast.prefer ? cast.prefer.findIndex((p) => nameHas(v.name, words, p)) : -1;
      if (i >= 0) s += 100 - i * 5;
      if (n.includes('natural') || n.includes('neural')) s += 40; // the far better "online" voices
      if (/^en-gb/i.test(v.lang || '')) s += 8; // a British liner
      if (v.default) s += 1;
      return s;
    };
    let best = from[0];
    let bestScore = -1;
    for (const v of from) {
      const sc = score(v);
      if (sc > bestScore) {
        best = v;
        bestScore = sc;
      }
    }
    const choice = { voice: best, pitchFix };
    this._choice.set(key, choice);
    return choice;
  }
}
