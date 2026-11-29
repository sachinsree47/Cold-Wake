// URL-parameter driven debug switches. Works in Node too (everything falls back to defaults).
//
//   ?start=title|cinematic|level1   boot straight into a state
//   ?t=12.5                         seek: cinematic time / sandbox fast-forward seconds
//   ?freeze=1                       sandbox: stop time after the fast-forward (deterministic screenshots)
//   ?speed=2                        global time scale
//   ?mute=1                         start muted
//   ?post=0                         disable post-processing (bloom)
//   ?shadows=0                      disable the real shadow maps (contact shadows under figures stay)
//   ?pr=1                           force renderer pixel ratio
//   ?hud=0                          hide the UI layer (clean screenshots)
//   ?nointro=1                      level 1: skip the wake-up cutscene, start with control
//   ?debug=1                        show the fps / state overlay
//   ?seed=1337                      seed for procedural variation
//   ?touch=1                        behave as a device with no mouse or trackpad (shows the keyboard-and-mouse notice)
//   ?gender=m|f  ?name=Ada          the player's character and first name for this run (core/profile.js); never saved
//   ?voice=1                        speak the narration and the dialogue aloud (audio/voice.js). OFF by default: the
//                                   owner decided on 18 Nov 2026 that the game has no voices, only subtitles

const search = typeof location !== 'undefined' && location.search ? location.search : '';
const q = new URLSearchParams(search);

const num = (key, fallback) => {
  if (!q.has(key)) return fallback;
  const v = parseFloat(q.get(key));
  return Number.isFinite(v) ? v : fallback;
};
const flag = (key, fallback = false) => {
  if (!q.has(key)) return fallback;
  const v = q.get(key);
  return v !== '0' && v !== 'false' && v !== 'off';
};
const str = (key, fallback = null) => (q.has(key) ? q.get(key) : fallback);
/** Parse "x,y,z" into [x, y, z] (numbers) or return fallback. */
const vec = (key, fallback = null) => {
  if (!q.has(key)) return fallback;
  const parts = q
    .get(key)
    .split(',')
    .map((s) => parseFloat(s));
  return parts.length >= 3 && parts.every((n) => Number.isFinite(n)) ? parts : fallback;
};

export const DEBUG = {
  params: q,
  start: str('start'),
  t: num('t', 0),
  freeze: flag('freeze'),
  speed: num('speed', 1),
  mute: flag('mute'),
  post: flag('post', true),
  shadows: flag('shadows', true),
  pr: num('pr', 0),
  hud: flag('hud', true),
  nointro: flag('nointro'),
  overlay: flag('debug'),
  seed: num('seed', 1337),
  touch: flag('touch'),
  gender: str('gender'),
  name: str('name'),
  voice: flag('voice', false),
  num,
  flag,
  str,
  vec,
};
