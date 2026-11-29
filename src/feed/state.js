/* The feed reader's shared state: the values several modules read and change (the posts, where you are, the run of
 * posts that went by too fast), kept on one object so that every module sees the same ones, and the clock. It
 * imports nothing, so it can never be part of an import loop. */

/** Posts that must go by after "Still reading?" before it may be asked again, after "I zoned out". */
export const COOLDOWN = 20;
/** The longer wait after "Skimming on purpose". */
export const SKIM_COOLDOWN = 40;

/** The clock in milliseconds; the tests replace it through window.__srNow. @returns {number} */
export const now = () => (window.__srNow ? window.__srNow() : performance.now());

/**
 * One post as the feed reader holds it: what a site adapter read (sites.js), then what addPost() adds (posts.js).
 * @typedef {object} Post
 * @property {string} key what tells this post from the others: its link, or its author and the start of its text
 * @property {string} url its own page on the site, or ''
 * @property {string} author
 * @property {string} handle the @name on X; '' on Facebook
 * @property {string} time when it was posted, as the site gives it, or ''
 * @property {string} text
 * @property {string} quote the text of a post it quotes, or ''
 * @property {{ src: string, full: string }[]} images up to four; full is a guess at the large version
 * @property {{ poster: string, src: string, gif: boolean } | null} video src is '' when only the site's player can
 *   fetch it
 * @property {string} context the line above the post, such as who reposted it
 * @property {boolean} more whether the site shows only part of the text
 * @property {Element} node the post in the site's own page
 * @property {number} words
 * @property {number} expected seconds it should take to read
 * @property {number} dwell seconds it has been the current post
 * @property {null | 'read' | 'fast' | 'short'} state once passed: long enough on screen, too fast, or too short to say
 * @property {HTMLElement} el its article in the column; textEl holds its text, altEl the line about Claude's version
 * @property {HTMLElement} textEl
 * @property {HTMLElement} altEl
 * @property {Object<string, string>} alts Claude's versions, by kind (summary, simple, rewrite)
 * @property {string | null} alt the kind shown in place of the text, or null for the post's own
 * @property {HTMLElement[]} steps its sentences, the spans Next and Back move through
 */

/** What several modules read and change. */
export const feed = {
  skips: {}, // why posts were passed over, by reason, for the report; reset by harvest(), counted by skip() in sites.js
  lastErr: '', // the last error a site adapter threw, for the report; set by harvest()
  posts: [], // every Post in the column, in order; added by addPost() in posts.js, emptied by reset() in harvest.js
  byKey: new Map(), // the same posts by key, so a post is added once; kept with posts
  cur: -1, // the post on the reading line (-1 before any); set by tick() in track.js
  lastT: now(), // when tick() last added time to the current post; set again after a sheet or the viewer closes
  run: [], // the posts passed in a row too fast to read; grown by settle() in track.js, emptied when one is read
  lastAsk: -99, // the post "Still reading?" was last asked at (-99: never); set by ask() in sheets.js
  cooldown: COOLDOWN, // posts to wait after lastAsk; set by the answer to "Still reading?" in sheets.js
  started: now(), // when the feed reader started in this tab (not reset on a new page), for the status and summary
  asked: [], // each "Still reading?": { at, n, answer }; pushed by ask() in sheets.js, read by the tests
  showing: true, // false while the reader has asked for the original layout; set by setShowing() in harvest.js
  path: location.pathname, // the site's address the posts were read from; main.js starts over when it changes
  hold: false, // true while the site is sent to a post's own page to fetch its full text (expand.js)
  at: null, // the sentence you are on: { pi: post, si: sentence }; set by stepTo() in posts.js
  mini: null, // Claude's version of a post in the small window: { p, kind, steps, si }; set in rework.js, ask-claude.js
};
