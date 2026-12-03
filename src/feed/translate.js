/* Translate: the sheet that puts one post into another language, on this device. The two languages are chosen once
 * and saved with the other settings; the language packs are downloaded the first time and kept. Opened from the
 * Translate button under a post. */
import { makeTranslator } from '../reader/translate-engine.js';
import { translatePanel } from '../reader/translate-panel.js';
import { closeSheet, openSheet } from './sheets.js';
import { save, saved } from './storage.js';
import { el } from './view.js';

const translator = makeTranslator();

/** Opens the Translate sheet for a post. @param {import('./state.js').Post} p */
export function openTranslate(p) {
  // X marks the language on the post's text; the page's own language is only that of the site's buttons
  const marked = p.node && p.node.querySelector ? p.node.querySelector('[lang]') : null;
  const panel = translatePanel({
    el,
    text: p.text,
    pageLanguage: (marked && marked.getAttribute('lang')) || '',
    saved: saved.translate || null,
    onPair: (pair) => {
      saved.translate = pair;
      save();
    },
    translator,
  });
  openSheet('Translate this post', '', [{ id: 'tr-close', label: 'Back to the feed', run: closeSheet }], panel);
}
