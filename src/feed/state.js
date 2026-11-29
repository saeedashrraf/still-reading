/* The feed reader's shared state: what several modules read and change (the posts, where you are,
 * the "Still reading?" run). One object, so that every module sees the same values. */
// posts that must go by after "Still reading?" before it may be asked again: after "I zoned out", and the longer
// wait after "Skimming on purpose"
export const COOLDOWN = 20;
export const SKIM_COOLDOWN = 40;
export const now = () => (window.__srNow ? window.__srNow() : performance.now());
export const feed = {
  skips: {}, // why containers were passed over, for the report
  lastErr: '',
  posts: [], // { ...fields, el, words, expected, dwell, state: null | 'read' | 'fast' | 'short' }
  byKey: new Map(),
  cur: -1,
  lastT: now(),
  run: [],
  lastAsk: -99,
  cooldown: COOLDOWN,
  started: now(),
  asked: [], // { at, answer }
  showing: true, // false while the reader has asked for the original layout
  path: location.pathname,
  hold: false, // true while the site is sent to a post's own page to fetch its full text
  at: null, // the sentence you are on: { pi, si }
  mini: null, // Claude's version of a post in the small window: { p, kind, steps, si }
};
