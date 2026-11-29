// The rules that turn the pages of a PDF into a paper, run in Node without a browser: title, sections, words
// joined across lines, running heads, authors, footnotes, references, citations, equations, tables and captions
// left out or kept as they should be. Reads the stand-in papers in test/fixtures/paper (two.pdf, one.pdf from LaTeX,
// office.pdf from an office program) through test/helpers/pdf-extract.mjs.

import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { pagesOf } from '../../helpers/pdf-extract.mjs';
const require = createRequire(import.meta.url);
const C = require('../../helpers/core.js');
const { check } = require('../../helpers/checks.js');
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // the test folder
const pdf = (n) => path.join(here, 'fixtures', 'paper', n);

export default async () => {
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
      /^Readers often keep moving[\s\S]*without any camera\.$/.test(r.sections[0].text) &&
        !/\n/.test(r.sections[0].text),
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
};
