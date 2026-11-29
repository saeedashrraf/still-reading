/* The article reader's shared state: the values several modules read and change, kept on one object so that every
 * module sees the same ones, and the clock. The session itself is made by build() in view.js and kept here as
 * state.session. Import from this file only; it imports nothing, so it can never be part of an import loop. */

/** Words a minute assumed for the reader until the tracker has measured their own pace. */
export const ASSUMED_WPM = 230;

/** The clock in milliseconds; the tests replace it through window.__srNow. @returns {number} */
export const now = () => (window.__srNow ? window.__srNow() : performance.now());

/**
 * One chunk of the article as the reader shows it.
 * @typedef {object} Chunk
 * @property {number} i its place among all chunks
 * @property {number} para the paragraph it belongs to
 * @property {string} text
 * @property {number} words
 * @property {number} load how long it should take to read, as the core measures it
 * @property {'text' | 'block'} kind a block (code or preformatted text) is shown but not timed
 * @property {HTMLElement} el its span on the page
 * @property {[number, number, number]} where paragraph number, number in the paragraph, chunks in the paragraph
 * @property {string} [sent] 'paragraph.sentence', shared by the parts of one long sentence
 * @property {number} [part] which part of its sentence this is, and of how many (parts)
 * @property {number} [parts]
 */

/**
 * One session: the article laid out, where you are in it, and what has been timed. Made by build() in view.js.
 * @typedef {object} Session
 * @property {object} a the article as extract() found it
 * @property {HTMLElement} h1 the title on the page; it is the current place while cur is -1
 * @property {Chunk[]} chunks
 * @property {{ el: HTMLElement, chunks: number[], text: string }[]} paras
 * @property {{ text: string, level: number, at: number, el: HTMLElement }[]} heads headings, at: the first chunk after
 * @property {string} cutKey the cut options the chunks were made with; recut() runs when they change
 * @property {{ fill: HTMLElement, dot: HTMLElement, next: HTMLElement | null, group: HTMLElement[] }} th the thread
 *   layout's line, dot, the next chunk, and the parts of the current long sentence
 * @property {number[] | null} wordsFrom words from each chunk to the end, worked out when first needed
 * @property {number} painted the chunk the highlight was last painted on
 * @property {string} paintKey what the highlight was painted for; '' makes the next paint redo it
 * @property {boolean} voiceWords whether the voice reports each word, so the highlight follows it
 * @property {number} hue index into HUES of the current highlight colour
 * @property {Set<number>} marks chunks marked by the reader
 * @property {number} drifted times "I drifted" was tapped
 * @property {object} tracker the core's pace tracker (core.Tracker) for these chunks
 * @property {number} cur the current chunk; -1 for the title
 * @property {number} t0 when the current chunk was reached (now())
 * @property {number} began when the session was opened
 * @property {number} asked times the probe was asked
 * @property {number} lastAsk the chunk at the last probe, so the next waits a while
 * @property {Set<number>} timed chunks already given to the tracker, timed or skipped
 * @property {boolean} away whether the reader left the page (or watched a video) during this chunk
 * @property {boolean} done whether the end was reached
 * @property {number} [sent] prompts opened in a Claude tab
 * @property {number} [answered] answers from Claude shown in the reader
 */

/** What several modules read and change. */
export const state = {
  session: null, // the Session; set by open() in main.js and by recut() in session.js, null while the reader is closed
  art: null, // the article as extract() found it; set by open() in main.js, read again by recut()
  speaking: false, // whether the voice is reading aloud; set by listenToggle() and listenStop() in voice.js
  sound: true, // whether a step clicks; set from the settings by applySettings() in settings.js
  clicks: 0, // steps that would click, heard or not; counted by click() in sound.js, read by the tests
  askJob: 0, // raised by help.js and close() to drop an answer from Claude that is still on its way
};
