/* The reader's styles, adopted into its shadow root: the Read button, the page layouts, the six themes and six
 * accents, the thread layout (its rules written with "&" for its selector prefix), the Aa panel, the sheets.
 * One string, so the userscript needs no separate file.
 * Its parts, joined in this order (later rules override earlier ones for the same elements, so the order matters):
 * the frame (styles-page.js), the themes and swatches (styles-themes.js), the thread layout (styles-thread.js),
 * then the page itself (styles-page.js). */
import { PAGE_TOP, PAGE } from './styles-page.js';
import { THEMES } from './styles-themes.js';
import { THREAD } from './styles-thread.js';

/** The whole stylesheet of the reader's shadow root. */
export const CSS = PAGE_TOP + THEMES + THREAD + PAGE;
