/* The whole text at about half the length: asking Claude for it and opening the shorter version.
 * Used by the Help menu. */
import { app } from '../state.js';
import { $, core } from '../util.js';
import { startSession } from '../session.js';
import { openSheet } from '../probes.js';
import { claudeError, sampleFn } from './ask-claude.js';

/* ---------- the whole text at about half the length ---------- */
async function shorten(text, onText, signal) {
  const sample = await sampleFn();
  if (!sample) throw { code: 'unavailable' };
  const prompt = [
    'Rewrite the text below at about half its length, for someone reading one sentence at a time on a phone.',
    '- Keep the main point, the order of ideas, and every number, name and instruction the reader needs.',
    '- Cut repetition, asides and extra examples first. Add nothing that is not in the text.',
    '- One idea per sentence, 8 to 25 words. Short paragraphs with a blank line between them.',
    '- Keep headings (lines that start with #) where the text has them. Keep fenced code blocks unchanged.',
    '- No preamble and no closing remark. Output only the shorter text.',
    '',
    'Text:',
    text,
  ].join('\n');
  const res = await sample(prompt, {
    modelTier: 'default',
    signal,
    onText: (ev) => {
      if (ev && typeof ev.text === 'string') onText(ev.text);
    },
  });
  app.claudeUsed = true;
  if (res && res.truncated) throw { message: 'the text is too long to shorten in one go' };
  return res && typeof res.text === 'string' ? res.text.trim() : '';
}

export function openShorten(after) {
  const ctl = new AbortController();
  const old = app.session;
  app.session.sheet = { type: 'shorten' };
  const wait = 'Claude is writing a version about half as long.';
  openSheet('Shortening the whole text', wait, [
    {
      id: 'sh-cancel',
      label: 'Keep the full text',
      primary: true,
      run: () => {
        ctl.abort();
        after();
      },
    },
  ]);
  const live = () => app.session === old && app.session.sheet && app.session.sheet.type === 'shorten' && !ctl.signal.aborted;
  shorten(
    old.text,
    (t) => {
      if (live()) $('sheet-body').textContent = wait + ' ' + t.split(/\s+/).filter(Boolean).length + ' words so far.';
    },
    ctl.signal,
  )
    .then((t) => {
      if (!live()) return;
      const before = old.chunks.length;
      if (!t || core.segment(t).length >= before) {
        $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
        return;
      }
      const full = { text: old.text, title: old.title, ask: old.ask, source: old.source, note: old.note };
      const r = startSession(t, old.title, old.ask, old.source, '', { full, before });
      if (r.error !== undefined) {
        $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
        return;
      }
      $('sheet').hidden = true;
    })
    .catch((err) => {
      if (live()) $('sheet-body').textContent = claudeError(err);
    });
}
