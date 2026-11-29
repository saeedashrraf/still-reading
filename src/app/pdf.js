/* A PDF: read on this page with the PDF library (loaded only when needed), turned into sections, and opened
 * in the reader a section or the whole paper at a time. initPdf is called by main.js. */
import { app } from './state.js';
import { $, core, DEFAULTS, esc, plural } from './util.js';
import { loadStore } from './store.js';
import { show } from './views.js';
import { startSession } from './session.js';

/* ---------- a PDF: read on this page, turned into sections, opened in the reader ---------- */
let pdfLib = null;
const MAX_PAGES = 150;
async function loadPdfLib() {
  if (!pdfLib) {
    pdfLib = await import(new URL('pdf.min.mjs', document.baseURI).href);
    pdfLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href;
  }
  return pdfLib;
}
async function openPdf(file) {
  const msg = $('paste-msg');
  msg.textContent = 'Opening the PDF.';
  try {
    const lib = await loadPdfLib();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const n = Math.min(doc.numPages, MAX_PAGES);
    const pages = [];
    for (let i = 1; i <= n; i++) {
      msg.textContent = `Reading page ${i} of ${n}.`;
      const pg = await doc.getPage(i);
      const vp = pg.getViewport({ scale: 1 });
      const tc = await pg.getTextContent();
      pages.push({
        w: vp.width,
        h: vp.height,
        items: tc.items
          .filter((it) => it.transform && Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01) // sideways text is a margin stamp
          .map((it) => ({
            s: it.str,
            x: it.transform[4],
            y: it.transform[5],
            h: it.height,
            w: it.width,
            eol: it.hasEOL,
          })),
      });
    }
    app.paper = { name: file.name.replace(/\.pdf$/i, ''), pages, total: doc.numPages, read: new Set(), data: null };
    if (!buildPaper()) {
      app.paper = null;
      msg.textContent = 'There is no text in this PDF. It is probably a scan, and a scan cannot be read here.';
      return;
    }
    msg.textContent = '';
    show('paper');
  } catch (err) {
    app.paper = null;
    msg.textContent =
      err && err.name === 'PasswordException'
        ? 'This PDF is locked with a password, so it cannot be read here.'
        : 'That file could not be read as a PDF.';
  }
}
function buildPaper() {
  app.paper.data = core.paperFromPages(app.paper.pages, { citations: $('paper-cites').checked });
  if (app.paper.data.stats.chars < 200 || !app.paper.data.sections.length) return false;
  renderPaper();
  return true;
}
function renderPaper() {
  const d = app.paper.data;
  const st = d.stats;
  $('paper-title').textContent = d.title || app.paper.name;
  const parts = [`${app.paper.total} ${plural(app.paper.total, 'page', 'pages')}.`];
  if (app.paper.total > MAX_PAGES) parts.push(`Only the first ${MAX_PAGES} were read.`);
  if (st.refs) parts.push('The reference list is left out.');
  if (st.dropped)
    parts.push(
      `${st.dropped} ${plural(st.dropped, 'line that looked like an equation or a table row is', 'lines that looked like equations or table rows are')} left out, and [equation] marks a gap inside a sentence.`,
    );
  if (st.notes)
    parts.push(
      `${st.notes} ${plural(st.notes, 'line', 'lines')} of small print, such as footnotes, ${plural(st.notes, 'is', 'are')} left out.`,
    );
  if (st.cites) parts.push(`${st.cites} citation ${plural(st.cites, 'mark', 'marks')} removed.`);
  parts.push(
    'Figures are not shown, only their captions. All of this is worked out from the layout, so check anything that matters against the PDF.',
  );
  $('paper-stats').textContent = parts.join(' ');
  const store = loadStore();
  const mu = store.pace && Number.isFinite(store.pace.mu) ? store.pace.mu : DEFAULTS.priorMu;
  let h = '';
  let total = 0;
  d.sections.forEach((sc, k) => {
    const secs = core.expectedSeconds(core.segment(sc.text), mu);
    total += secs;
    h += `<li><button type="button" data-sec="${k}" class="${sc.level === 2 ? 'sub ' : ''}${app.paper.read.has(k) ? 'is-done' : ''}"><span>${esc(sc.title || 'Untitled part')}</span><span>${app.paper.read.has(k) ? 'read, ' : ''}${core.fmtClock(secs)}</span></button></li>`;
  });
  $('paper-sections').innerHTML = h;
  $('paper-all').textContent = `Read the whole paper, about ${core.fmtClock(total)}`;
  $('paper-msg').textContent = '';
}
function startPaper(k) {
  const d = app.paper.data;
  const text = k === null ? core.paperText(d.sections) : d.sections[k].text;
  const title = k === null ? d.title || app.paper.name : d.sections[k].title || d.title || app.paper.name;
  app.paperPart = k;
  const r = startSession(text, title, $('ask-toggle').checked, 'paper');
  if (r.error !== undefined) $('paper-msg').textContent = 'There is nothing to read in that part.';
}

export function initPdf() {
  $('pdf-file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) openPdf(f);
  });
  $('pdf-file-home').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) {
      show('paste');
      openPdf(f);
    }
  });
  $('paper-cites').addEventListener('change', () => {
    if (app.paper) buildPaper();
  });
  $('paper-all').addEventListener('click', () => startPaper(null));
  $('paper-sections').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (b) startPaper(Number(b.dataset.sec));
  });
  $('paper-back').addEventListener('click', () => {
    $('paste-msg').textContent = '';
    show('paste');
  });
  $('res-paper').addEventListener('click', () => {
    renderPaper();
    show('paper');
  });
}
