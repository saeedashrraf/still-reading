// Profile: what was recorded about one reader across texts, as fixed sentences.
// Used by the Claude version's profile view.

import { median } from './math.js';

/* ------------------------------------------------------------------ *
 * Profile: what was recorded about one reader, as fixed sentences
 * ------------------------------------------------------------------ */

function measuredProfile(history, quiz) {
  const lines = [];
  const n = history.length;
  if (!n) return lines;
  const total = (k) => history.reduce((a, h) => a + (h[k] || 0), 0);
  lines.push(`${n} ${n === 1 ? 'text' : 'texts'} read here, ${total('timed')} timed sentences.`);
  const paces = history.map((h) => h.wpm).filter((v) => Number.isFinite(v) && v > 0);
  if (paces.length) lines.push(`You read at about ${Math.round(median(paces) / 5) * 5} words a minute.`);
  const fades = history.map((h) => h.firstOff).filter((v) => v !== null && v !== undefined);
  if (fades.length >= 3)
    lines.push(
      `When your pace broke away from a text, it first did so about ${Math.round(100 * median(fades))}% of the way in (from ${fades.length} texts).`,
    );
  const nc = total('notes');
  const oc = total('oc');
  if (nc >= 5 && oc >= 5)
    lines.push(
      `The sentences you mark average ${Math.round(total('nw') / nc)} words. The ones you pass over average ${Math.round(total('ow') / oc)}.`,
    );
  else if (nc) lines.push(`${nc} ${nc === 1 ? 'sentence' : 'sentences'} marked so far.`);
  const re = total('rephrased');
  if (re) lines.push(`You asked for simpler wording ${re} ${re === 1 ? 'time' : 'times'}.`);
  if (quiz && quiz.onTotal)
    lines.push(
      `Memory checks: ${quiz.onRight} of ${quiz.onTotal} right on sentences you followed${quiz.offTotal ? `, ${quiz.offRight} of ${quiz.offTotal} on flagged ones` : ''}.`,
    );
  return lines;
}

export { measuredProfile };
