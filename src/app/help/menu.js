/* Help: the "What would help here?" sheet that offers Simpler, Explain, Rewrite, Draw and Shorten (or the
 * full text back, when the text being read is the shortened one). Help is only offered where the page reaches
 * Claude. Opened by the Help button, wired in main.js. */
import { app } from '../state.js';
import { $ } from '../util.js';
import { setCurrent, startSession } from '../session.js';
import { closeSheet, openSheet } from '../probes.js';
import { openFigure } from './figure.js';
import { openShorten } from './shorten.js';
import { openAsk } from './rephrase.js';

/** Open Help for the current chunk and its paragraph. */
export function onHelp() {
  if (!app.session || app.session.done || app.session.sheet || !app.claudeOK) return;
  // Help is about the text, so step off the title first
  if (app.session.onTitle) {
    app.session.onTitle = false;
    setCurrent(0);
  }
  const i = app.session.cur;
  app.session.untimed.add(i); // time spent in this menu is not reading time
  app.session.sheet = { type: 'help' };
  const back = () => {
    closeSheet();
    setCurrent(i);
  };
  const para = app.session.chunks.filter((c) => c.para === app.session.chunks[i].para).map((c) => c.i);
  const many = para.length > 1;
  const buttons = [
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
  if (app.session.full)
    buttons.push({
      id: 'full-text',
      big: 'Full text',
      glyph: '1',
      wide: true,
      label: 'Bring back the full text',
      run: () => {
        const full = app.session.full;
        $('sheet').hidden = true;
        startSession(full.text, full.title, full.ask, full.source, full.note);
      },
    });
  else
    buttons.push({
      id: 'shorter',
      big: 'Shorten',
      glyph: '½',
      wide: true,
      label: 'Shorten the whole text',
      run: () => openShorten(back),
    });
  buttons.push({ id: 'help-close', label: 'Back to the text', run: back });
  openSheet('What would help here?', '', buttons);
}
