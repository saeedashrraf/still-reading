// A research paper from the text of a PDF: title, sections and paragraphs, with running heads, footnotes,
// equations and citation marks left out. Used by the Claude version when a PDF is opened. The article
// userscript has no use for it: build/build.mjs swaps this module for paper-stub.js there.

import { stripCitations } from './citations.js';
import { median } from './math.js';

/* ------------------------------------------------------------------ *
 * A research paper from the text of a PDF.
 * pages: [{ w, h, items: [{ s, x, y, h, w, eol }] }] in the order the PDF stores its text
 * (x, y in points from the bottom left; h is the type size). Everything here is a rule of thumb
 * about how papers are laid out. It reports what it left out, so the reader can be told.
 * ------------------------------------------------------------------ */
const PAPER_HEADS =
  /^(abstract|summary|introduction|related work|background|preliminaries|methods?|methodology|materials and methods|experiments?|experimental setup|evaluation|results|results and discussion|discussion|general discussion|limitations|conclusions?|future work|acknowledge?ments?|references|bibliography|works cited|literature cited|appendix(?: [a-z])?|supplementary material)$/i;
const PAPER_REFS =
  /^(?:(?:\d{1,2}|[ivx]{1,4})\.?\s+)?(references|bibliography|works cited|literature cited|references and notes)$/i;
