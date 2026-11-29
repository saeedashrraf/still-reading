/* Following a device voice: how far through its text a speech "boundary" event says the voice is. The one piece of
 * reading aloud the readers do the same way; their voice lists differ (the Claude version keeps the device's
 * voices in the reader's language or English, the article reader ranks them by the page's language and grade)
 * and stay their own. Pure: it never touches the DOM or the speech engine and does not know which program it is
 * in. Used by the Claude version (src/app/voice.js) and the article reader (src/article/voice.js). */

/**
 * The share of the text the voice has reached, from a boundary event: its character index over the text's
 * length (at least 1). Null for a boundary that is not a word (a sentence boundary, say), which is ignored.
 * @param {{ name?: string, charIndex?: number } | null | undefined} ev the event from the speech engine
 * @param {number} length the length of the text being spoken
 * @returns {number | null}
 */
export function spokenShare(ev, length) {
  if (ev && ev.name && ev.name !== 'word') return null;
  return (Number(ev && ev.charIndex) || 0) / Math.max(1, length);
}
