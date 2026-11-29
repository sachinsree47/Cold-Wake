// Contract tests for core/profile.js: the name rules, the tokens for both characters, saving and the defaults.

import { getProfile, setProfile, sanitizeName, fill, loadProfile, saveProfile, resetProfile, NAME_MAX } from '../../src/core/profile.js';
import { STORY } from '../../src/config.js';

export default async function (t) {
  // ---- sanitizeName
  t.eq(sanitizeName(''), '', 'empty input gives no name');
  t.eq(sanitizeName('     '), '', 'spaces only give no name');
  t.eq(sanitizeName(null), '', 'null gives no name');
  t.eq(sanitizeName(undefined), '', 'undefined gives no name');
  t.eq(sanitizeName('  Mary   Ann  '), 'Mary Ann', 'trims and collapses runs of spaces');
  t.eq(sanitizeName('<b>x</b>'), 'bxb', 'markup is reduced to its letters');
  t.eq(sanitizeName('<script>alert(1)</script>'), 'scriptalertscr', 'a script tag is reduced to letters and cut to length');
  t.ok(!/[<>&"\d]/.test(sanitizeName('A<1>&"b2')), 'no angle brackets, ampersands, quotes or digits survive');
  const long = sanitizeName('Abcdefghijklmnopqrstuvwxyzabcdefghijklmn');
  t.eq(Array.from(long).length, NAME_MAX, `a 40-character name is cut to ${NAME_MAX}`);
  t.eq(sanitizeName('Zoë'), 'Zoë', 'accented letters are kept');
  t.eq(sanitizeName('José María'), 'José María', 'accents and a space are kept');
  t.eq(sanitizeName('Олена'), 'Олена', 'Cyrillic letters are kept');
  t.eq(sanitizeName('சச்சின்'), 'சச்சின்', 'letters with combining marks are kept (Tamil)');
  t.eq(sanitizeName('愛子'), '愛子', 'CJK letters are kept');
  t.eq(sanitizeName("Mary-Jo O'Neil"), "Mary-Jo O'Neil", 'hyphens and apostrophes are kept');
  t.eq(sanitizeName('D’Arcy'), "D'Arcy", 'a typographic apostrophe becomes a plain one');
  t.eq(sanitizeName('---'), '', 'punctuation alone is not a name');
  t.eq(sanitizeName("'-Ann-'"), 'Ann', 'leading and trailing punctuation is dropped');
  t.eq(sanitizeName('Anne-Marie-Jo Smith'), 'Anne-Marie-Jo', 'the cut never leaves a trailing space');
  t.eq(sanitizeName('Anne-Marie-Jo-Smith'), 'Anne-Marie-Jo', 'the cut never leaves a trailing hyphen');
  t.eq(sanitizeName(42), '', 'a number is not a name');

  // ---- defaults
  resetProfile();
  let p = getProfile();
  t.eq(p.gender, 'm', 'the default character is the man');
  t.eq(p.firstName, STORY.heroDefaultNames.m, 'default first name for the man');
  t.eq(p.surname, STORY.heroSurname, 'the surname is fixed');
  t.eq(p.fullName, `${STORY.heroDefaultNames.m} ${STORY.heroSurname}`, 'default full name');
  t.eq(STORY.heroName, `${STORY.heroDefaultNames.m} ${STORY.heroSurname}`, 'STORY.heroName stays the default full name');
  t.ok(Object.isFrozen(p), 'the profile object is frozen');

  p = setProfile({ gender: 'f', firstName: '' });
  t.eq(p.firstName, STORY.heroDefaultNames.f, 'an empty name falls back to the default for the woman');
  p = setProfile({ gender: 'f', firstName: '<<<>>>' });
  t.eq(p.firstName, STORY.heroDefaultNames.f, 'a name with nothing usable falls back to the default');
  p = setProfile({ gender: 'x', firstName: 'Sam' });
  t.eq(p.gender, 'm', 'an unknown character falls back to the man');

  // ---- tokens, man
  setProfile({ gender: 'm', firstName: 'Tom' });
  t.eq(fill('{first}|{full}|{surname}'), 'Tom|Tom Ward|Ward', 'name tokens (man)');
  t.eq(fill('{he} {He} {him} {his} {His} {title}'), 'he He him his His Mr', 'pronoun tokens (man)');
  t.eq(fill('Over {his} head'), 'Over his head', 'a sentence with a token (man)');
  // ---- tokens, woman
  setProfile({ gender: 'f', firstName: 'Ada' });
  t.eq(fill('{first}|{full}|{surname}'), 'Ada|Ada Ward|Ward', 'name tokens (woman)');
  t.eq(fill('{he} {He} {him} {his} {His} {title}'), 'she She her her Her Miss', 'pronoun tokens (woman)');
  t.eq(fill('Below decks, in cabin C-47, {full} was fast asleep.'), 'Below decks, in cabin C-47, Ada Ward was fast asleep.', 'the film line');
  t.eq(fill('The corridor filled before {he} reached the stairs.'), 'The corridor filled before she reached the stairs.', 'a game-over line');
  t.eq(fill('{unknown} stays'), '{unknown} stays', 'unknown tokens are left alone');
  t.eq(fill(null), '', 'fill(null) is an empty string');
  t.eq(fill('no tokens'), 'no tokens', 'text without tokens is unchanged');
  t.eq(fill('{first} {first}'), 'Ada Ada', 'a token can appear twice');

  // ---- the photograph is never of the hero
  t.eq(fill('{photo}.'), 'Clara.', 'the photograph is of Clara');
  setProfile({ gender: 'f', firstName: 'cLaRa' });
  t.eq(getProfile().photoName, 'Anna', 'a hero called Clara (any case) has a photograph of Anna');
  t.eq(fill('{photo}.'), 'Anna.', 'the {photo} token follows');

  // ---- a changed profile is used at once (tokens are resolved when a line is shown)
  const line = '{full} woke.';
  setProfile({ gender: 'm', firstName: 'Ben' });
  const a = fill(line);
  setProfile({ gender: 'f', firstName: 'Eve' });
  t.ok(a === 'Ben Ward woke.' && fill(line) === 'Eve Ward woke.', 'the same template follows a profile change');

  // ---- saving: no storage under Node, and nothing throws
  t.noThrow(() => saveProfile(), 'saveProfile without localStorage does not throw');
  t.noThrow(() => loadProfile(), 'loadProfile without localStorage does not throw');
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) } };
  try {
    setProfile({ gender: 'f', firstName: 'Iris' });
    t.ok(saveProfile(), 'saveProfile reports success with storage');
    t.ok(store.has('coldwake.profile.v1'), "it is stored under 'coldwake.profile.v1'");
    resetProfile();
    t.ok(loadProfile(), 'loadProfile finds the saved choice');
    t.ok(getProfile().gender === 'f' && getProfile().firstName === 'Iris', 'the saved character and name come back');
    store.set('coldwake.profile.v1', '{"gender":"f","firstName":"<i>Bad</i>99"}');
    resetProfile();
    t.eq(getProfile().firstName, 'iBadi', 'a stored name is cleaned again when it is read');
    store.set('coldwake.profile.v1', 'not json');
    resetProfile();
    t.eq(getProfile().firstName, STORY.heroDefaultNames.m, 'unreadable storage falls back to the defaults');
    globalThis.window.localStorage = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    resetProfile();
    t.noThrow(() => getProfile(), 'storage that throws is survived on read');
    t.eq(saveProfile(), false, 'storage that throws is survived on write');
  } finally {
    delete globalThis.window;
    resetProfile();
  }
}
