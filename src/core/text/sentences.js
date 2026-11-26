// A paragraph -> sentences: where a full stop ends a sentence and where it only ends an abbreviation.
// Also takes Markdown links down to their labels. Used by text/steps.js.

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

// [label](url) -> label. Emphasis marks stay; the page draws them and they are ignored when counting words.
const stripLinks = (s) => s.replace(/!?\[([^\]]*)\]\((?:[^()\s]+)(?:\s+"[^"]*")?\)/g, '$1');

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
