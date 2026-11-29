// The first reading of a PDF's text for paper.js: its pieces joined into lines, and the test for a line that is
// an equation or a row of a table. Only paper.js imports it, so it is left out of the article userscript with it.

function linesOf(pages) {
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
  return { lines, marks };
}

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

export { linesOf, mathy };
