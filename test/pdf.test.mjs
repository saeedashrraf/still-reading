// Checks for opening a PDF: the layout rules on three stand-in papers, then the real page in a browser.
// The papers are typeset here (two with LaTeX, one with an office program). No published paper has been tried.
import { pagesOf } from './pdf-extract.mjs';
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const C = require('./helpers/core.js');
const { chromium } = require('../build/tools.js').playwright();
const here = path.dirname(fileURLToPath(import.meta.url));
const pdf = (n) => path.join(here, 'fixtures', 'paper', n);
let checks = 0,
  problems = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    problems++;
    console.log('  PROBLEM: ' + msg);
  }
};

console.log('Layout rules');
for (const name of ['two.pdf', 'one.pdf']) {
  const r = C.paperFromPages(await pagesOf(pdf(name)));
  const all = C.paperText(r.sections);
  const titles = r.sections.map((s) => s.title);
  check(r.title === 'Reading Pace as a Signal of Attention: A Stand-in Study', name + ': title: ' + r.title);
  check(
    titles.join(' | ') === 'Abstract | Introduction | Methods: Participants | Methods: Model | Results | Discussion',
    name + ': sections: ' + titles.join(' | '),
  );
  check(
    /^Readers often keep moving[\s\S]*without any camera\.$/.test(r.sections[0].text) && !/\n/.test(r.sections[0].text),
    name + ': the abstract should be one clean paragraph',
  );
  check(
    /reported being on task/.test(all) &&
      /closely otherwise/.test(all) &&
      /eye tracking to detect it, which/.test(all) &&
      !/re- ported|other- wise|track- ing/.test(all),
    name + ': words broken across lines should be joined',
  );
  check(
    !/Journal of Stand-in|Example and Sample|ada@example|Department of Reading|Corresponding author|words per minute over/.test(
      all,
    ),
    name + ': running heads, authors and footnotes should be left out',
  );
  check(r.stats.refs && !/Smallwood|Psychonomic|Compass/.test(all), name + ': the reference list should be left out');
  check(
    !/\[\d|\(Franklin|et al\./.test(all) &&
      /costly for comprehension\. Earlier/.test(all) &&
      /on any phone\.\n\nWe propose/.test(all) &&
      r.stats.cites >= 3,
    name + ': citation marks should be removed, leaving clean sentences: ' + r.stats.cites,
  );
  check(
    /The expected reading time is \[equation\] where α is a fixed cost/.test(all) &&
      !/Condition Mean SD|0\.11|ϵ/.test(all),
    name + ': the equation should leave a marked gap, and the table rows should go',
  );
  check(
    /\n\nTable 1: Correlation between load and time by reported state\.(\n|$)/.test(all) &&
      /\n\nFigure 1: Time per sentence against load for one reader\.(\n|$)/.test(all),
    name + ': captions should stand as their own paragraphs',
  );
  check(
    /reading speed\.\n\n/.test(all) &&
      /Its main limitation is that deliberate skimming looks the same as a lapse\./.test(all),
    name + ': a footnote mark, a page break or a figure should not break a sentence',
  );
  check(
    r.sections.find((s) => s.title === 'Introduction').text.split('\n\n').length === 2,
    name + ': the introduction should keep its two paragraphs',
  );
  const kept = C.paperFromPages(await pagesOf(pdf(name)), { citations: false });
  check(
    /\[3, 4\]/.test(C.paperText(kept.sections)) &&
      /\(Franklin et al\., 2011; Mills and D’Mello, 2015\)/.test(C.paperText(kept.sections)),
    name + ': citations should stay when asked',
  );
}
{
  const r = C.paperFromPages(await pagesOf(pdf('office.pdf')));
  const all = C.paperText(r.sections);
  check(
    r.title === 'Sleep and Memory in Shift Workers: A Stand-in Report' &&
      r.sections.map((s) => s.title).join('|') === 'Abstract|Introduction|Method|Results|Conclusion',
    'office paper: title and unnumbered sections: ' + r.sections.map((s) => s.title).join('|'),
  );
  check(
    /new memories\. Shift workers/.test(all) &&
      /harm this process\. Most/.test(all) &&
      /a plain question \(one that matters to hospitals\)/.test(all),
    'office paper: author-year citations should go, ordinary brackets should stay',
  );
  check(!/cara@|Scribner|Institute of Examples/.test(all), 'office paper: authors and references should be left out');
}
check(
  C.stripCitations('It works (see Smith, 2020, p. 4) and (in 2020) again [12], [3–5].').text ===
    'It works and (in 2020) again.',
  'citation rule: ' + C.stripCitations('It works (see Smith, 2020, p. 4) and (in 2020) again [12], [3–5].').text,
);
check(
  C.paperFromPages([{ w: 600, h: 800, items: [] }]).sections.length === 0,
  'a page with no text should give no sections',
);

console.log('The page, in a browser');
const dist = path.join(here, '..', 'dist');
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const f = path.join(dist, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  if (!fs.existsSync(f)) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream');
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  window.__t = 0;
  window.__srNow = () => window.__t;
  window.__srSkipTitle = !window.__withTitle;
  window.__srPlain = true;
});
await page.goto('http://127.0.0.1:' + server.address().port + '/');
const text = (sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    return e ? e.textContent : '';
  }, sel);
