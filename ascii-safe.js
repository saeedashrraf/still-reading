// Rewrites a script so that it holds only plain ASCII characters, without changing what it does.
// Why: the source has characters that are invisible or easy to damage on the way to a userscript manager (a soft hyphen
// as the whole of a regular expression, zero-width spaces, curly quotes). If a download, a copy and paste or a manager
// drops or re-encodes one of them, the script no longer parses. Written as \uXXXX they survive anything.
const acorn = (() => { for (const p of ['acorn', '/opt/npm-tools/node_modules/acorn', '/opt/node-tools/node_modules/acorn']) { try { return require(p); } catch (e) { /* try the next */ } } throw new Error('ascii-safe needs the acorn package'); })();

const PLAIN = { '—': '-', '–': '-', '−': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...', '·': '-', '×': 'x', '¶': 'par.', '→': '->', ' ': ' ', '≤': '<=', '≥': '>=' };
const hex4 = (n) => '\\u' + n.toString(16).toUpperCase().padStart(4, '0');

/** One string, template or regular-expression token, with every non-ASCII character written as an escape. */
function escapeToken(text, unicodeRegex) {
  let out = '';
  const chars = Array.from(text); // by code point
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k], cp = ch.codePointAt(0);
    if (ch === '\\' && k + 1 < chars.length) {
      const next = chars[k + 1];
      if (next.codePointAt(0) > 126) continue; // "\’" means "’": drop the backslash, and the character is escaped on the next turn
      out += ch + next; k++;
      continue;
    }
    if (cp <= 126 && (cp >= 32 || cp === 10 || cp === 9 || cp === 13)) { out += ch; continue; }
    if (cp > 0xFFFF) out += unicodeRegex ? '\\u{' + cp.toString(16).toUpperCase() + '}' : hex4(ch.charCodeAt(0)) + hex4(ch.charCodeAt(1));
    else out += hex4(cp);
  }
  return out;
}

function asciiSafe(code) {
  const tokens = [];
  for (const t of acorn.tokenizer(code, { ecmaVersion: 'latest', allowHashBang: true })) tokens.push(t);
  let out = '', at = 0;
  const between = (s) => s.replace(/[^\x09\x0A\x0D\x20-\x7E]/gu, (ch) => (ch in PLAIN ? PLAIN[ch] : '?')); // comments and spacing
  tokens.forEach((t, k) => {
    out += between(code.slice(at, t.start));
    const text = code.slice(t.start, t.end);
    const label = t.type.label;
    if (label === 'string' || label === 'regexp' || label === 'template') {
      if (label === 'template' && /[^\x00-\x7E]/.test(text)) { // in a tagged template (String.raw`…`) an escape would not be read back as the character
        let j = k - 1; while (j >= 0 && tokens[j].type.label !== '`') j--;
        const tag = j > 0 ? tokens[j - 1] : null;
        if (tag && (tag.type.label === 'name' || tag.type.label === ')' || tag.type.label === ']')) { // only the first chunk after a tag's backtick can be reached this way; nested ones are checked by the caller's test
          const inside = tokens.slice(j + 1, k).every((x) => x.type.label !== '`');
          if (inside) throw new Error('ascii-safe: a tagged template holds non-ASCII text near "' + text.slice(0, 40) + '"');
        }
      }
      out += escapeToken(text, label === 'regexp' && /u|v/.test(t.value.flags));
    } else if (/[^\x00-\x7E]/.test(text)) throw new Error('ascii-safe: non-ASCII outside a string, template, regular expression or comment: ' + text);
    else out += text;
    at = t.end;
  });
  out += between(code.slice(at));
  if (/[^\x09\x0A\x0D\x20-\x7E]/.test(out)) throw new Error('ascii-safe: something non-ASCII is left');
  return out;
}
module.exports = { asciiSafe };
