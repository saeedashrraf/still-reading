// The first reading of a PDF's text for paper.js: its pieces joined into lines, and the test for a line that is
// an equation or a row of a table. Only paper.js imports it, so it is left out of the article userscript with it.

// Pieces of text belong to one line while their baselines are within BASELINE_SLACK points or BASELINE_SHARE of
// the type size of each other. A piece in type under RAISED_SIZE of the line's, set RAISED_LIFT of a type size or
// more above its baseline, is a raised mark. A gap of WORD_GAP type sizes between pieces is a space.
const BASELINE_SLACK = 2.5;
const BASELINE_SHARE = 0.5;
const RAISED_SIZE = 0.82;
const RAISED_LIFT = 0.2;
const WORD_GAP = 0.18;
// The type size assumed for a piece that gives none, in points.
const DEFAULT_SIZE = 10;
// An equation: a line under MATH_MAX_CHARS characters (spaces left out) with letters under MATH_LETTER_SHARE of
// them. A row of a table: at least NUMBER_ROW_MIN_WORDS words, at least NUMBER_ROW_SHARE of them numbers.
const MATH_MAX_CHARS = 70;
const MATH_LETTER_SHARE = 0.55;
const NUMBER_ROW_MIN_WORDS = 3;
const NUMBER_ROW_SHARE = 0.5;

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
  pages.forEach((page, pageIndex) => {
    let line = null; // the line being collected
    const flush = () => {
      if (line) {
        line.text = line.text.replace(/\s+/g, ' ').trim();
        if (line.text) lines.push(line);
      }
      line = null;
    };
    for (const item of page.items || []) {
      const piece = String(item.s || '')
        .normalize('NFKC')
        .replace(/­/g, ''); // soft hyphens
      if (line && Math.abs(item.y - line.y) > Math.max(BASELINE_SLACK, line.size * BASELINE_SHARE)) flush();
      // a raised mark after a word: a footnote sign or a numbered citation
      if (
        line &&
        piece.trim() &&
        (item.h || 0) < line.size * RAISED_SIZE &&
        item.y > line.y + line.size * RAISED_LIFT &&
        /^[\d∗*†‡§¶,\s–-]+$/.test(piece)
      ) {
        marks++;
        if (item.eol) flush();
        continue;
      }
      if (piece.trim()) {
        if (!line) {
          const rel = page.h ? item.y / page.h : 0.5;
          line = { page: pageIndex, text: '', size: item.h || DEFAULT_SIZE, y: item.y, x: item.x, end: item.x, rel };
        }
        if (line.text && !/\s$/.test(line.text) && item.x - line.end > line.size * WORD_GAP) line.text += ' ';
        line.text += piece;
        line.end = item.x + (item.w || 0);
      } else if (line && piece && !/\s$/.test(line.text)) line.text += ' ';
      if (item.eol) flush();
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
const looksLikeMath = (t) => {
  const solid = t.replace(/\s/g, '');
  const letters = (solid.match(/\p{L}/gu) || []).length;
  const words = t.split(' ');
  const numbers = words.filter((w) => /^[-+−(]?[\d.,%±]+\)?$/.test(w)).length;
  const symbols = /[=<>±×÷∑∏∫≤≥≈≠∈→∂√^{}|\\]/.test(t);
  const realWord = /\p{L}{4}/u.test(t);
  return (
    (solid.length < MATH_MAX_CHARS && letters / solid.length < MATH_LETTER_SHARE && (symbols || !realWord)) ||
    (words.length >= NUMBER_ROW_MIN_WORDS && numbers / words.length >= NUMBER_ROW_SHARE)
  );
};

export { linesOf, looksLikeMath };
