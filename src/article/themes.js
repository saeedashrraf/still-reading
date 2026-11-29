/* The theme and accent in use. The six themes and six accents chosen under Aa are shared with the Claude version
 * (src/reader/themes.js); Paper is a shade lighter here. Pink (off pace) and blue (marked) are never accents.
 * Without a choice the theme follows the device's light or dark setting. */
import { ACCENTS, accentName, findTheme, themeTable } from '../reader/themes.js';
import { voice } from './settings.js';

/** The themes as rows of the shared table: [name, label, paper colour, ink colour, dark?]. */
export const THEMES = themeTable('#F5F6F7');
// the accents as rows of the shared table: [name, label, colour]
export { ACCENTS };
// the theme a device set to dark gets when none is chosen: Graphite, the fifth row of THEMES
const DARK_THEME = 4;
const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
/** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting.
 *  @returns {Array} its row of THEMES */
export const themeNow = () => findTheme(THEMES, voice.theme) || THEMES[devicePrefersDark() ? DARK_THEME : 0];
/** The name of the accent in use. @returns {string} */
export const accentNow = () => accentName(voice.accent);
