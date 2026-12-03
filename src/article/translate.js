/* Translate: the sheet that puts the paragraph you are on (or the title) into another language, on this device.
 * The two languages are chosen once and saved with the other settings; the language packs are downloaded the first
 * time and kept. Opened from the Translate tab. */
import { makeTranslator } from '../reader/translate-engine.js';
import { translatePanel } from '../reader/translate-panel.js';
import { saveVoice, voice } from './settings.js';
import { acts, closeSheet, openSheet } from './sheets.js';
import { state } from './state.js';
import { btn, el } from './view.js';

const translator = makeTranslator();

/** Opens the Translate sheet for the current paragraph, or for the title before the first chunk. */
export function openTranslate() {
  const session = state.session;
  if (!session) return;
  const atTitle = session.cur < 0;
  const text = atTitle ? session.h1.textContent.trim() : session.paras[session.chunks[session.cur].para].text;
  const panel = translatePanel({
    el,
    text,
    pageLanguage: document.documentElement.lang || '',
    saved: voice.translate || null,
    onPair: (pair) => {
      voice.translate = pair;
      saveVoice();
    },
    translator,
  });
  const back = btn('btn', 'Back to the text', () => closeSheet());
  back.id = 'tr-close';
  openSheet(atTitle ? 'Translate the title' : 'Translate this paragraph', '', [panel, acts(back)]);
}
