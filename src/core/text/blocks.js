// Text -> blocks: plain text or Markdown cut into paragraphs, headings, list items, code blocks and tables.
// The first stage of turning a text into chunks; used by text/steps.js and by the programs (parseBlocks,
// splitParagraphs) through index.js. Plain text has no marks, so line lengths and short lines are read for hints.

/**
 * @typedef {object} Block one block of a text
 * @property {'p' | 'h' | 'li' | 'code' | 'table'} type paragraph, heading, list item, code block or table
 * @property {string} text its text (a table: its rows, one per line)
 * @property {number} [level] a heading's level, 1 to 6
 * @property {string} [marker] a list item's marker: "1." for a numbered one, "•" for any other
 * @property {number[]} [chunks] the chunks made from it, once parse() has run (text/steps.js)
 */

// A hard-wrapped line, in characters: long enough to have been wrapped, short enough to be one line of a narrow
// column. When at least WRAPPED_SHARE of a run's lines (all but its last) look like this and end mid-sentence,
// the run is one paragraph.
const WRAPPED_MIN = 40;
const WRAPPED_MAX = 100;
const WRAPPED_SHARE = 0.5;
// A plain-text heading: at most this many characters and words, standing just before a paragraph of at least
// HEADING_BEFORE characters, as headings do.
const HEADING_MAX_CHARS = 64;
const HEADING_MAX_WORDS = 9;
const HEADING_BEFORE = 120;

// a line with its runs of spaces and tabs as one space, trimmed
const tidy = (l) => l.replace(/[ \t ]+/g, ' ').trim();

// A run of consecutive lines is either hard-wrapped prose or several one-line paragraphs.
function joinLines(run) {
  if (run.length === 1) return [run[0]];
  const body = run.slice(0, -1);
  const looksWrapped = (l) => l.length >= WRAPPED_MIN && l.length <= WRAPPED_MAX && !/[.!?:"”’')\]]$/.test(l);
  const wrapped = body.filter(looksWrapped).length;
  return wrapped >= body.length * WRAPPED_SHARE ? [run.join(' ')] : run.slice();
}

// A list item ("- ", "* ", "1. ", "2) "), a Markdown heading, and the start or end of a fenced code block.
const RE_ITEM = /^([-*•+]|\d{1,3}[.)])\s+(.*)$/;
const RE_HEAD = /^(#{1,6})\s+(.*?)\s*#*$/;
const RE_FENCE = /^\s*(```|~~~)/;

/**
 * Plain text or Markdown cut into blocks. Rules (---) and the ">" of quotes are dropped; a list item's following
 * lines join it; in plain text a short line with no full stop just before a long paragraph becomes a heading.
 * @param {string} text
 * @returns {Block[]}
 */
function parseBlocks(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  const flush = () => {
    if (!para.length) return;
    for (const p of joinLines(para)) blocks.push({ type: 'p', text: p });
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = tidy(raw);
    const fence = raw.match(RE_FENCE);
    if (fence) {
      flush();
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) {
        body.push(lines[i]);
        i++;
      }
      i++;
      if (body.join('').trim()) blocks.push({ type: 'code', text: body.join('\n') });
      continue;
    }
    if (!line) {
      flush();
      i++;
      continue;
    }
    let match;
    if ((match = line.match(RE_HEAD))) {
      flush();
      blocks.push({ type: 'h', level: match[1].length, text: match[2] });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flush();
      i++;
      continue;
    }
    // a table: a row in pipes, then a row of dashes under it
    if (
      /^\|.*\|$/.test(line) &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|?$/.test(tidy(lines[i + 1])) &&
      lines[i + 1].includes('-')
    ) {
      flush();
      const rows = [];
      while (i < lines.length && tidy(lines[i]).startsWith('|')) {
        rows.push(tidy(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', text: rows.join('\n') });
      continue;
    }
    if ((match = line.match(RE_ITEM))) {
      flush();
      let itemText = match[2];
      const marker = /^\d/.test(match[1]) ? match[1].replace(')', '.') : '•';
      i++;
      while (i < lines.length) {
        const next = tidy(lines[i]);
        if (!next || RE_ITEM.test(next) || RE_HEAD.test(next) || RE_FENCE.test(lines[i])) break;
        itemText += ' ' + next;
        i++;
      }
      blocks.push({ type: 'li', marker, text: itemText });
      continue;
    }
    para.push(line.replace(/^>\s?/, ''));
    i++;
  }
  flush();
  // Plain text has no heading marks: a short line standing alone, with no full stop, just before a real
  // paragraph, is one.
  for (let k = 0; k + 1 < blocks.length; k++) {
    const block = blocks[k];
    const next = blocks[k + 1];
    if (block.type !== 'p' || next.type !== 'p' || next.text.length < HEADING_BEFORE) continue;
    const words = block.text.split(/\s+/).length;
    if (
      block.text.length <= HEADING_MAX_CHARS &&
      words >= 1 &&
      words <= HEADING_MAX_WORDS &&
      /^[\p{Lu}\d]/u.test(block.text) &&
      !/[.!?,;:…]["'”’)]*$/.test(block.text) &&
      !/[.!?]\s/.test(block.text)
    )
      blocks[k] = { type: 'h', level: 2, text: block.text };
  }
  return blocks;
}

/**
 * The paragraphs and list items of a text, as their texts.
 * @param {string} text
 * @returns {string[]}
 */
function splitParagraphs(text) {
  return parseBlocks(text)
    .filter((b) => b.type === 'p' || b.type === 'li')
    .map((b) => b.text);
}

export { parseBlocks, splitParagraphs };
