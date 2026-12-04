// Pressing and holding a word, for the browser tests: finds where a word is on the screen and holds the pointer
// there, as a finger would.
'use strict';

/**
 * Where the n-th word of an element inside the reader's shadow root is.
 * @param {object} page @param {string} hook the reader's test hook, such as '__srArticle'
 * @param {string} selector @param {number} which which element matching the selector @param {number} n which word
 * @returns {Promise<{ x: number, y: number, word: string }>}
 */
const wordPlace = (page, hook, selector, which, n) =>
  page.evaluate(
    ([hook, selector, which, n]) => {
      const node = window[hook].shadow.querySelectorAll(selector)[which];
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const words = [];
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        for (const m of t.data.matchAll(/\S+/g)) words.push([t, m.index, m[0]]);
      }
      const [text, at, word] = words[n];
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + word.length);
      const box = range.getClientRects()[0];
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, word };
    },
    [hook, selector, which, n],
  );
/**
 * Holds the pointer on a place for `ms`, then lets go. With `slip`, the pointer moves that far while down.
 * @param {object} page @param {{ x: number, y: number }} at @param {number} ms @param {number} [slip] pixels
 */
async function hold(page, at, ms, slip) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  if (slip) await page.mouse.move(at.x, at.y + slip);
  await page.waitForTimeout(ms);
  await page.mouse.up();
  await page.waitForTimeout(120);
}

module.exports = { wordPlace, hold };
