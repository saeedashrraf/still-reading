/* Translate: while it is on, the chunk you are on is shown in another language, in its place in the text; Next and
 * Back move on as always, the chunk you leave goes back to the language it was written in and the one you arrive at
 * is translated. It all happens on this device. The Translate tab opens a sheet with the two languages (saved with
 * the other settings); the language packs are downloaded the first time and kept. */
import { makeTranslator } from '../reader/translate-engine.js';
import { translatePanel } from '../reader/translate-panel.js';
import { saveVoice, voice } from './settings.js';
import { acts, closeSheet, openSheet } from './sheets.js';
import { state } from './state.js';
import { btn, el, paint } from './view.js';

const translator = makeTranslator();
// while translating: the packs in use, the language arrived at, and what has been translated so far, by its text
// (not by its place: choosing another step size cuts the text into other chunks)
let now = null;

/** Whether chunks are being translated as the reader goes. @returns {boolean} */
export const translating = () => !!now;
/** The language the current chunk is shown in while translating, or ''. @returns {string} */
export const translatedTo = () => (now ? now.to : '');

function ask(text) {
  const mine = now;
  if (mine.done.has(text) || mine.asked.has(text)) return;
  mine.asked.add(text);
  translator.translate(mine.route, [text]).then(
    ([answer]) => {
      if (now !== mine) return;
      mine.done.set(text, answer);
      const session = state.session;
      if (session && session.cur >= 0 && session.chunks[session.cur].text === text) paint();
    },
    () => {
      if (now === mine) stop(); // the engine gave up: back to the text as it was written
    },
  );
}
/**
 * What to show for a chunk of text while translating: its translation once there is one, else null (the text as
 * written, for now; the reader is painted again when the translation arrives). Also gets the chunks on either side
 * ready, so that Next and Back do not wait.
 * @param {import('./state.js').Chunk} chunk @returns {string | null}
 */
export function translationOf(chunk) {
  if (!now || !chunk || chunk.kind !== 'text') return null;
  ask(chunk.text);
  for (const beside of [state.session.chunks[chunk.i + 1], state.session.chunks[chunk.i - 1]]) {
    if (beside && beside.kind === 'text') ask(beside.text);
  }
  return now.done.get(chunk.text) || null;
}
function start(route, pair) {
  now = { route, to: pair.to, done: new Map(), asked: new Set() };
  closeSheet();
  paint();
}
function stop() {
  now = null;
  if (state.session) paint();
}

/** Opens the Translate sheet: the two languages, and Stop while translating is on. */
export function openTranslate() {
  if (!state.session) return;
  const panel = translatePanel({
    el,
    text: '',
    pageLanguage: document.documentElement.lang || '',
    saved: voice.translate || null,
    onPair: (pair) => {
      voice.translate = pair;
      saveVoice();
    },
    translator,
    onReady: start,
    label: 'Translate as I read',
    wait: translating(),
  });
  const back = btn('btn', 'Back to the text', () => closeSheet());
  back.id = 'tr-close';
  const buttons = [back];
  if (translating()) {
    const off = btn('btn', 'Stop translating', () => {
      stop();
      closeSheet();
    });
    off.id = 'tr-stop';
    buttons.unshift(off);
  }
  const sub = 'The part you are on is shown in the other language. Next and Back move on as always.';
  openSheet('Translate as you read', sub, [panel, acts(...buttons)]);
}
