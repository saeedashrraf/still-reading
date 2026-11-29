// A paragraph -> sentences: where a full stop ends a sentence and where it only ends an abbreviation.
// Also takes Markdown links down to their labels. Used by text/steps.js.

// Words that a full stop follows without ending the sentence (lower case, without the final dot): English and
// German titles, abbreviations and months.
const ABBR = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'cf',
  'no',
  'fig',
  'al',
  'approx',
  'ca',
  'inc',
  'ltd',
  'co',
  'u.s',
  'u.k',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'bzw',
  'z.b',
  'd.h',
  'u.a',
  'usw',
  'nr',
  'vgl',
  'pp',
  'vol',
  'ed',
  'eds',
]);

/**
 * The text with every Markdown link or image reduced to its label: [label](url) -> label. Emphasis marks stay;
 * the page draws them, and they are ignored when counting words.
 * @param {string} s
 * @returns {string}
 */
const stripLinks = (s) => s.replace(/!?\[([^\]]*)\]\((?:[^()\s]+)(?:\s+"[^"]*")?\)/g, '$1');

/**
 * A paragraph cut into sentences. A sentence ends at . ! ? or … (and any closing quotes, brackets or emphasis
 * marks) followed by a space and a capital letter or digit; not after an abbreviation, an initial, or a numbered
 * "3. 5".
 * @param {string} paragraph
 * @returns {string[]}
 */
function splitSentences(paragraph) {
  const out = [];
  const ending = /([.!?…]+)(["'”’»)\]*_`]*)\s+(?=["'“‘«(\[*_`]*[\p{Lu}\p{N}])/gu;
  let start = 0;
  let found;
  while ((found = ending.exec(paragraph)) !== null) {
    const before = paragraph.slice(start, found.index);
    if (found[1] === '.') {
      const last = (before.match(/([\p{L}.]+)$/u) || ['', ''])[1].toLowerCase();
      if (ABBR.has(last) || /^\p{L}$/u.test(last)) continue; // "Dr." / "J." do not end a sentence
      // "3. 5": a short number, a full stop and another number is a numbered point or a decimal, not an end
      const after = paragraph.slice(found.index + 1);
      if (/\d$/.test(before) && /^\s+\d/.test(after) && before.length - before.lastIndexOf(' ') <= 3) continue;
    }
    const end = found.index + found[0].length;
    out.push(paragraph.slice(start, end).trim());
    start = end;
  }
  const rest = paragraph.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export { stripLinks, splitSentences };
