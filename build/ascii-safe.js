// Rewrites a script so that it holds only plain ASCII characters, without changing what it does. Used by
// build/build.mjs on both userscripts. Why: the source has characters that are invisible or easy to damage on the
// way to a userscript manager (a soft hyphen as the whole of a regular expression, zero-width spaces, curly quotes).
// If a download, a copy and paste or a manager drops or re-encodes one of them, the script no longer parses.
// Written as \uXXXX they survive anything. Comments are not escaped but simplified (see PLAIN), as nobody runs them.
const acorn = require('./tools.js').acorn(); // throws, naming where it looked, if acorn is missing

// The nearest plain character for what may appear in comments and spacing; anything else there becomes '?'.
const PLAIN = {
  '—': '-',
  '–': '-',
  '−': '-',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '·': '-',
  '×': 'x',
  '¶': 'par.',
  '→': '->',
  ' ': ' ',
  '≤': '<=',
  '≥': '>=',
};
// One UTF-16 code unit as a \uXXXX escape.
const hex4 = (n) => '\\u' + n.toString(16).toUpperCase().padStart(4, '0');

/**
 * One string, template or regular-expression token, with every non-ASCII character written as an escape.
 * @param {string} text the token's source text, quotes or slashes included
 * @param {boolean} unicodeRegex whether it is a regular expression with the u or v flag, where a character
 *   beyond U+FFFF must be written \u{...} rather than as two halves
 * @returns {string}
 */
function escapeToken(text, unicodeRegex) {
  let out = '';
  const chars = Array.from(text); // by code point
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k],
      cp = ch.codePointAt(0);
    if (ch === '\\' && k + 1 < chars.length) {
      const next = chars[k + 1];
      // "\’" means "’": drop the backslash, and the character is escaped on the next turn
      if (next.codePointAt(0) > 126) continue;
      out += ch + next;
      k++;
      continue;
    }
    if (cp <= 126 && (cp >= 32 || cp === 10 || cp === 9 || cp === 13)) {
      out += ch;
      continue;
    }
    if (cp > 0xffff)
      out += unicodeRegex
        ? '\\u{' + cp.toString(16).toUpperCase() + '}'
        : hex4(ch.charCodeAt(0)) + hex4(ch.charCodeAt(1));
    else out += hex4(cp);
  }
  return out;
}

/**
 * The script with only plain ASCII in it, doing exactly what it did. Throws when that cannot be done safely:
 * non-ASCII in a name or other code, or in a tagged template, where an escape would change the text.
 * @param {string} code the bundled script
 * @returns {string}
 */
function asciiSafe(code) {
  const tokens = [];
  for (const t of acorn.tokenizer(code, { ecmaVersion: 'latest', allowHashBang: true })) tokens.push(t);
  let out = '',
    at = 0;
  // the text between tokens: comments and spacing
  const between = (s) => s.replace(/[^\x09\x0A\x0D\x20-\x7E]/gu, (ch) => (ch in PLAIN ? PLAIN[ch] : '?'));
  tokens.forEach((t, k) => {
    out += between(code.slice(at, t.start));
    const text = code.slice(t.start, t.end);
    const label = t.type.label;
    if (label === 'string' || label === 'regexp' || label === 'template') {
      if (label === 'template' && /[^\x00-\x7E]/.test(text)) {
        // in a tagged template (String.raw`…`) an escape would not be read back as the character
        let j = k - 1;
        while (j >= 0 && tokens[j].type.label !== '`') j--;
        const tag = j > 0 ? tokens[j - 1] : null;
        if (tag && (tag.type.label === 'name' || tag.type.label === ')' || tag.type.label === ']')) {
          // only the first piece after a tag's backtick can be reached this way; nested ones are checked by the
          // caller's test
          const inside = tokens.slice(j + 1, k).every((x) => x.type.label !== '`');
          if (inside)
            throw new Error('ascii-safe: a tagged template holds non-ASCII text near "' + text.slice(0, 40) + '"');
        }
      }
      out += escapeToken(text, label === 'regexp' && /u|v/.test(t.value.flags));
    } else if (/[^\x00-\x7E]/.test(text))
      throw new Error('ascii-safe: non-ASCII outside a string, template, regular expression or comment: ' + text);
    else out += text;
    at = t.end;
  });
  out += between(code.slice(at));
  if (/[^\x09\x0A\x0D\x20-\x7E]/.test(out)) throw new Error('ascii-safe: something non-ASCII is left');
  return out;
}
module.exports = { asciiSafe };
