/* Colour: the six themes and six accents offered under Aa, their swatches, and applying the chosen ones
 * (or the device's light or dark setting). Used by main.js at start-up and by the settings panel. */
import { $ } from './util.js';
import { loadStore } from './store.js';

/* colour: six themes and six accents, chosen under Aa. Pink and blue are never offered: they mean "off pace" and "marked". */
const THEMES = [
  // name, label, page colour, ink colour, dark?
  ['paper', 'Paper', '#F4F5F7', '#15181D', false],
  ['cream', 'Cream', '#F3EDE2', '#2B241B', false],
  ['sage', 'Sage', '#E9EFEA', '#1C2A21', false],
  ['mist', 'Mist', '#EAEFF6', '#17202C', false],
  ['graphite', 'Graphite', '#121418', '#ECEEF1', true],
  ['night', 'Night', '#050506', '#DDE1E7', true],
];
const ACCENTS = [
  ['ink', 'Ink', '#15181D'],
  ['sun', 'Sun', '#FFD93D'],
  ['apricot', 'Apricot', '#EE8546'],
  ['fern', 'Fern', '#2E8F5E'],
  ['mint', 'Mint', '#43CFA0'],
  ['lilac', 'Lilac', '#7B5CF0'],
];
const chosenTheme = () => THEMES.find((t) => t[0] === loadStore().theme) || null;
const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
/** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting. */
const themeNow = () => (chosenTheme() || [devicePrefersDark() ? 'graphite' : 'paper'])[0];
const accentNow = () => (ACCENTS.find((a) => a[0] === loadStore().accent) || ACCENTS[0])[0];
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
