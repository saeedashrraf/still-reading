// Time: how long a text should take one reader, how many words fit a time, and a m:ss clock.
// Used by the programs when they estimate reading times and ask Claude for a text of a given length.

import { DEFAULTS } from './tracker.js';

/* ------------------------------------------------------------------ *
 * Time: how long a text should take one reader, and how many words fit a time
 * ------------------------------------------------------------------ */

function expectedSeconds(chunks, mu, overhead) {
  const oh = overhead === undefined ? DEFAULTS.overhead : overhead;
  let s = 0;
  for (const c of chunks) s += c.kind === 'block' ? oh + 3 : oh + Math.exp(mu + Math.log(c.load));
  return s;
}
// Words that fit `seconds` at `wpm`, leaving room for the pause between sentences.
function wordBudget(seconds, wpm) {
  return Math.max(40, Math.round(((seconds / 60) * wpm * 0.9) / 10) * 10);
}
const fmtClock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

export { expectedSeconds, wordBudget, fmtClock };
