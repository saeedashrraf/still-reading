/* The reader's styles, adopted into its shadow root: the Read button, the page layouts, the six themes and six
 * accents, the thread layout (its rules written with "&" for its selector prefix), the Aa panel, the sheets.
 * One string, so the userscript needs no separate file.
 * Its parts, joined in this order (later rules override earlier ones for the same elements, so the order matters):
 * the frame (styles-page.js), the themes and swatches (styles-themes.js), the thread layout (styles-thread.js),
 * then the page itself (styles-page.js), then the Translate sheet (below). */
import { PAGE_TOP, PAGE } from './styles-page.js';
import { THEMES } from './styles-themes.js';
import { THREAD } from './styles-thread.js';

// The Translate sheet: its two language menus side by side, the note, the progress bar and the translation.
const TRANSLATE = `
.tr{display:flex;flex-direction:column;gap:12px;margin-bottom:12px}
.tr-langs{display:flex;gap:10px}
.tr-langs label{flex:1;display:flex;flex-direction:column;gap:6px;font:600 12px/1 system-ui,sans-serif;color:#C9CDD3}
.tr-langs select{font:15px system-ui,sans-serif;padding:11px 8px;border-radius:10px;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A;min-width:0}
.card .tr-note{margin:0}
.tr-bar{height:6px;border-radius:3px;background:#2B3038;overflow:hidden}
.tr-bar div{height:100%;width:0;background:#FFE14D;transition:width .2s}
.card .tr-out{margin:0;padding:14px;border-radius:12px;background:#1E2229;color:#F5F6F7;font:17px/1.55 Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere}
.tr .btn:disabled{opacity:.55;cursor:default}
.tab.ink.on{background:#FFE14D;color:#14161C}
`;

/** The whole stylesheet of the reader's shadow root. */
export const CSS = PAGE_TOP + THEMES + THREAD + PAGE + TRANSLATE;
