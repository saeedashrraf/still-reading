/* Translate: while it is on, the sentence you are on is shown in another language, in its place in the post; Next
 * and Back move on as always, the sentence you leave goes back to the language it was written in and the one you
 * arrive at is translated. It all happens on this device. The Translate button under a post opens a sheet with the
 * two languages (saved with the other settings); the language packs are downloaded the first time and kept.
 * Holding a word shows what that one word means, with the same two languages, and can save it to the words to
 * learn, which are kept with the other settings and listed from the Translate sheet. */
import { makeTranslator } from '../reader/translate-engine.js';
import { routeFor } from '../reader/translate.js';
import { translatePanel } from '../reader/translate-panel.js';
import { holdWords, wordList } from '../reader/word-hold.js';
import { addWord, hasWord, removeWord } from '../reader/words.js';
import { closeSheet, openSheet } from './sheets.js';
import { feed } from './state.js';
import { save, saved } from './storage.js';
import { col, el, root } from './view.js';

const translator = makeTranslator();
// while translating: the packs in use, the language arrived at, and what has been translated so far, by its text
let now = null;
// the sentences shown translated at this moment (one, as a rule), each with the words it was written in
const written = new Map();

/** Whether sentences are being translated as the reader goes. @returns {boolean} */
export const translating = () => !!now;

function ask(text) {
  const mine = now;
  if (!text || mine.done.has(text) || mine.asked.has(text)) return;
  mine.asked.add(text);
  translator.translate(mine.route, [text]).then(
    ([answer]) => {
      if (now !== mine) return;
      mine.done.set(text, answer);
      paintTranslation();
    },
    () => {
      if (now === mine) stop(); // the engine gave up: back to the posts as they were written
    },
  );
}
/**
 * Shows the current sentence translated (once its translation is there) and every other sentence as written.
 * Called whenever the current sentence changes. Also gets the next sentence ready, so that Next does not wait.
 */
export function paintTranslation() {
  const post = feed.at ? feed.posts[feed.at.pi] : null;
  const current = post && post.steps.length ? post.steps[feed.at.si] : null;
  for (const [sentence, text] of written) {
    if (now && sentence === current) continue;
    sentence.textContent = text;
    sentence.removeAttribute('lang');
    written.delete(sentence);
  }
  if (!now || !current) return;
  const text = written.get(current) || current.textContent;
  const answer = now.done.get(text);
  if (!answer) ask(text);
  else if (!written.has(current)) {
    written.set(current, text);
    current.textContent = answer;
    current.lang = now.to;
  }
  const next = post.steps[feed.at.si + 1];
  if (next) ask(next.textContent);
}
function start(route, pair) {
  now = { route, from: pair.from, to: pair.to, done: new Map(), asked: new Set() };
  closeSheet();
  paintTranslation();
}
function stop() {
  now = null;
  paintTranslation();
}

// A word's entry for the list, with the two languages chosen under Translate.
const entryFor = (word, meaning) => {
  const pair = now ? { from: now.from, to: now.to } : saved.translate || {};
  return { word, meaning: meaning || '', from: pair.from, to: pair.to, at: Date.now() };
};
// What one word means, or null when no languages are chosen or their pack is not on this device yet.
async function meaningOf(word) {
  const pair = saved.translate;
  // while translating as you read, the same packs; otherwise the pair chosen last, if its pack is here
  const route = now ? now.route : pair ? routeFor(pair.from, pair.to) : null;
  if (!route || !route.length || !(await translator.isReady(route))) return null;
  return (await translator.translate(route, [word]))[0];
}
/** Starts watching the posts for held words. Called once, when the reader's page is made. */
export function watchWords() {
  holdWords({
    on: col,
    layer: root,
    el,
    // any sentence as it was written; one shown translated is already in the reader's own language
    textOf: (target) => {
      const sentence = target.closest ? target.closest('.s') : null;
      return sentence && !sentence.hasAttribute('lang') ? sentence : null;
    },
    translate: meaningOf,
    isSaved: (word) => hasWord(saved.words, entryFor(word)),
    onSave: (word, meaning) => {
      saved.words = addWord(saved.words, entryFor(word, meaning));
      save();
    },
  });
}
function openWords() {
  const list = wordList({
    el,
    words: saved.words || [],
    onRemove: (entry) => {
      saved.words = removeWord(saved.words, entry);
      save();
    },
  });
  const buttons = [{ id: 'tr-close', label: 'Back to the feed', run: closeSheet }];
  openSheet('Words to learn', 'Hold a word in a post to add it.', buttons, list);
}

/** Opens the Translate sheet from a post: the two languages, and Stop while translating is on.
 *  @param {import('./state.js').Post} p */
export function openTranslate(p) {
  // X marks the language on the post's text; the page's own language is only that of the site's buttons
  const marked = p.node && p.node.querySelector ? p.node.querySelector('[lang]') : null;
  const panel = translatePanel({
    el,
    text: '',
    pageLanguage: (marked && marked.getAttribute('lang')) || '',
    saved: saved.translate || null,
    onPair: (pair) => {
      saved.translate = pair;
      save();
    },
    translator,
    onReady: start,
    label: 'Translate as I read',
    wait: translating(),
  });
  const count = (saved.words || []).length;
  const buttons = [
    { id: 'tr-words', label: 'Words to learn (' + count + ')', run: openWords },
    { id: 'tr-close', label: 'Back to the feed', run: closeSheet },
  ];
  if (translating()) {
    buttons.unshift({
      id: 'tr-stop',
      label: 'Stop translating',
      run: () => {
        stop();
        closeSheet();
      },
    });
  }
  const sub =
    'The sentence you are on is shown in the other language. Next and Back move on as always. ' +
    'Hold any word to see what it means.';
  openSheet('Translate as you read', sub, buttons, panel);
}
