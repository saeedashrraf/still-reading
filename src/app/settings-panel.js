/* The Aa panel: its clicks (theme, sound, highlight, aids, chunk size, voice speed, text size, layout), the
 * state of its buttons, and opening or closing it and the Contents panel. Every click saves the setting and
 * applies it at once, to the chunk being read.
 * initSettingsPanel is called by main.js; closePanels and togglePanel are used by the reader view and voice. */
import { app } from './state.js';
import { $, clamp } from './util.js';
import { loadStore, saveStore } from './store.js';
import { SOUND, soundOn } from './sound.js';
import { recutIfNeeded } from './session.js';
import { repaintHere, scrollToCurrent } from './reader-view.js';
import { SIZES, aidOn, applyAids, applyLayout, applySize, fewWords } from './settings.js';
import { FEW_WORDS } from '../reader/settings.js';
import { applyTheme } from './themes.js';
import { hlSpeed, paintSweep } from './highlight.js';
import { isThread, placeDot } from './thread.js';
import { RATE_MAX, RATE_MIN, VOICE, paintListen, rateNow, speakFrom } from './voice.js';

// the highlight speed's range (the same as reader/highlight.js accepts), and the step one tap changes the
// highlight speed or the voice speed by
const HL_SPEED_MIN = 0.3;
const HL_SPEED_MAX = 1.5;
const SPEED_STEP = 0.1;

/** Close the Aa and Contents panels. */
export function closePanels() {
  for (const [btn, id] of [
    ['aa', 'settings'],
    ['toc-btn', 'toc'],
  ]) {
    $(id).hidden = true;
    $(btn).setAttribute('aria-expanded', 'false');
  }
}
/**
 * Open a panel, closing the other, or close it if it is open.
 * @param {string} btn the id of the button that opens it
 * @param {string} id the panel's id
 */
export function togglePanel(btn, id) {
  const open = $(id).hidden;
  closePanels();
  if (open) {
    $(id).hidden = false;
    $(btn).setAttribute('aria-expanded', 'true');
  }
}

/** Make the Aa button and every choice in its panel work. */
export function initSettingsPanel() {
  $('settings').addEventListener('click', (e) => {
    const swatch = e.target.closest('.swt');
    if (swatch) {
      const store = loadStore();
      if (swatch.dataset.th) store.theme = swatch.dataset.th;
      else store.accent = swatch.dataset.acc;
      saveStore(store);
      applyTheme();
      return;
    }
    const button = e.target.closest('.seg');
    if (!button || !app.session) return;
    if (button.id === 'sound-toggle') {
      loadStore().sound = !soundOn();
      saveStore();
      paintSound();
      SOUND.next();
      return;
    }
    const store = loadStore();
    if (button.id === 'hl-slower' || button.id === 'hl-faster') {
      const step = button.id === 'hl-faster' ? SPEED_STEP : -SPEED_STEP;
      store.hlSpeed = Math.round(clamp(hlSpeed() + step, HL_SPEED_MIN, HL_SPEED_MAX) * 10) / 10;
      saveStore(store);
      paintHl();
      paintSweep(app.session.cur, !!app.session.onTitle && app.session.cur === 0);
      return;
    }
    if (button.id === 'aid-focus' || button.id === 'aid-short' || button.id === 'aid-wide') {
      const k = button.id.slice(4);
      store[k] = !aidOn(k);
      saveStore(store);
      applyAids();
      paintHl();
      placeDot();
      scrollToCurrent(); // focus enlarges the card a little
      return;
    }
    if (button.id === 'words-down' || button.id === 'words-up') {
      store.fewWords = clamp(fewWords() + (button.id === 'words-up' ? 1 : -1), FEW_WORDS.min, FEW_WORDS.max);
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (button.id === 'parts-split' || button.id === 'parts-whole' || button.id === 'parts-fine') {
      store.parts = button.id === 'parts-fine' ? 'fine' : button.id === 'parts-split';
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (button.id === 'hl-sweep' || button.id === 'hl-colours' || button.id === 'hl-voice') {
      const k = button.id === 'hl-sweep' ? 'sweep2' : button.id === 'hl-voice' ? 'follow' : 'colours';
      store[k] = k === 'sweep2' ? store[k] !== true : store[k] === false;
      saveStore(store);
      paintHl();
      paintSweep(app.session.cur, !!app.session.onTitle && app.session.cur === 0);
      return;
    }
    if (button.id === 'rate-down' || button.id === 'rate-up') {
      const step = button.id === 'rate-up' ? SPEED_STEP : -SPEED_STEP;
      store.rate = Math.round(clamp(rateNow() + step, RATE_MIN, RATE_MAX) * 10) / 10;
      saveStore(store);
      paintListen();
      if (VOICE.on) speakFrom(app.session.cur); // say the sentence again at the new speed
      return;
    }
    if (button.id === 'size-down' || button.id === 'size-up') {
      store.size2 = clamp(applySize() + (button.id === 'size-up' ? 1 : -1), 0, SIZES.length - 1);
      saveStore(store);
      applySize();
      placeDot();
      scrollToCurrent();
      return;
    }
    store.layout = button.dataset.layout;
    saveStore(store);
    applyLayout(button.dataset.layout);
    if (!recutIfNeeded()) repaintHere();
  });
  $('aa').addEventListener('click', () => {
    paintSound();
    paintHl();
    paintListen();
    togglePanel('aa', 'settings');
  });
}
const paintSound = () => {
  $('sound-toggle').setAttribute('aria-pressed', String(soundOn()));
  $('sound-toggle').textContent = soundOn() ? 'Sound on' : 'Sound off';
};
/** Show the state of the chunk size, highlight and aid buttons, and which of them apply to the layout showing. */
export const paintHl = () => {
  const store = loadStore();
  $('parts-set').hidden = !isThread();
  $('parts-split').setAttribute('aria-pressed', String(store.parts !== false && store.parts !== 'fine'));
  $('parts-whole').setAttribute('aria-pressed', String(store.parts === false));
  $('parts-fine').setAttribute('aria-pressed', String(store.parts === 'fine'));
  $('words-set').hidden = !isThread() || store.parts !== 'fine';
  $('words-now').textContent = String(fewWords());
  $('words-down').disabled = fewWords() <= FEW_WORDS.min;
  $('words-up').disabled = fewWords() >= FEW_WORDS.max;
  $('hl-colours').hidden = isThread(); // in the thread the accent marks your place

  $('hl-sweep').setAttribute('aria-pressed', String(store.sweep2 === true));
  $('hl-voice').setAttribute('aria-pressed', String(store.follow !== false));
  $('hl-voice').hidden = $('voice-set').hidden;
  for (const k of ['focus', 'short', 'wide']) $('aid-' + k).setAttribute('aria-pressed', String(aidOn(k)));
  $('hl-colours').setAttribute('aria-pressed', String(store.colours !== false));
  const speed = hlSpeed();
  $('hl-speed').textContent = speed + '×';
  $('hl-slower').disabled = speed <= HL_SPEED_MIN || store.sweep2 !== true;
  $('hl-faster').disabled = speed >= HL_SPEED_MAX || store.sweep2 !== true;
};
