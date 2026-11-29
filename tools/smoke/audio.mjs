// Contract tests for audio/AudioEngine.js. Under Node there is no Web Audio, so this checks that the whole API
// is present and never throws when audio is unavailable (the same path a browser takes when audio is blocked).

import { AudioEngine, SFX, LOOPS, MUSIC, AMBIENCES } from '../../src/audio/AudioEngine.js';

const REQUIRED_SFX = [
  'uiMove', 'uiConfirm', 'uiBack', 'objective', 'prompt',
  'bell', 'horn', 'sting', 'impact', 'scrape', 'iceCrack', 'iceChunk', 'rumble', 'steam', 'rocket', 'rocketBurst',
  'creak', 'groan', 'lightFlicker', 'drip', 'splash', 'stepDry', 'stepWet', 'stepWade',
  'doorRattle', 'doorThump', 'woodCrack', 'doorBurst', 'waterSurge', 'gasp', 'heartbeat', 'bubbles',
  'doorKnock', 'hammer', 'chalk', 'glassCrack', 'glassBurst', 'wardrobePull', 'wardrobeOpen',
  'levelComplete', 'gameOver',
];
const REQUIRED_LOOPS = ['ocean', 'wind', 'engine', 'crowd', 'panic', 'alarm', 'waterRush', 'drips'];
const REQUIRED_MUSIC = ['title', 'waltz', 'tension', 'flood', 'triumph'];
const REQUIRED_AMBIENCES = ['silence', 'title', 'sea', 'deck', 'seaAfter', 'cabinCalm', 'cabinFlood'];

export default async function (t) {
  for (const n of REQUIRED_SFX) t.ok(SFX.includes(n), `SFX lists "${n}"`);
  for (const n of REQUIRED_LOOPS) t.ok(LOOPS.includes(n), `LOOPS lists "${n}"`);
  for (const n of REQUIRED_MUSIC) t.ok(MUSIC.includes(n), `MUSIC lists "${n}"`);
  for (const n of REQUIRED_AMBIENCES) t.ok(AMBIENCES.includes(n), `AMBIENCES lists "${n}"`);

  const audio = t.noThrow(() => new AudioEngine(t.game()), 'construct AudioEngine without Web Audio');
  if (!audio) return;
  for (const m of [
    'unlock', 'setMuted', 'setMasterVolume', 'setPaused', 'play', 'startLoop', 'stopLoop', 'setLoopVolume', 'playMusic',
    'stopMusic', 'setMusicIntensity', 'setAmbience', 'setUnderwater', 'setFlood', 'stopAll', 'update', 'say', 'stopSpeech',
  ]) {
    t.ok(typeof audio[m] === 'function', `${m}() exists`);
  }
  const unlocked = audio.unlock();
  t.ok(unlocked && typeof unlocked.then === 'function', 'unlock() returns a promise');
  await Promise.race([unlocked, new Promise((resolve) => setTimeout(resolve, 300))]);
  t.ok(typeof audio.muted === 'boolean' && typeof audio.unlocked === 'boolean', 'muted / unlocked are booleans');

  t.noThrow(() => {
    audio.setMuted(true);
    audio.setMuted(false);
    audio.setMasterVolume(0.5);
    for (const n of SFX) audio.play(n, { volume: 0.7, pitch: 1.1, pan: -0.3, intensity: 0.8, delay: 0.05 });
    audio.play('definitely-not-a-sound');
    for (const n of LOOPS) audio.startLoop(n, { volume: 0.5, fade: 0.2 });
    for (const n of LOOPS) audio.setLoopVolume(n, 0.2, 0.1);
    for (const n of AMBIENCES) audio.setAmbience(n, { fade: 0.1 });
    for (const n of MUSIC) audio.playMusic(n, { fade: 0.1 });
    audio.setMusicIntensity(0.7);
    audio.setUnderwater(true);
    audio.setUnderwater(false);
    audio.setFlood(0.6);
    audio.setPaused(true);
    audio.setPaused(false);
    for (let i = 0; i < 240; i++) audio.update(1 / 60);
    for (const n of LOOPS) audio.stopLoop(n, { fade: 0.1 });
    audio.stopMusic({ fade: 0.1 });
    audio.stopAll({ fade: 0.1 });
    for (let i = 0; i < 60; i++) audio.update(1 / 60);
    audio.say('Iceberg! Dead ahead!', { speaker: 'Lookout' });
    audio.say('Below decks, in cabin C-47, Elias Ward was fast asleep.');
    audio.say("It's jammed.", { role: 'hero', urgent: true });
    audio.stopSpeech();
  }, 'every API call is safe without Web Audio');
  t.ok(audio.voice && Array.isArray(audio.voice.log), 'audio.voice exposes the log of spoken lines');
  t.eq(audio.voice.log.map((l) => l.role).join(), 'lookout,narrator,hero', 'say() works out who speaks: a labelled speaker, the narrator, the hero');
  t.ok(audio.history.includes('voice:narrator') && audio.history.includes('voice:hero'), 'spoken lines are noted in audio.history');
  audio.setMuted(true);
  t.eq(audio.muted, true, 'muted reflects setMuted');
}
