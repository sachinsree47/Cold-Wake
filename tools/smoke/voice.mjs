// Contract tests for audio/voice.js: who speaks a line, the hero's voice following the chosen character, the
// choice of installed voices, the one-speaking-one-waiting queue, mute / pause / stop. Speech synthesis is faked.

import { VoiceOver, VOICE_ROLES, voiceGender, speakable, roleFor } from '../../src/audio/voice.js';
import { setProfile, resetProfile } from '../../src/core/profile.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A stand-in for window.speechSynthesis that "speaks" each utterance for `ms` milliseconds. */
function fakeSynth(voiceNames, ms = 30) {
  const voices = voiceNames.map(([name, lang = 'en-US']) => ({ name, lang, default: false, localService: true }));
  const synth = {
    spoken: [],
    cancels: 0,
    paused: false,
    _timer: 0,
    _current: null,
    getVoices: () => voices,
    addEventListener() {},
    removeEventListener() {},
    speak(u) {
      synth.spoken.push(u);
      synth._current = u;
      synth._timer = setTimeout(() => {
        synth._current = null;
        u.onend?.({});
      }, ms);
    },
    cancel() {
      synth.cancels++;
      clearTimeout(synth._timer);
      synth._current = null;
    },
    pause() {
      synth.paused = true;
    },
    resume() {
      synth.paused = false;
    },
  };
  return synth;
}

function withBrowser(synth, fn) {
  globalThis.window = {
    speechSynthesis: synth,
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
        this.voice = null;
        this.pitch = 1;
        this.rate = 1;
        this.volume = 1;
        this.lang = '';
      }
    },
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      delete globalThis.window;
    });
}

