/* Colour: the six themes and six accents offered under Aa, their swatches, and applying the chosen ones
 * (or the device's light or dark setting). Used by main.js at start-up and by the settings panel. */
import { $ } from './util.js';
import { loadStore } from './store.js';
import { ACCENTS, accentName, findTheme, themeTable } from '../reader/themes.js';

// the theme and accent tables are shared with the article reader; Paper is a shade greyer here
const THEMES = themeTable('#F4F5F7');
const chosenTheme = () => findTheme(THEMES, loadStore().theme);
const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
/** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting. */
const themeNow = () => (chosenTheme() || [devicePrefersDark() ? 'graphite' : 'paper'])[0];
const accentNow = () => accentName(loadStore().accent);
/** Fill the Aa panel with one button per theme and per accent. */
export function buildSwatches() {
  $('theme-swatches').innerHTML = THEMES.map(
    ([k, name, bg, ink]) =>
      `<button class="swt" type="button" data-th="${k}" aria-pressed="false" style="--sw:${bg};--sw-ink:${ink}"><i aria-hidden="true">Aa</i><span>${name}</span></button>`,
  ).join('');
  $('accent-swatches').innerHTML = ACCENTS.map(
    ([k, name, c]) =>
      `<button class="swt c" type="button" data-acc="${k}" aria-pressed="false" style="--sw:${c}"><i aria-hidden="true"></i><span>${name}</span></button>`,
  ).join('');
}
/** Put the chosen theme and accent on the page, and mark their buttons as pressed. */
export function applyTheme() {
  const root = document.documentElement,
    t = chosenTheme();
  if (t) {
    root.dataset.theme = t[4] ? 'dark' : 'light';
    root.dataset.th = t[0];
  } else {
    delete root.dataset.theme;
    delete root.dataset.th;
  }
  root.dataset.acc = accentNow();
  for (const b of $('theme-swatches').children) b.setAttribute('aria-pressed', String(b.dataset.th === themeNow()));
  for (const b of $('accent-swatches').children) b.setAttribute('aria-pressed', String(b.dataset.acc === accentNow()));
}
