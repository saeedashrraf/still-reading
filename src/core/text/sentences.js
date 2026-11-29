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
 * @param {string} par
 * @returns {string[]}
 */
function splitSentences(par) {
  const out = [];
  const re = /([.!?…]+)(["'”’»)\]*_`]*)\s+(?=["'“‘«(\[*_`]*[\p{Lu}\p{N}])/gu;
  let start = 0;
  let m;
  while ((m = re.exec(par)) !== null) {
    const before = par.slice(start, m.index);
    if (m[1] === '.') {
      const last = (before.match(/([\p{L}.]+)$/u) || ['', ''])[1].toLowerCase();
      if (ABBR.has(last) || /^\p{L}$/u.test(last)) continue; // "Dr." / "J." do not end a sentence
      if (/\d$/.test(before) && /^\s+\d/.test(par.slice(m.index + 1)) && before.length - before.lastIndexOf(' ') <= 3)
        continue; // "3. 5"
    }
    const end = m.index + m[0].length;
    out.push(par.slice(start, end).trim());
    start = end;
  }
  const rest = par.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export { stripLinks, splitSentences };