export default async function (t) {
  // ---- pure helpers
  t.eq(voiceGender('Microsoft Zira Desktop - English (United States)'), 'f', 'Zira is a woman');
  t.eq(voiceGender('Microsoft David Desktop - English (United States)'), 'm', 'David is a man');
  t.eq(voiceGender('Google UK English Female'), 'f', '"Female" is not read as "male"');
  t.eq(voiceGender('Google UK English Male'), 'm', 'Male');
  t.eq(voiceGender('Microsoft Sonia Online (Natural) - English (United Kingdom)'), 'f', 'Sonia');
  t.eq(voiceGender('Microsoft Ryan Online (Natural) - English (United Kingdom)'), 'm', 'Ryan');
  t.eq(voiceGender('Some Unknown Voice'), null, 'an unknown name has no sex');
  t.eq(speakable('Below decks, in cabin C-47, Ada Ward was fast asleep.'), 'Below decks, in cabin C 47, Ada Ward was fast asleep.', 'C-47 is read as C 47');
  t.eq(speakable('...What?'), 'What?', 'a leading ellipsis is dropped');
  t.eq(speakable('"Clear"? I was in there.'), 'Clear? I was in there.', 'quotation marks go');
  t.eq(speakable('The boat deck... that way.'), 'The boat deck... that way.', 'an ellipsis inside a line is kept as a pause');
  t.eq(speakable(''), '', 'nothing to say');
  t.eq(speakable(null), '', 'null is nothing to say');
  t.eq(roleFor(undefined, null), 'narrator', 'no speaker = the narrator');
  t.eq(roleFor(undefined, 'Lookout'), 'lookout', 'a known label');
  t.eq(roleFor(undefined, 'Pell'), 'steward', 'Pell is the steward');
  t.eq(roleFor(undefined, 'Officer'), 'officer', 'Officer');
  t.eq(roleFor(undefined, 'Ada'), 'hero', 'any other name is the hero');
  t.eq(roleFor('hero', 'Officer'), 'hero', 'an explicit role wins over the label');
  t.eq(roleFor('nonsense', null), 'narrator', 'an unknown role is ignored');
  for (const r of ['narrator', 'hero', 'lookout', 'steward', 'officer', 'bosun', 'crewman', 'passenger', 'voice']) t.ok(VOICE_ROLES.includes(r), `VOICE_ROLES lists "${r}"`);

  // ---- without a browser: never throws, records the request, says it was not spoken
  resetProfile();
  let v = new VoiceOver();
  t.eq(v.available, false, 'not available under Node');
  t.eq(v.say('Hello there.'), false, 'say() reports that nothing was spoken');
  t.eq(v.log.length, 1, 'the request is still logged');
  t.eq(v.log[0].role, 'narrator', 'logged as narration');
  t.noThrow(() => {
    v.stop();
    v.setMuted(true);
    v.setPaused(true);
    v.setPaused(false);
    v.setVolume(0.5);
    v.describe();
    v.dispose();
  }, 'every call is safe without speech synthesis');

  // ---- the hero's voice follows the chosen character
  const WINDOWS = [['Microsoft David - English (United States)'], ['Microsoft Zira - English (United States)'], ['Microsoft Mark - English (United States)']];
  await withBrowser(fakeSynth(WINDOWS), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    t.eq(v.available, true, 'available with speech synthesis');
    setProfile({ gender: 'f', firstName: 'Ada' });
    t.eq(v.say("It's jammed.", { role: 'hero' }), true, 'the line is accepted');
    t.eq(v.log.at(-1).gender, 'f', 'the woman avatar is logged as a woman');
    t.eq(voiceGender(synth.spoken.at(-1).voice.name), 'f', `the woman avatar speaks with a woman's voice (${synth.spoken.at(-1).voice.name})`);
    await sleep(60);
    setProfile({ gender: 'm', firstName: 'Tom' });
    v.say("It's jammed.", { role: 'hero' });
    t.eq(v.log.at(-1).gender, 'm', 'the man avatar is logged as a man');
    t.eq(voiceGender(synth.spoken.at(-1).voice.name), 'm', `the man avatar speaks with a man's voice (${synth.spoken.at(-1).voice.name})`);
    await sleep(60);
    v.say('The S.S. Meridian.');
    const narrator = synth.spoken.at(-1);
    t.eq(voiceGender(narrator.voice.name), 'm', "the narrator has a man's voice");
    t.ok(narrator.pitch < 1 && narrator.rate < 0.95, 'the narrator speaks low and unhurried');
    const man = synth.spoken.find((u) => u.text === "It's jammed." && voiceGender(u.voice.name) === 'm');
    const woman = synth.spoken.find((u) => u.text === "It's jammed." && voiceGender(u.voice.name) === 'f');
    t.ok(man.pitch <= 0.75, `the man is deep and rough, not a neutral reading voice (pitch ${man.pitch})`);
    t.ok(woman.pitch <= 0.85 && woman.pitch > man.pitch, `the woman is a bold grown woman, not a girl (pitch ${woman.pitch})`);
    t.ok(man.rate < 1 && woman.rate < 1, 'neither hurries');
    await sleep(60);
    v.say('Iceberg! Dead ahead!', { speaker: 'Lookout' });
    t.ok(synth.spoken.at(-1).pitch > narrator.pitch && synth.spoken.at(-1).rate > narrator.rate, 'the lookout shouts: higher and faster');
    await sleep(60);
    const who = v.describe();
    t.ok(who['hero:m'] && who['hero:f'] && who.narrator, 'describe() names a voice for the narrator and both heroes');
    t.ok(who['hero:m'] !== who.narrator, `the man hero and the narrator do not share a voice when two men's voices exist (${who['hero:m']} / ${who.narrator})`);
    t.ok(synth.spoken.every((u) => u.text && u.voice && u.pitch > 0 && u.pitch <= 2 && u.rate >= 0.5 && u.rate <= 2), 'every utterance has text, a voice and sane pitch / rate');
    v.dispose();
  });

  // ---- only men's voices installed: the woman is still clearly higher; only women's: the man is lower
  await withBrowser(fakeSynth([['Microsoft David - English (United States)']]), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    setProfile({ gender: 'm', firstName: 'Tom' });
    v.say('One.', { role: 'hero' });
    const man = synth.spoken.at(-1).pitch;
    await sleep(60);
    setProfile({ gender: 'f', firstName: 'Ada' });
    v.say('Two.', { role: 'hero' });
    t.ok(synth.spoken.at(-1).pitch > man * 1.3, `with only a man's voice installed the woman is pitched up (${man} -> ${synth.spoken.at(-1).pitch})`);
    v.dispose();
  });
  await withBrowser(fakeSynth([['Microsoft Zira - English (United States)']]), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    setProfile({ gender: 'f', firstName: 'Ada' });
    v.say('One.', { role: 'hero' });
    const woman = synth.spoken.at(-1).pitch;
    await sleep(60);
    setProfile({ gender: 'm', firstName: 'Tom' });
    v.say('Two.', { role: 'hero' });
    t.ok(synth.spoken.at(-1).pitch < woman * 0.75, `with only a woman's voice installed the man is pitched down (${woman} -> ${synth.spoken.at(-1).pitch})`);
    v.dispose();
  });
  // English voices are preferred over others; no voices at all still speaks with the default
  await withBrowser(fakeSynth([['Microsoft Hedda - German (Germany)', 'de-DE'], ['Microsoft Hazel - English (United Kingdom)', 'en-GB']]), async () => {
    v = new VoiceOver();
    setProfile({ gender: 'f', firstName: 'Ada' });
    v.say('One.', { role: 'hero' });
    t.eq(globalThis.window.speechSynthesis.spoken.at(-1).voice.lang, 'en-GB', 'an English voice is preferred');
    v.dispose();
  });
  await withBrowser(fakeSynth([]), async () => {
    v = new VoiceOver();
    t.eq(v.say('One.'), true, 'with no voice list the line is still handed to the browser');
    t.eq(globalThis.window.speechSynthesis.spoken.at(-1).voice, null, 'using the browser default voice');
    v.dispose();
  });

  // ---- the natural voices, where a browser has them, are chosen first and are not pitched as hard
  const EDGE = [
    ['Microsoft David - English (United States)'],
    ['Microsoft Zira - English (United States)'],
    ['Microsoft Christopher Online (Natural) - English (United States)'],
    ['Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB'],
    ['Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB'],
    ['Microsoft Jenny Online (Natural) - English (United States)'],
  ];
  await withBrowser(fakeSynth(EDGE), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    const who = v.describe();
    t.ok(/Ryan/.test(who.narrator), `the narrator takes a natural voice when there is one (${who.narrator})`);
    t.ok(/Christopher/.test(who['hero:m']), `so does the man (${who['hero:m']})`);
    t.ok(/Sonia/.test(who['hero:f']), `and the woman gets the grown woman's voice, not the lightest one (${who['hero:f']})`);
    setProfile({ gender: 'm', firstName: 'Tom' });
    v.say('One.', { role: 'hero' });
    t.ok(synth.spoken.at(-1).pitch > 0.75 && synth.spoken.at(-1).pitch < 1, `a natural voice is lowered only a little (pitch ${synth.spoken.at(-1).pitch})`);
    v.dispose();
  });

  // ---- the queue: lines are spoken one at a time, in order; start and end are reported; urgent cuts in
  await withBrowser(fakeSynth(WINDOWS, 60), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    const events = [];
    const line = (text, extra = {}) => v.say(text, { ...extra, onStart: () => events.push(`start ${text}`), onEnd: (how) => events.push(`${how} ${text}`) });
    t.eq(v.speaking, false, 'nothing is being said at first');
    line('First.');
    line('Second.');
    line('Third.');
    t.eq(v.speaking, true, 'speaking while lines are spoken or waiting');
    t.eq(synth.spoken.length, 1, 'only one line is handed to the browser at a time');
    await sleep(260);
    t.eq(synth.spoken.map((u) => u.text).join('|'), 'First.|Second.|Third.', 'waiting lines are spoken in order: none is skipped');
    t.eq(events.join('|'), 'start First.|done First.|start Second.|done Second.|start Third.|done Third.', 'each line reports its start and its end, in order');
    t.eq(v.speaking, false, 'and not speaking once they are over');
    events.length = 0;
    line('Long.');
    line('Waiting.');
    line('Now!', { urgent: true });
    t.eq(synth.spoken.at(-1).text, 'Now!', 'an urgent line is spoken at once');
    t.ok(synth.cancels >= 1, 'cutting the line off cancels the browser speech');
    t.ok(events.includes('cut Long.') && events.includes('cut Waiting.'), 'the line cut off and the one waiting are both reported as cut');
    await sleep(100);
    const count = synth.spoken.length;
    await sleep(80);
    t.eq(synth.spoken.length, count, 'the cut-off lines are not spoken later');
    t.eq(events.at(-1), 'done Now!', 'the urgent line runs to its end');
    // no more than four may wait: the oldest waiting line gives way
    events.length = 0;
    for (const n of ['a', 'b', 'c', 'd', 'e', 'f']) line(n);
    t.ok(events.includes('cut b'), 'with more than four waiting the oldest one waiting is dropped (and says so)');
    v.stop();
    t.eq(v.speaking, false, 'stop() silences everything');
    t.ok(['a', 'c', 'd', 'e', 'f'].every((n) => events.includes(`cut ${n}`)), 'and every line still pending is reported as cut');
    await sleep(80);

    // mute, stop, pause
    v.setMuted(true);
    t.eq(v.say('Muted.'), false, 'nothing is spoken while muted');
    t.eq(v.log.at(-1).text, 'Muted.', 'but the request is logged');
    v.setMuted(false);
    v.say('A.');
    v.say('B.');
    v.stop();
    await sleep(120);
    t.ok(!synth.spoken.some((u) => u.text === 'B.'), 'stop() forgets the waiting line');
    v.setPaused(true);
    t.eq(synth.paused, true, 'pausing the game pauses speech');
    v.setPaused(false);
    t.eq(synth.paused, false, 'and resuming resumes it');
    v.enabled = false;
    t.eq(v.say('Disabled.'), false, 'nothing is spoken while disabled (?voice=0)');
    v.dispose();
  });

  // ---- a browser that never reports the end of an utterance cannot block the next line for ever
  await withBrowser(fakeSynth(WINDOWS, 1e9), async () => {
    const synth = globalThis.window.speechSynthesis;
    v = new VoiceOver();
    v.say('Hi.');
    t.ok(v._current && typeof v._current.watchdog === 'object', 'a watchdog guards every utterance');
    v.dispose();
    t.ok(synth.cancels >= 1, 'dispose cancels the browser speech');
  });

  // ---- a browser that refuses to speak (blocked until the first key press) reports 'failed', so the text can fall back
  await withBrowser(
    {
      getVoices: () => [],
      addEventListener() {},
      removeEventListener() {},
      speak(u) {
        setTimeout(() => u.onerror?.({ error: 'not-allowed' }), 5);
      },
      cancel() {},
      pause() {},
      resume() {},
    },
    async () => {
      v = new VoiceOver();
      const events = [];
      v.say('Blocked.', { onStart: () => events.push('start'), onEnd: (how) => events.push(how) });
      await sleep(40);
      t.eq(events.join(), 'failed', 'a line the browser refuses is reported as failed, never as started');
      v.dispose();
    },
  );

  // a speech engine that throws must never break the game
  await withBrowser(
    {
      getVoices() {
        throw new Error('no voices');
      },
      speak() {
        throw new Error('blocked');
      },
      cancel() {
        throw new Error('blocked');
      },
      pause() {
        throw new Error('blocked');
      },
      resume() {
        throw new Error('blocked');
      },
    },
    async () => {
      v = new VoiceOver();
      t.noThrow(() => {
        v.say('One.');
        v.say('Two.', { urgent: true });
        v.setPaused(true);
        v.setPaused(false);
        v.stop();
        v.dispose();
      }, 'a speech engine that throws is survived');
    },
  );
  resetProfile();
}
