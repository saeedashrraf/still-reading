// A research paper from the text of a PDF: title, sections and paragraphs, with running heads, footnotes,
// equations and citation marks left out. Used by the Claude version when a PDF is opened; the article
// userscript has no use for it, so build/build.mjs swaps this module for paper-stub.js there. Every threshold here
// is a rule of thumb about how papers are laid out, checked on the stand-in papers of test/fixtures/paper by
// test/app/pdf. It reports what it left out, so the reader can be told.

import { stripCitations } from './citations.js';
import { median } from './math.js';
import { linesOf, looksLikeMath } from './paper-lines.js';

// Section headings papers use, and the headings of the reference list (where reading stops).
const PAPER_HEADS =
  /^(abstract|summary|introduction|related work|background|preliminaries|methods?|methodology|materials and methods|experiments?|experimental setup|evaluation|results|results and discussion|discussion|general discussion|limitations|conclusions?|future work|acknowledge?ments?|references|bibliography|works cited|literature cited|appendix(?: [a-z])?|supplementary material)$/i;
const PAPER_REFS =
  /^(?:(?:\d{1,2}|[ivx]{1,4})\.?\s+)?(references|bibliography|works cited|literature cited|references and notes)$/i;
// "3.2 Model": a numbered heading. A caption: "Figure 3." or "Table 2:". A line that ends a sentence.
const NUMBERED_HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+(\p{Lu}[^.!?]{1,78})$/u;
const CAPTION = /^(fig(?:ure)?\.?|table|tab\.|algorithm|listing)\s*\d+\s*[.:|]/i;
const SENT_END = /[.!?:]["'”’)\]]*$/;

// Layout thresholds. Sizes are type sizes in points; "x body" is a multiple of the body type size; widths are
// shares of a full line; heights on the page are shares of the page's height, from the bottom.
const BODY_SIZE_SLACK = 0.6; // points either side of the body size that still count as body type
const FULL_LINE_MIN_CHARS = 30; // a body line longer than this is used to measure the full width
const DEFAULT_FULL_WIDTH = 200; // points, when no full line is found
const EDGE_TOP = 0.86; // above this or below EDGE_BOTTOM: a running head or foot, if it repeats
const EDGE_BOTTOM = 0.13;
const PAGE_NO_TOP = 0.85; // a bare number above this or below PAGE_NO_BOTTOM is a page number
const PAGE_NO_BOTTOM = 0.2;
const REPEAT_PAGES = 3; // pages a running head must appear on (or all pages, for shorter papers; at least 2)
const TITLE_SIZE = 1.25; // x body: the title's type is at least this large
const TITLE_SIZE_SLACK = 0.6; // points under the largest size that still belong to the title
const TITLE_MAX_LINES = 4;
const NAMED_HEAD_MAX_WORDS = 6; // "Results and discussion" with a number before it
const HEAD_MAX_WORDS = 12;
const HEAD_MAX_CHARS = 90;
const NUMBERED_HEAD_SIZE = 1.05; // x body: a numbered heading is a little larger than body type,
const NUMBERED_HEAD_WIDTH = 0.8; // or shorter than this share of a full line
const HEAD_SIZE = 1.12; // x body: an unnumbered heading is clearly larger than body type
const TOP_HEAD_SIZE = 1.3; // x body: from this size a heading is a top-level one
const CAPTION_GAP = 1.7; // type sizes: a caption's next line follows at most this far below
const CAPTION_SIZE_SLACK = 0.4; // points: in the same type size
const CAPTION_INDENT = 0.6; // type sizes: after a full stop, only a line starting this close continues it
const SMALL_PRINT = 0.84; // x body: type this small or smaller is a footnote or other small print
const TABLE_HEAD_MAX_WORDS = 8; // a short line before a row of numbers is the table's header row
const SHORT_LINE = 0.86; // a line shorter than this share of a full line ends its paragraph
const SAME_COLUMN = 0.5; // the next line starts within this share of a full line: the same column
const INDENT_MIN = 0.5; // type sizes: an indent from this to INDENT_MAX starts a new paragraph
const INDENT_MAX = 4;
const PARA_GAP = 2.1; // type sizes: a gap this deep between lines starts a new paragraph

/**
 * A paper's title and sections from the text of its pages.
 * @param {Array<import('./paper-lines.js').PdfPage>} pages
 * @param {{ citations?: boolean }} [opts] citations: false keeps the citation marks in the text
 * @returns {{ title: string, sections: Array<{ title: string, name: string, parent: string, level: number,
 *   text: string }>, stats: { pages: number, refs: boolean, dropped: number, notes: number, cites: number,
 *   chars: number } }} a section's title includes its parent's ("Methods: Model"), its name does not; stats say
 *   what was left out: refs (a reference list was found and skipped), dropped (equation and table lines), notes
 *   (small print), cites (citation marks), and chars (the characters read from the PDF)
 */
function paperFromPages(pages, opts) {
  const options = Object.assign({ citations: true }, opts);
  // 1. lines
  const { lines, marks } = linesOf(pages);
  const stats = { pages: pages.length, refs: false, dropped: 0, notes: 0, cites: marks, chars: 0 };
  if (!lines.length) return { title: '', sections: [], stats };
  stats.chars = lines.reduce((a, l) => a + l.text.length, 0);

  // 2. the size of body type, and the usual width of a full line
  const bySize = new Map();
  for (const l of lines) {
    const size = Math.round(l.size * 2) / 2; // to the half point
    bySize.set(size, (bySize.get(size) || 0) + l.text.length);
  }
  const body = Array.from(bySize.entries()).sort((a, b) => b[1] - a[1])[0][0];
  const isFull = (l) => Math.abs(l.size - body) < BODY_SIZE_SLACK && l.text.length > FULL_LINE_MIN_CHARS;
  const fullWidth = median(lines.filter(isFull).map((l) => l.end - l.x)) || DEFAULT_FULL_WIDTH;

  // 3. running heads, feet and page numbers: the same thing near an edge on several pages, or a bare number
  const edge = (l) => l.rel > EDGE_TOP || l.rel < EDGE_BOTTOM;
  const edgeKey = (l) => l.text.replace(/\d+/g, '#').toLowerCase();
  const seen = new Map();
  for (const l of lines)
    if (edge(l)) {
      const key = edgeKey(l);
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key).add(l.page);
    }
  const nearEnd = (l) => l.rel > PAGE_NO_TOP || l.rel < PAGE_NO_BOTTOM;
  const pageNo = (l) => nearEnd(l) && /^(page\s+)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(l.text);
  const repeatPages = Math.min(REPEAT_PAGES, Math.max(2, pages.length));
  const repeated = (l) => pageNo(l) || (edge(l) && seen.get(edgeKey(l)).size >= repeatPages);

  // 4. the title: the largest type on the first page
  const first = lines.filter((l) => l.page === 0 && !repeated(l));
  const maxSize = first.reduce((a, l) => Math.max(a, l.size), 0);
  const titleLines =
    maxSize >= body * TITLE_SIZE
      ? first.filter((l) => l.size >= maxSize - TITLE_SIZE_SLACK).slice(0, TITLE_MAX_LINES)
      : [];
  const title = titleLines.map((l) => l.text).join(' ');
  const titleSet = new Set(titleLines);

  // A line's heading, { title, level }, or null: a known section name, a numbered heading set apart by size or a
  // short line, or a short line in larger type that does not end like a sentence.
  const headingOf = (line) => {
    const text = line.text;
    const words = text.split(' ').length;
    if (CAPTION.test(text)) return null;
    const bare = text.replace(/^(?:\d{1,2}(?:\.\d{1,2}){0,2}|[IVX]{1,4})\.?\s+/, '');
    if (PAPER_HEADS.test(bare) && words <= NAMED_HEAD_MAX_WORDS) {
      return { title: bare, level: /^\d{1,2}\.\d/.test(text) ? 2 : 1 };
    }
    const numbered = NUMBERED_HEAD.exec(text);
    const setApart = line.size >= body * NUMBERED_HEAD_SIZE || line.end - line.x < fullWidth * NUMBERED_HEAD_WIDTH;
    if (numbered && words <= HEAD_MAX_WORDS && setApart)
      return { title: numbered[2].trim(), level: numbered[1].includes('.') ? 2 : 1 };
    const large = line.size >= body * HEAD_SIZE && words <= HEAD_MAX_WORDS && text.length <= HEAD_MAX_CHARS;
    if (large && SENT_END.test(text.replace(/:$/, '.'))) return null;
    if (large && /\p{L}{3}/u.test(text)) return { title: text, level: line.size >= body * TOP_HEAD_SIZE ? 1 : 2 };
    return null;
  };

  // 5. walk the lines: sections, paragraphs, and what is left out
  const sections = [];
  let parent = '';
  let current = { title: '', level: 1, paras: [] }; // the section being collected
  let para = null; // { text, last }
  let caption = null; // a caption being collected: { text, last, size }
  let held = []; // captions that fell in the middle of a paragraph: they go after it
  let started = false; // false until the first heading: before it sit authors and addresses
  const endCaption = () => {
    if (caption) {
      if (para) held.push(caption.text);
      else current.paras.push(caption.text);
    }
    caption = null;
  };
  const endPara = () => {
    endCaption();
    if (para && para.text.trim()) current.paras.push(para.text.trim());
    para = null;
    for (const c of held) current.paras.push(c);
    held = [];
  };
  const endSection = () => {
    endPara();
    if (current.paras.length) sections.push(current);
  };
  // adds a line to a paragraph or caption
  const join = (into, line) => {
    if (/\p{Ll}-$/u.test(into.text) && /^\p{Ll}/u.test(line.text))
      into.text = into.text.slice(0, -1) + line.text; // a word broken across lines
    else into.text += ' ' + line.text;
    into.last = line;
  };
  const frontMatter = lines.some((l) => l.page <= 1 && !titleSet.has(l) && headingOf(l));
  const live = lines.filter((l) => !repeated(l) && !titleSet.has(l));
  for (let i = 0; i < live.length; i++) {
    const line = live[i];
    const inline = /^abstract\s*[.:—–-]+\s*(\S.*)$/i.exec(line.text);
    if (inline && line.page === 0) {
      endSection();
      started = true;
      parent = '';
      current = { title: 'Abstract', level: 1, paras: [] };
      para = { text: inline[1], last: line };
      continue;
    }
    const heading = headingOf(line);
    if (heading) {
      const refs = /^(references|bibliography|works cited|literature cited)$/i;
      if (PAPER_REFS.test(line.text) || refs.test(heading.title)) {
        stats.refs = true;
        break;
      }
      endSection();
      started = true;
      if (heading.level === 1) parent = heading.title;
      current = {
        title: heading.level === 2 && parent ? parent + ': ' + heading.title : heading.title,
        name: heading.title,
        parent: heading.level === 2 ? parent : '',
        level: heading.level,
        paras: [],
      };
      continue;
    }
    if (!started && frontMatter) continue; // authors, addresses, dates
    if (CAPTION.test(line.text)) {
      endCaption();
      caption = { text: line.text, last: line, size: line.size };
      continue;
    }
    if (caption) {
      const below =
        line.page === caption.last.page &&
        caption.last.y - line.y > 0 &&
        caption.last.y - line.y < line.size * CAPTION_GAP &&
        Math.abs(line.size - caption.size) < CAPTION_SIZE_SLACK;
      if (below && (!SENT_END.test(caption.text) || Math.abs(line.x - caption.last.x) < line.size * CAPTION_INDENT)) {
        join(caption, line);
        continue;
      }
      endCaption();
    }
    // footnotes and other small print
    if (line.size <= body * SMALL_PRINT) {
      stats.notes++;
      continue;
    }
    // an equation, or a row of a table
    const open = para && !SENT_END.test(para.text);
    if (looksLikeMath(line.text)) {
      stats.dropped++;
      if (open && !/\[equation\]$/.test(para.text)) para.text += ' [equation]';
      continue;
    }
    // the header row of a table
    const next = live[i + 1];
    const shortLine = line.text.split(' ').length <= TABLE_HEAD_MAX_WORDS;
    if (!open && next && looksLikeMath(next.text) && !SENT_END.test(line.text) && shortLine) {
      stats.dropped++;
      continue;
    }
    // does this line start a new paragraph?
    let fresh = !para;
    if (para) {
      const prev = para.last;
      const ended = SENT_END.test(para.text);
      const short = prev.end - prev.x < fullWidth * SHORT_LINE;
      const indent = line.x - prev.x;
      const sameCol = line.page === prev.page && Math.abs(indent) < fullWidth * SAME_COLUMN && line.y < prev.y;
      if (ended && short) fresh = true;
      else if (ended && sameCol && indent > line.size * INDENT_MIN && indent < line.size * INDENT_MAX) fresh = true;
      else if (ended && sameCol && prev.y - line.y > line.size * PARA_GAP) fresh = true;
    }
    if (fresh) {
      endPara();
      para = { text: line.text, last: line };
    } else join(para, line);
  }
  endSection();

  // 6. tidy: citation marks out, empty sections out
  const out = [];
  for (const section of sections) {
    const paras = section.paras
      .map((t) => {
        if (!options.citations) return t;
        const stripped = stripCitations(t);
        stats.cites += stripped.n;
        return stripped.text;
      })
      .filter((t) => t.length > 1);
    if (paras.length)
      out.push({
        title: section.title || (out.length ? '' : 'Opening'),
        name: section.name || section.title || '',
        parent: section.parent || '',
        level: section.level,
        text: paras.join('\n\n'),
      });
  }
  return { title, sections: out, stats };
}
/**
 * The sections of a paper as one Markdown text the reader can open, with their headings. Sections under a shared
 * heading keep it: "## Methods" once, then "### Participants", "### Model".
 * @param {Array<{ title: string, name?: string, parent?: string, level: number, text: string }>} sections as
 *   paperFromPages() gives them
 * @returns {string}
 */
function paperText(sections) {
  let open = '';
  return sections
    .map((section) => {
      let head = '';
      if (section.level === 2 && section.parent) {
        if (section.parent !== open) head += '## ' + section.parent + '\n\n';
        head += '### ' + (section.name || section.title) + '\n\n';
        open = section.parent;
      } else {
        if (section.title) head = '## ' + section.title + '\n\n';
        open = section.level === 1 ? section.title : open;
      }
      return head + section.text;
    })
    .join('\n\n');
}

export { paperFromPages, paperText, stripCitations };
