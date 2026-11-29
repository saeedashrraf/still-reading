/* The colours every reader offers under Aa: six themes and six accents, as data (name, label, colours, dark?).
 * Pink (off pace) and blue (marked) are never offered: they mean other things in the readers.
 * Must never touch the DOM, read settings or know which program it is in: each program decides which theme is
 * chosen and applies it. Used by the Claude version (src/app/themes.js) and the article reader. */

// name, label, ink colour, dark?  (the page colour is given by theme(): Paper differs between the programs)
const THEME_ROWS = [
  ['paper', 'Paper', '#15181D', false],
  ['cream', 'Cream', '#2B241B', false],
  ['sage', 'Sage', '#1C2A21', false],
  ['mist', 'Mist', '#17202C', false],
  ['graphite', 'Graphite', '#ECEEF1', true],
  ['night', 'Night', '#DDE1E7', true],
];
const PAGE = { cream: '#F3EDE2', sage: '#E9EFEA', mist: '#EAEFF6', graphite: '#121418', night: '#050506' };

/** The accents: [name, label, colour]. The first is the one used when none is chosen. */
export const ACCENTS = [
  ['ink', 'Ink', '#15181D'],
  ['sun', 'Sun', '#FFD93D'],
  ['apricot', 'Apricot', '#EE8546'],
  ['fern', 'Fern', '#2E8F5E'],
  ['mint', 'Mint', '#43CFA0'],
  ['lilac', 'Lilac', '#7B5CF0'],
];

/**
 * The six themes as [name, label, page colour, ink colour, dark?], in the order offered.
 * @param {string} paperPage the page colour of Paper, the one theme whose shade differs between the programs
 * @returns {Array<[string, string, string, string, boolean]>}
 */
export function themeTable(paperPage) {
  return THEME_ROWS.map(([name, label, ink, dark]) => [name, label, PAGE[name] || paperPage, ink, dark]);
}

/**
 * The theme row named `name`, or null when there is none (no choice made, or an old saved name).
 * @param {Array} themes a table made by themeTable()
 * @param {*} name the saved choice
 * @returns {Array | null}
 */
export const findTheme = (themes, name) => themes.find((t) => t[0] === name) || null;

/**
 * The name of the accent in use: the one named, or the first (Ink) when the name is not one of them.
 * @param {*} name the saved choice
 * @returns {string}
 */
export const accentName = (name) => (ACCENTS.find((a) => a[0] === name) || ACCENTS[0])[0];
