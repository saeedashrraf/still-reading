/* Shorten: the whole text at about half the length, asked of Claude and opened as a new session. The shorter
 * session keeps the full text, so Help can bring it back. Used by the Help menu. */
import { app } from '../state.js';
import { $, core } from '../util.js';
import { startSession } from '../session.js';
import { openSheet } from '../probes.js';
import { claudeError, sampleFn } from './ask-claude.js';

// ask Claude for the shorter text; onText receives it as it grows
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

/**
 * Open the sheet that waits for the shorter version, and start reading it when it comes.
 * @param {() => void} after what to do when the reader keeps the full text
 */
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
  const live = () =>
    app.session === old && app.session.sheet && app.session.sheet.type === 'shorten' && !ctl.signal.aborted;
  shorten(
    old.text,
    (t) => {
      if (live()) $('sheet-body').textContent = wait + ' ' + t.split(/\s+/).filter(Boolean).length + ' words so far.';
    },
    ctl.signal,
  )
    .then((shorter) => {
      if (!live()) return;
      const before = old.chunks.length;
      if (!shorter || core.segment(shorter).length >= before) {
        $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
        return;
      }
      const full = { text: old.text, title: old.title, ask: old.ask, source: old.source, note: old.note };
      const started = startSession(shorter, old.title, old.ask, old.source, '', { full, before });
      if (started.error !== undefined) {
        $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
        return;
      }
      $('sheet').hidden = true;
    })
    .catch((err) => {
      if (live()) $('sheet-body').textContent = claudeError(err);
    });
}
