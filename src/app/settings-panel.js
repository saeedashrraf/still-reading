/* The Aa panel: its clicks (theme, sound, highlight, aids, step size, voice speed, text size, layout), the
 * state of its buttons, and opening or closing it and the Contents panel.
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
import { VOICE, paintListen, rateNow, speakFrom } from './voice.js';

export function closePanels() {
  for (const [btn, id] of [
    ['aa', 'settings'],
    ['toc-btn', 'toc'],
  ]) {
    $(id).hidden = true;
    $(btn).setAttribute('aria-expanded', 'false');
  }
}
export function togglePanel(btn, id) {
  const open = $(id).hidden;
  closePanels();
  if (open) {
    $(id).hidden = false;
    $(btn).setAttribute('aria-expanded', 'true');
  }
}

export function initSettingsPanel() {
  $('settings').addEventListener('click', (e) => {
    const swatch = e.target.closest('.swt');
    if (swatch) {
      const st = loadStore();
      if (swatch.dataset.th) st.theme = swatch.dataset.th;
      else st.accent = swatch.dataset.acc;
      saveStore(st);
      applyTheme();
      return;
    }
    const b = e.target.closest('.seg');
    if (!b || !app.session) return;
    if (b.id === 'sound-toggle') {
      loadStore().sound = !soundOn();
      saveStore();
      paintSound();
      SOUND.next();
      return;
    }
    const store = loadStore();
    if (b.id === 'hl-slower' || b.id === 'hl-faster') {
      store.hlSpeed = Math.round(clamp(hlSpeed() + (b.id === 'hl-faster' ? 0.1 : -0.1), 0.3, 1.5) * 10) / 10;
      saveStore(store);
      paintHl();
      paintSweep(app.session.cur, !!app.session.onTitle && app.session.cur === 0);
      return;
    }
    if (b.id === 'aid-focus' || b.id === 'aid-short' || b.id === 'aid-wide') {
      const k = b.id.slice(4);
      store[k] = !aidOn(k);
      saveStore(store);
      applyAids();
      paintHl();
      placeDot();
      scrollToCurrent(); // focus enlarges the card a little
      return;
    }
    if (b.id === 'words-down' || b.id === 'words-up') {
      store.fewWords = clamp(fewWords() + (b.id === 'words-up' ? 1 : -1), FEW_WORDS.min, FEW_WORDS.max);
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (b.id === 'parts-split' || b.id === 'parts-whole' || b.id === 'parts-fine') {
      store.parts = b.id === 'parts-fine' ? 'fine' : b.id === 'parts-split';
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (b.id === 'hl-sweep' || b.id === 'hl-colours' || b.id === 'hl-voice') {
      const k = b.id === 'hl-sweep' ? 'sweep2' : b.id === 'hl-voice' ? 'follow' : 'colours';
      store[k] = k === 'sweep2' ? store[k] !== true : store[k] === false;
      saveStore(store);
      paintHl();
      paintSweep(app.session.cur, !!app.session.onTitle && app.session.cur === 0);
      return;
    }
    if (b.id === 'rate-down' || b.id === 'rate-up') {
      store.rate = Math.round(clamp(rateNow() + (b.id === 'rate-up' ? 0.1 : -0.1), 0.7, 1.5) * 10) / 10;
      saveStore(store);
      paintListen();
      if (VOICE.on) speakFrom(app.session.cur); // say the sentence again at the new speed
      return;
    }
    if (b.id === 'size-down' || b.id === 'size-up') {
      store.size2 = clamp(applySize() + (b.id === 'size-up' ? 1 : -1), 0, SIZES.length - 1);
      saveStore(store);
      applySize();
      placeDot();
      scrollToCurrent();
      return;
    }
    store.layout = b.dataset.layout;
    saveStore(store);
    applyLayout(b.dataset.layout);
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
export const paintHl = () => {
  const st = loadStore();
  $('parts-set').hidden = !isThread();
  $('parts-split').setAttribute('aria-pressed', String(st.parts !== false && st.parts !== 'fine'));
  $('parts-whole').setAttribute('aria-pressed', String(st.parts === false));
  $('parts-fine').setAttribute('aria-pressed', String(st.parts === 'fine'));
  $('words-set').hidden = !isThread() || st.parts !== 'fine';
  $('words-now').textContent = String(fewWords());
  $('words-down').disabled = fewWords() <= FEW_WORDS.min;
  $('words-up').disabled = fewWords() >= FEW_WORDS.max;
  $('hl-colours').hidden = isThread();
  /* in the thread the accent marks your place */ $('hl-sweep').setAttribute(
    'aria-pressed',
    String(st.sweep2 === true),
  );
  $('hl-voice').setAttribute('aria-pressed', String(st.follow !== false));
  $('hl-voice').hidden = $('voice-set').hidden;
  for (const k of ['focus', 'short', 'wide']) $('aid-' + k).setAttribute('aria-pressed', String(aidOn(k)));
  $('hl-colours').setAttribute('aria-pressed', String(st.colours !== false));
  const v = hlSpeed();
  $('hl-speed').textContent = v + '×';
  $('hl-slower').disabled = v <= 0.3 || st.sweep2 !== true;
  $('hl-faster').disabled = v >= 1.5 || st.sweep2 !== true;
};
