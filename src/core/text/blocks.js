// Text -> blocks: plain text or Markdown cut into paragraphs, headings, list items, code blocks and tables.
// The first stage of turning a text into reading steps; used by text/steps.js and by the programs (parseBlocks,
// splitParagraphs) through index.js.

const tidy = (l) => l.replace(/[ \t ]+/g, ' ').trim();

// A run of consecutive lines is either hard-wrapped prose or several one-line paragraphs.
function joinLines(b) {
  if (b.length === 1) return [b[0]];
  const body = b.slice(0, -1);
  const wrapped = body.filter((l) => l.length >= 40 && l.length <= 100 && !/[.!?:"”’')\]]$/.test(l)).length;
  return wrapped >= body.length * 0.5 ? [b.join(' ')] : b.slice();
}

const RE_ITEM = /^([-*•+]|\d{1,3}[.)])\s+(.*)$/;
const RE_HEAD = /^(#{1,6})\s+(.*?)\s*#*$/;
const RE_FENCE = /^\s*(```|~~~)/;

/** Plain text or Markdown -> blocks: p (paragraph), h (heading), li (list item), code, table. */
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
    let m;
    if ((m = line.match(RE_HEAD))) {
      flush();
      blocks.push({ type: 'h', level: m[1].length, text: m[2] });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flush();
      i++;
      continue;
    }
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
    if ((m = line.match(RE_ITEM))) {
      flush();
      let t = m[2];
      const marker = /^\d/.test(m[1]) ? m[1].replace(')', '.') : '•';
      i++;
      while (i < lines.length) {
        const nx = tidy(lines[i]);
        if (!nx || RE_ITEM.test(nx) || RE_HEAD.test(nx) || RE_FENCE.test(lines[i])) break;
        t += ' ' + nx;
        i++;
      }
      blocks.push({ type: 'li', marker, text: t });
      continue;
    }
    para.push(line.replace(/^>\s?/, ''));
    i++;
  }
  flush();
  // Plain text has no heading marks.
  // A short line standing alone, with no full stop, just before a real paragraph, is one.
  for (let k = 0; k + 1 < blocks.length; k++) {
    const b = blocks[k];
    const nx = blocks[k + 1];
    if (b.type !== 'p' || nx.type !== 'p' || nx.text.length < 120) continue;
    const words = b.text.split(/\s+/).length;
    if (
      b.text.length <= 64 &&
      words >= 1 &&
      words <= 9 &&
      /^[\p{Lu}\d]/u.test(b.text) &&
      !/[.!?,;:…]["'”’)]*$/.test(b.text) &&
      !/[.!?]\s/.test(b.text)
    )
      blocks[k] = { type: 'h', level: 2, text: b.text };
  }
  return blocks;
}

function splitParagraphs(text) {
  return parseBlocks(text)
    .filter((b) => b.type === 'p' || b.type === 'li')
    .map((b) => b.text);
}

export { parseBlocks, splitParagraphs };