const NUMBERED_HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+(\p{Lu}[^.!?]{1,78})$/u;
const CAPTION = /^(fig(?:ure)?\.?|table|tab\.|algorithm|listing)\s*\d+\s*[.:|]/i;
const SENT_END = /[.!?:]["'”’)\]]*$/;

function paperFromPages(pages, opts) {
  const o = Object.assign({ citations: true }, opts);
  // 1. lines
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
        .replace(/­/g, '');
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
  const stats = { pages: pages.length, refs: false, dropped: 0, notes: 0, cites: marks, chars: 0 };
  if (!lines.length) return { title: '', sections: [], stats };
  stats.chars = lines.reduce((a, l) => a + l.text.length, 0);

  // 2. the size of body type, and the usual width of a full line
  const bySize = new Map();
  for (const l of lines) {
    const k = Math.round(l.size * 2) / 2;
    bySize.set(k, (bySize.get(k) || 0) + l.text.length);
  }
  const body = Array.from(bySize.entries()).sort((a, b) => b[1] - a[1])[0][0];
  const fullWidth =
    median(lines.filter((l) => Math.abs(l.size - body) < 0.6 && l.text.length > 30).map((l) => l.end - l.x)) || 200;

  // 3. running heads, feet and page numbers: the same thing near an edge on several pages, or a bare number
  const edge = (l) => l.rel > 0.86 || l.rel < 0.13;
  const edgeKey = (l) => l.text.replace(/\d+/g, '#').toLowerCase();
  const seen = new Map();
  for (const l of lines)
    if (edge(l)) {
      const k = edgeKey(l);
      if (!seen.has(k)) seen.set(k, new Set());
      seen.get(k).add(l.page);
    }
  const pageNo = (l) => (l.rel > 0.85 || l.rel < 0.2) && /^(page\s+)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(l.text);
  const repeated = (l) => pageNo(l) || (edge(l) && seen.get(edgeKey(l)).size >= Math.min(3, Math.max(2, pages.length)));

  // 4. the title: the largest type on the first page
  const first = lines.filter((l) => l.page === 0 && !repeated(l));
  const maxSize = first.reduce((a, l) => Math.max(a, l.size), 0);
  const titleLines = maxSize >= body * 1.25 ? first.filter((l) => l.size >= maxSize - 0.6).slice(0, 4) : [];
  const title = titleLines.map((l) => l.text).join(' ');
  const titleSet = new Set(titleLines);

  const headingOf = (l) => {
    const t = l.text;
    const words = t.split(' ').length;
    if (CAPTION.test(t)) return null;
    const bare = t.replace(/^(?:\d{1,2}(?:\.\d{1,2}){0,2}|[IVX]{1,4})\.?\s+/, '');
    if (PAPER_HEADS.test(bare) && words <= 6) return { title: bare, level: /^\d{1,2}\.\d/.test(t) ? 2 : 1 };
    const m = NUMBERED_HEAD.exec(t);
    if (m && words <= 12 && (l.size >= body * 1.05 || l.end - l.x < fullWidth * 0.8))
      return { title: m[2].trim(), level: m[1].includes('.') ? 2 : 1 };
    if (l.size >= body * 1.12 && words <= 12 && t.length <= 90 && !SENT_END.test(t.replace(/:$/, '.')) === false)
      return null;
    if (l.size >= body * 1.12 && words <= 12 && t.length <= 90 && /\p{L}{3}/u.test(t))
      return { title: t, level: l.size >= body * 1.3 ? 1 : 2 };
    return null;
  };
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

  // 5. walk the lines: sections, paragraphs, and what is left out
  const sections = [];
  let parent = '';
  let sec = { title: '', level: 1, paras: [] };
  let para = null; // { text, last }
  let cap = null; // a caption being collected: { text, last, size }
  let held = []; // captions that fell in the middle of a paragraph: they go after it
  let started = false; // false until the first heading: before it sit authors and addresses
  const endCap = () => {
    if (cap) {
      if (para) held.push(cap.text);
      else sec.paras.push(cap.text);
    }
    cap = null;
  };
  const endPara = () => {
    endCap();
    if (para && para.text.trim()) sec.paras.push(para.text.trim());
    para = null;
    for (const c of held) sec.paras.push(c);
    held = [];
  };
  const endSec = () => {
    endPara();
    if (sec.paras.length) sections.push(sec);
  };
  const join = (acc, l) => {
    if (/\p{Ll}-$/u.test(acc.text) && /^\p{Ll}/u.test(l.text))
      acc.text = acc.text.slice(0, -1) + l.text; // a word broken across lines
    else acc.text += ' ' + l.text;
    acc.last = l;
  };
  const frontMatter = lines.some((l) => l.page <= 1 && !titleSet.has(l) && headingOf(l));
  const live = lines.filter((l) => !repeated(l) && !titleSet.has(l));
  for (let i = 0; i < live.length; i++) {
    const l = live[i];
    const inline = /^abstract\s*[.:—–-]+\s*(\S.*)$/i.exec(l.text);
    if (inline && l.page === 0) {
      endSec();
      started = true;
      parent = '';
      sec = { title: 'Abstract', level: 1, paras: [] };
      para = { text: inline[1], last: l };
      continue;
    }
    const h = headingOf(l);
    if (h) {
      if (PAPER_REFS.test(l.text) || /^(references|bibliography|works cited|literature cited)$/i.test(h.title)) {
        stats.refs = true;
        break;
      }
      endSec();
      started = true;
      if (h.level === 1) parent = h.title;
      sec = {
        title: h.level === 2 && parent ? parent + ': ' + h.title : h.title,
        name: h.title,
        parent: h.level === 2 ? parent : '',
        level: h.level,
        paras: [],
      };
      continue;
    }
    if (!started && frontMatter) continue; // authors, addresses, dates
    if (CAPTION.test(l.text)) {
      endCap();
      cap = { text: l.text, last: l, size: l.size };
      continue;
    }
    if (cap) {
      const below =
        l.page === cap.last.page &&
        cap.last.y - l.y > 0 &&
        cap.last.y - l.y < l.size * 1.7 &&
        Math.abs(l.size - cap.size) < 0.4;
      if (below && (!SENT_END.test(cap.text) || Math.abs(l.x - cap.last.x) < l.size * 0.6)) {
        join(cap, l);
        continue;
      }
      endCap();
    }
    if (l.size <= body * 0.84) {
      stats.notes++;
      continue;
    } // footnotes and other small print
    const open = para && !SENT_END.test(para.text);
    if (mathy(l.text)) {
      stats.dropped++;
      if (open && !/\[equation\]$/.test(para.text)) para.text += ' [equation]';
      continue;
    } // an equation, or a row of a table
    const next = live[i + 1];
    if (!open && next && mathy(next.text) && !SENT_END.test(l.text) && l.text.split(' ').length <= 8) {
      stats.dropped++;
      continue;
    } // the header row of a table
    // does this line start a new paragraph?
    let fresh = !para;
    if (para) {
      const p = para.last;
      const ended = SENT_END.test(para.text);
      const short = p.end - p.x < fullWidth * 0.86;
      const indent = l.x - p.x;
      const sameCol = l.page === p.page && Math.abs(indent) < fullWidth * 0.5 && l.y < p.y;
      if (ended && short) fresh = true;
      else if (ended && sameCol && indent > l.size * 0.5 && indent < l.size * 4) fresh = true;
      else if (ended && sameCol && p.y - l.y > l.size * 2.1) fresh = true;
    }
    if (fresh) {
      endPara();
      para = { text: l.text, last: l };
    } else join(para, l);
  }
  endSec();

  // 6. tidy: citation marks out, empty sections out
  const out = [];
  for (const sc of sections) {
    const paras = sc.paras
      .map((t) => {
        if (!o.citations) return t;
        const r = stripCitations(t);
        stats.cites += r.n;
        return r.text;
      })
      .filter((t) => t.length > 1);
    if (paras.length)
      out.push({
        title: sc.title || (out.length ? '' : 'Opening'),
        name: sc.name || sc.title || '',
        parent: sc.parent || '',
        level: sc.level,
        text: paras.join('\n\n'),
      });
  }
  return { title, sections: out, stats };
}
// The sections of a paper as one text the reader can open, with their headings.
// Sections under a shared heading keep it: "## Methods" once, then "### Participants", "### Model".
function paperText(sections) {
  let open = '';
  return sections
    .map((sc) => {
      let head = '';
      if (sc.level === 2 && sc.parent) {
        if (sc.parent !== open) head += '## ' + sc.parent + '\n\n';
        head += '### ' + (sc.name || sc.title) + '\n\n';
        open = sc.parent;
      } else {
        if (sc.title) head = '## ' + sc.title + '\n\n';
        open = sc.level === 1 ? sc.title : open;
      }
      return head + sc.text;
    })
    .join('\n\n');
}

export { paperFromPages, paperText, stripCitations };
