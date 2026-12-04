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
.wb{position:fixed;z-index:2147483647;max-width:min(300px,calc(100vw - 16px));display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:10px 12px;border-radius:12px;background:#15181D;color:#F5F6F7;font:15px/1.35 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35)}
.wb-word{font-weight:700}
.wb-mean{color:#FFE14D}
.wb-save{font:600 13px/1 system-ui,sans-serif;padding:8px 12px;border-radius:999px;border:0;background:#FFE14D;color:#14161C;cursor:pointer}
.wl{display:flex;flex-direction:column;gap:8px;margin-bottom:12px;max-height:50vh;overflow:auto}
.wl-row{display:flex;align-items:baseline;gap:10px;padding:8px 0;border-bottom:1px solid #2B3038;color:#F5F6F7;font:15px/1.35 system-ui,sans-serif}
.wl-row span{flex:1;color:#C9CDD3}
.wl-out{font:12px system-ui,sans-serif;background:none;border:0;color:#9AA1AB;text-decoration:underline;cursor:pointer}
.card .wl-none{margin:0}
`;

/** The whole stylesheet of the reader's shadow root. */
export const CSS = PAGE_TOP + THEMES + THREAD + PAGE + TRANSLATE;
