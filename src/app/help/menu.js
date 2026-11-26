/* Help: the "What would help here?" sheet that offers Simpler, Explain, Rewrite, Draw and Shorten (or the
 * full text back). Opened by the Help button, wired in main.js. */
import { app } from '../state.js';
import { $ } from '../util.js';
import { setCurrent, startSession } from '../session.js';
import { closeSheet, openSheet } from '../probes.js';
import { openFigure } from './figure.js';
import { openShorten } from './shorten.js';
import { openAsk } from './rephrase.js';

/* ---------- another wording, from Claude ---------- */
export function onHelp() {
  if (!app.S || app.S.done || app.S.sheet || !app.claudeOK) return;
  if (app.S.onTitle) {
    app.S.onTitle = false;
    setCurrent(0);
  } // Help is about the text, so step off the title first
  const i = app.S.cur;
  app.S.untimed.add(i); // time spent in this menu is not reading time
  app.S.sheet = { type: 'help' };
  const back = () => {
    closeSheet();
    setCurrent(i);
  };
  const para = app.S.chunks.filter((c) => c.para === app.S.chunks[i].para).map((c) => c.i);
  const many = para.length > 1;
  const b = [
    {
      id: 'simpler',
      big: 'Simpler',
      glyph: 'a',
      label: many ? 'Say this paragraph more simply' : 'Say this sentence more simply',
      run: () => openAsk(i, para, 'simpler', back),
    },
    {
      id: 'explain',
      big: 'Explain',
      glyph: '?',
      label: many ? 'Explain this paragraph' : 'Explain this sentence',
      run: () => openAsk(i, para, 'explain', back),
    },
    {
      id: 'rewrite',
      big: 'Rewrite',
      glyph: '¶',
      label: many ? 'Rewrite this paragraph clearly' : 'Rewrite this sentence clearly',
      run: () => openAsk(i, para, 'rewrite', back),
    },
    {
      id: 'fig',
      big: 'Draw',
      glyph: '◇',
      label: para.length > 1 ? 'Draw this paragraph' : 'Draw this sentence',
      run: () => openFigure(i, para, back),
    },
  ];
  if (app.S.full)
    b.push({
      id: 'full-text',
      big: 'Full text',
      glyph: '1',
      wide: true,
      label: 'Bring back the full text',
      run: () => {
        const f = app.S.full;
        $('sheet').hidden = true;
        startSession(f.text, f.title, f.ask, f.source, f.note);
      },
    });
  else
    b.push({
      id: 'shorter',
      big: 'Shorten',
      glyph: '½',
      wide: true,
      label: 'Shorten the whole text',
      run: () => openShorten(back),
    });
  b.push({ id: 'help-close', label: 'Back to the text', run: back });
  openSheet('What would help here?', '', b);
}
