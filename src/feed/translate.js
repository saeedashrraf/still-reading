/* Translate: while it is on, the sentence you are on is shown in another language, in its place in the post; Next
 * and Back move on as always, the sentence you leave goes back to the language it was written in and the one you
 * arrive at is translated. It all happens on this device. The Translate button under a post opens a sheet with the
 * two languages (saved with the other settings); the language packs are downloaded the first time and kept. */
import { makeTranslator } from '../reader/translate-engine.js';
import { translatePanel } from '../reader/translate-panel.js';
import { closeSheet, openSheet } from './sheets.js';
import { feed } from './state.js';
import { save, saved } from './storage.js';
import { el } from './view.js';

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
  now = { route, to: pair.to, done: new Map(), asked: new Set() };
  closeSheet();
  paintTranslation();
}
function stop() {
  now = null;
  paintTranslation();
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
  const buttons = [{ id: 'tr-close', label: 'Back to the feed', run: closeSheet }];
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
  const sub = 'The sentence you are on is shown in the other language. Next and Back move on as always.';
  openSheet('Translate as you read', sub, buttons, panel);
}
