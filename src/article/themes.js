/* Colour: six themes and six accents, chosen under Aa. Pink (off pace) and blue (marked) are never accents.
 * Without a choice the theme follows the device's light or dark setting. */
import { ACCENTS, accentName, findTheme, themeTable } from '../reader/themes.js';
import { voice } from './settings.js';

// the theme and accent tables are shared with the Claude version; Paper is a shade lighter here
export const THEMES = themeTable('#F5F6F7');
export { ACCENTS };
const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
/** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting. */
export const themeNow = () => findTheme(THEMES, voice.theme) || THEMES[devicePrefersDark() ? 4 : 0];
export const accentNow = () => accentName(voice.accent);
