/* The article reader's shared state: what several modules change and read (the reading open now, whether the
 * voice is reading aloud, the clicks, ...). One object, so that every module sees the same values; the reading
 * itself, state.session, is made by build() in view.js. now() is the clock, which the tests can replace
 * (window.__srNow). */
export const now = () => (window.__srNow ? window.__srNow() : performance.now());
/** What several modules change and read: the reading open now, the article it was made from, whether the voice is
 *  reading aloud, the clicks setting and count, and the number of the latest question to Claude. */
export const state = {
  session: null, // the session: build() makes it when the reader opens; null while closed
  art: null, // the article as extract() found it
  speaking: false,
  sound: true,
  clicks: 0,
  askJob: 0, // raised to drop an answer from Claude that is still on its way
};
