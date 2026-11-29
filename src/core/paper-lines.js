// The first reading of a PDF's text for paper.js: its pieces joined into lines, and the test for a line that is
// an equation or a row of a table. Only paper.js imports it, so it is left out of the article userscript with it.

/**
 * @typedef {object} PdfPage one page's text as the PDF library gives it, in the order the PDF stores it
 * @property {number} w the page's width, in points
 * @property {number} h the page's height, in points
 * @property {Array<{ s: string, x: number, y: number, h: number, w: number, eol: boolean }>} items pieces of
 *   text: s the text, x and y in points from the bottom left, h the type size, w the width, eol whether a line
 *   ends after it
 */

/**
 * @typedef {object} PdfLine one line of a page
 * @property {number} page the page's number, from 0
 * @property {string} text
 * @property {number} size the type size
 * @property {number} x where the line starts, in points from the left
 * @property {number} end where it ends
 * @property {number} y its baseline, in points from the bottom
 * @property {number} rel its height on the page, from 0 (bottom) to 1 (top)
 */

/**
 * The pages' text as lines: pieces on one baseline joined, with a space where there is a gap between them.
 * Raised marks after a word (footnote signs, numbered citations) are counted and left out.
 * @param {PdfPage[]} pages
 * @returns {{ lines: PdfLine[], marks: number }} the lines in order, and how many raised marks were left out
 */
function linesOf(pages) {
  const lines = [];
  let marks = 0;
  pages.forEach((pg, pi) => {
    let cur = null;
    const flush = () => {
      if (cur) {
        cur.text = cur.text.replace(/\s+/g, ' ').trim();
        if (cur.text) lines.push(cur);
      }
      cur = null;
    };
    for (const it of pg.items || []) {
      const str = String(it.s || '')
        .normalize('NFKC')
        .replace(/­/g, ''); // soft hyphens
      if (cur && Math.abs(it.y - cur.y) > Math.max(2.5, cur.size * 0.5)) flush();
      // a raised mark after a word: a footnote sign or a numbered citation
      if (
        cur &&
        str.trim() &&
        (it.h || 0) < cur.size * 0.82 &&
        it.y > cur.y + cur.size * 0.2 &&
        /^[\d∗*†‡§¶,\s–-]+$/.test(str)
      ) {
        marks++;
        if (it.eol) flush();
        continue;
      }
      if (str.trim()) {
        if (!cur)
          cur = { page: pi, text: '', size: it.h || 10, y: it.y, x: it.x, end: it.x, rel: pg.h ? it.y / pg.h : 0.5 };
        if (cur.text && !/\s$/.test(cur.text) && it.x - cur.end > cur.size * 0.18) cur.text += ' ';
        cur.text += str;
        cur.end = it.x + (it.w || 0);
      } else if (cur && str && !/\s$/.test(cur.text)) cur.text += ' ';
      if (it.eol) flush();
    }
    flush();
  });
  return { lines, marks };
}

/**
 * Whether a line is an equation or a row of a table: a short line mostly of symbols and numbers, or a line whose
 * words are mostly numbers.
 * @param {string} t the line's text
 * @returns {boolean}
 */
const mathy = (t) => {
  const solid = t.replace(/\s/g, '');
  const letters = (solid.match(/\p{L}/gu) || []).length;
  const toks = t.split(' ');
  const nums = toks.filter((k) => /^[-+−(]?[\d.,%±]+\)?$/.test(k)).length;
  const symbols = /[=<>±×÷∑∏∫≤≥≈≠∈→∂√^{}|\\]/.test(t);
  const word = /\p{L}{4}/u.test(t);
  return (
    (solid.length < 70 && letters / solid.length < 0.55 && (symbols || !word)) ||
    (toks.length >= 3 && nums / toks.length >= 0.5)
  );
};

export { linesOf, mathy };