const view = () => page.evaluate(() => Array.from(document.querySelectorAll('.view')).find((v) => !v.hidden).id);
const shot = (n) => page.screenshot({ path: path.join(here, '..', 'shots', n) });
check(
  (await text('label[for="pdf-file-home"] span')) === 'Upload a PDF',
  'the start page should offer to upload a PDF',
);
await page.setInputFiles('#pdf-file-home', pdf('office.pdf'));
await page.waitForFunction(() => !document.getElementById('paper').hidden, null, { timeout: 20000 }).catch(() => {});
check(
  (await view()) === 'paper' && /^Sleep and Memory/.test(await text('#paper-title')),
  'a PDF uploaded from the start page should open as a paper',
);
await page.tap('#paper-back');
check(
  (await view()) === 'paste' &&
    (await text('label[for="pdf-file"]')) === 'Upload a PDF' &&
    /not sent to a server/.test(await text('.pdf-row .note')),
  'the paste screen should offer the upload too and say where the file goes',
);
await shot('50-pdf-open.png');
await page.setInputFiles('#pdf-file', pdf('two.pdf'));
await page.waitForFunction(() => !document.getElementById('paper').hidden, null, { timeout: 20000 }).catch(() => {});
check(
  (await view()) === 'paper',
  'choosing a PDF should open the paper screen: ' + (await view()) + ' / ' + (await text('#paste-msg')),
);
check(
  (await text('#paper-title')) === 'Reading Pace as a Signal of Attention: A Stand-in Study',
  'the paper screen should carry the title',
);
const stats = await text('#paper-stats');
check(
  /^2 pages\. The reference list is left out\./.test(stats) &&
    /equations or table rows are left out/.test(stats) &&
    /small print/.test(stats) &&
    /citation marks removed/.test(stats) &&
    /check anything that matters against the PDF/.test(stats),
  'it should say what was left out: ' + stats,
);
const secs = await page.$$eval('#paper-sections button', (b) => b.map((x) => x.textContent));
check(
  secs.length === 6 &&
    /^Abstract\d:\d\d$/.test(secs[0]) &&
    /^Methods: Model/.test(secs[3]) &&
    /Read the whole paper, about \d:\d\d/.test(await text('#paper-all')),
  'sections should be listed with their reading times: ' + secs.join(' / '),
);
await shot('51-pdf-paper.png');
check(
  await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  'the paper screen should not overflow sideways',
);
// one section
await page.tap('#paper-sections [data-sec="1"]');
check(
  (await view()) === 'reader' &&
    (await text('#text h1')) === 'Introduction' &&
    (await page.$$eval('#text .chunk', (c) => c.length)) === 6 &&
    /^Mind wandering during reading is common and costly for comprehension\.$/.test(await text('#text .chunk')),
  'a section should open in the reader, sentence by sentence: ' + (await page.$$eval('#text .chunk', (c) => c.length)),
);
await shot('52-pdf-reader.png');
for (let i = 0; i < 12 && (await view()) === 'reader'; i++) {
  await page.evaluate(() => {
    window.__t += 4000;
  });
  await page.tap('#next');
  if (await page.isVisible('#sheet')) await page.tap('#ans-on');
}
await page.waitForTimeout(200);
check(
  (await view()) === 'results' && (await page.isVisible('#res-paper')),
  'a short section should finish like any text and offer the way back to the paper',
);
await page.evaluate(() => {
  const r = document.getElementById('results');
  r.scrollTop = r.scrollHeight;
});
await page.tap('#res-paper');
check(
  (await view()) === 'paper' &&
    /^Introductionread, /.test((await page.$$eval('#paper-sections button', (b) => b.map((x) => x.textContent)))[1]),
  'the section just read should be marked as read',
);
// citations back in
await page.tap('label[for="paper-cites"]');
await page.tap('#paper-sections [data-sec="1"]');
check(/\[3, 4\]/.test(await text('#text')), 'with the box cleared, citation marks should stay in the text');
await page.tap('#stop');
await page.tap('#open-paste');
// the whole paper keeps its heading levels, and Contents jumps between them
await page.setInputFiles('#pdf-file', pdf('two.pdf'));
await page.waitForFunction(() => !document.getElementById('paper').hidden, null, { timeout: 20000 }).catch(() => {});
await page.tap('#paper-all');
const struct = await page.evaluate(() => ({
  heads: Array.from(document.querySelectorAll('#text .sub'))
    .map((h) => h.tagName + ':' + h.textContent)
    .join('|'),
  abs: document.querySelectorAll('#text p.abstract').length,
  caps: Array.from(document.querySelectorAll('#text p.cap .lab'))
    .map((x) => x.textContent)
    .join('|'),
  eq: document.querySelectorAll('#text .eq').length,
  toc: !document.getElementById('toc-btn').hidden,
  kicker: document.querySelector('#text .kicker').textContent,
}));
check(
  struct.heads === 'H2:Abstract|H2:Introduction|H2:Methods|H3:Participants|H3:Model|H2:Results|H2:Discussion',
  'the paper should keep its sections and subsections: ' + struct.heads,
);
check(
  struct.abs === 1 &&
    struct.caps === 'Table 1|Figure 1' &&
    struct.eq === 1 &&
    /^Paper, \d+ sentences$/.test(struct.kicker),
  'the abstract, captions and the equation gap should each be set in their own way: ' + JSON.stringify(struct),
);
await shot('53-paper-top.png');
await page.tap('#toc-btn');
check(
  (await page.isVisible('#toc')) &&
    (await page.$$eval('#toc-list button', (b) =>
      b.map((x) => (x.className.includes('l3') ? '-' + x.firstChild.textContent : x.firstChild.textContent)).join('|'),
    )) === 'Abstract|Introduction|Methods|-Participants|-Model|Results|Discussion',
  'Contents should list the headings with their levels',
);
await shot('54-paper-contents.png');
await page.tap('#toc-list [data-toc="5"]');
await page.waitForTimeout(500);
check(
  !(await page.isVisible('#toc')) &&
    (await text('#where-sec')) === 'Results' &&
    /^Sentence times followed load/.test(await text('#text .chunk.is-current')),
  'choosing a heading should jump there and show where you are: ' + (await text('#where-sec')),
);
await shot('55-paper-results.png');
check(
  await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  'the reading page should not overflow sideways',
);
await page.tap('#stop');
if ((await view()) === 'results') {
  await page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await page.tap('#res-home');
}
await page.tap('#open-paste');
// the whole paper, with headings
await page.setInputFiles('#pdf-file', pdf('office.pdf'));
await page.waitForFunction(() => !document.getElementById('paper').hidden, null, { timeout: 20000 }).catch(() => {});
await page.tap('#paper-all');
check(
  (await view()) === 'reader' &&
    (await text('#text h1')) === 'Sleep and Memory in Shift Workers: A Stand-in Report' &&
    (await page.$$eval('#text h2.sub', (h) => h.map((x) => x.textContent).join('|'))) ===
      'Abstract|Introduction|Method|Results|Conclusion',
  'the whole paper should open with its section headings',
);
await page.tap('#stop');
// things that are not readable PDFs
await page.tap('#open-paste');
await page.setInputFiles('#pdf-file', {
  name: 'notes.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('this is not a pdf at all'),
});
await page
  .waitForFunction(() => /could not be read/.test(document.getElementById('paste-msg').textContent), null, {
    timeout: 20000,
  })
  .catch(() => {});
check(
  /That file could not be read as a PDF\./.test(await text('#paste-msg')) && (await view()) === 'paste',
  'a file that is not a PDF should be refused in plain words: ' + (await text('#paste-msg')),
);
const blank =
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
await page.setInputFiles('#pdf-file', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(blank) });
await page
  .waitForFunction(() => /scan/.test(document.getElementById('paste-msg').textContent), null, { timeout: 20000 })
  .catch(() => {});
check(
  /There is no text in this PDF\. It is probably a scan/.test(await text('#paste-msg')),
  'a PDF with no text should be called a scan: ' + (await text('#paste-msg')),
);
check(errors.length === 0, 'page errors: ' + errors.join(' | '));
await browser.close();
server.close();
console.log(`\n${checks} checks, ${problems} problem(s)`);
process.exit(problems ? 1 : 0);
