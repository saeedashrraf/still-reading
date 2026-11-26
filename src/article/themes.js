/* Colour: six themes and six accents, chosen under Aa. Pink (off pace) and blue (marked) are never accents.
 * Without a choice the theme follows the device's light or dark setting. */
import { voice } from './settings.js';

export const THEMES = [
  // name, label, page colour, ink colour, dark?
  ['paper', 'Paper', '#F5F6F7', '#15181D', false],
  ['cream', 'Cream', '#F3EDE2', '#2B241B', false],
  ['sage', 'Sage', '#E9EFEA', '#1C2A21', false],
  ['mist', 'Mist', '#EAEFF6', '#17202C', false],
  ['graphite', 'Graphite', '#121418', '#ECEEF1', true],
  ['night', 'Night', '#050506', '#DDE1E7', true],
];
export const ACCENTS = [
  ['ink', 'Ink', '#15181D'],
  ['sun', 'Sun', '#FFD93D'],
  ['apricot', 'Apricot', '#EE8546'],
  ['fern', 'Fern', '#2E8F5E'],
  ['mint', 'Mint', '#43CFA0'],
  ['lilac', 'Lilac', '#7B5CF0'],
];
const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
/** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting. */
export const themeNow = () => THEMES.find((t) => t[0] === voice.theme) || THEMES[devicePrefersDark() ? 4 : 0];
export const accentNow = () => (ACCENTS.find((a) => a[0] === voice.accent) || ACCENTS[0])[0];
