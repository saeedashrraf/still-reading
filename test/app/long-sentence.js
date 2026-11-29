// The thread layout with long sentences: a long sentence cut where a clause ends and shown as parts of one card,
// Keep whole, the panel for the paragraph you are in, and A few words with Fewer and More.
// A fresh phone page on a pasted council text, in the default layout (plain: false).
'use strict';
const { file, shot, viewOf, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const LONG =
    'Although the region agreed on Monday to pay just over half of the cost, the loan for the rest was costed at a rate that two councillors called optimistic, and the finance office has not yet said what would happen if rates rose before the contract is signed in the spring.';
  const MID =
    'The council will publish the full figures next month, and a public meeting to discuss them is planned for the first week of December in the main hall of the library on Harbour Street.';
  const TEXT =
    '# What it will cost\n\nThe council put the cost at 41 million, of which the region will pay just over half. The rest will come from a loan that the city will repay over thirty years. ' +
    LONG +
    ' Councillor Dana Whit voted against the plan in the end. ' +
    MID +
    ' The vote is final.\n\n## What happens to the ferry\n\n' +
    Array.from(
      { length: 10 },
      (_, i) => `The ferry sentence number ${i + 1} is here so that the text is long enough to read.`,
    ).join(' ');
  // a long sentence: cut where a clause ends, shown as parts of one card
  const { ctx, page } = await newPage(browser, { plain: false });
  await page.tap('#open-paste');
  await page.fill('#paste-text', TEXT);
  await page.tap('#paste-start');
  await page.waitForTimeout(300);
  // no probe before chunk 9999, so no question interrupts the layout checks below
  await page.evaluate(() => {
    window.__sr.session.nextControl = 9999;
  });
  const parts = await page.evaluate(() =>
    window.__sr.session.chunks.filter((c) => c.parts > 1).map((c) => c.words + ':' + c.part),
  );
  check(
    parts.length === 4 &&
      parts.map((p) => p.split(':')[1]).join() === '0,1,0,1' &&
      parts.every((p) => Number(p.split(':')[0]) <= 30),
    'a 50-word and a 34-word sentence should each be cut into two parts at a clause break: ' + JSON.stringify(parts),
  );
  // step on, six seconds a step, until the card holds a sentence in parts
  for (let k = 0; k < 10 && !(await page.evaluate(() => !!document.querySelector('.chunk.grp.is-current'))); k++) {
    await page.evaluate(() => {
      window.__t += 6000;
    });
    await page.tap('#next');
    await page.waitForTimeout(60);
  }
  const g1 = await page.evaluate(() => {
    const g = [...document.querySelectorAll('.chunk.grp')],
      f = g[0],
      l = g[g.length - 1];
    return {
      n: g.length,
      first: f.classList.contains('is-current'),
      hd: f.dataset.hd,
      radius: [getComputedStyle(f).borderTopLeftRadius, getComputedStyle(l).borderBottomLeftRadius].join(),
      grey: getComputedStyle(l).color,
      ink: getComputedStyle(f).color,
      sub: getComputedStyle(l, '::before').borderTopColor,
      gap: Math.round(l.getBoundingClientRect().top - f.getBoundingClientRect().bottom),
      next: document.querySelector('.chunk.is-next').dataset.i,
      last: l.dataset.i,
    };
  });
  check(
    g1.n === 2 &&
      g1.first &&
      /part 1 of 2/.test(g1.hd) &&
      g1.radius === '18px,18px' &&
      g1.grey !== g1.ink &&
      g1.gap === 0 &&
      Number(g1.next) === Number(g1.last) + 1,
    'the card should hold the whole sentence, the first part in ink and the second grey, with the next sentence after both: ' +
      JSON.stringify(g1),
  );
  await shot(page, 'T4-long-part1.png');
  await page.evaluate(() => {
    window.__t += 6000;
  });
  await page.tap('#next');
  await page.waitForTimeout(200);
  const g2 = await page.evaluate(() => {
    const g = [...document.querySelectorAll('.chunk.grp')];
    return {
      n: g.length,
      cur: g.findIndex((e) => e.classList.contains('is-current')),
      hd: g[0].dataset.hd,
      ink: getComputedStyle(g[1]).color,
      grey: getComputedStyle(g[0]).color,
      sub: getComputedStyle(g[1], '::before').backgroundColor,
    };
  });
  check(
    g2.n === 2 && g2.cur === 1 && /part 2 of 2/.test(g2.hd) && g2.ink !== g2.grey && g2.sub === 'rgb(21, 24, 29)',
    'Next should move to the second part in the same card: ' + JSON.stringify(g2),
  );
  await page.evaluate(() => {
    window.__t += 6000;
  });
  await page.tap('#next');
  check(
    await page.evaluate(
      () =>
        document.querySelectorAll('.chunk.grp').length === 0 &&
        document.querySelectorAll('.chunk.is-current').length === 1,
    ),
    'leaving the sentence should close the parts into rows again',
  );
  await page.tap('#back');
  check(
    await page.evaluate(
      () =>
        document.querySelectorAll('.chunk.grp').length === 2 &&
        document.querySelector('.chunk.grp-last').classList.contains('is-current'),
    ),
    'Back should return to the last part',
  );
  await page.tap('#aa');
  await page.tap('#parts-whole');
  check(
    !(await page.isVisible('#parts-note')) &&
      (await page.isVisible('#settings')) &&
      (await page.evaluate(
        () =>
          window.__sr.store.parts === false &&
          window.__sr.session.chunks.filter((c) => /^The council will publish/.test(c.text)).length === 1 &&
          document.querySelectorAll('.chunk.is-current').length === 1 &&
          window.__sr.session.cur === window.__sr.session.maxSeen + 1,
      )),
    'A whole sentence should be remembered and cut the text again at once, keeping your place',
  );
  await page.tap('#aa');
  await page.tap('#stop');
  await page.waitForTimeout(150);
  if ((await viewOf(page)) === 'results')
    await page.evaluate(() => document.getElementById('res-again') && document.getElementById('res-again').click());
  // a fresh load of the page, so the text is cut again with the choice just remembered
  await page.goto(file);
  await page.waitForTimeout(200);
  await page.tap('#open-paste');
  await page.fill('#paste-text', TEXT);
  await page.tap('#paste-start');
  await page.waitForTimeout(300);
  const whole = await page.evaluate(() =>
    window.__sr.session.chunks
      .filter((c) => /^The council will publish/.test(c.text))
      .map((c) => c.words + ':' + c.parts),
  );
  check(
    whole.length === 1 && /^3\d:1$/.test(whole[0]),
    'with Keep whole, a 34-word sentence should be one step (only sentences over 45 words are still cut): ' +
      JSON.stringify(whole),
  );
  // the paragraph you are in sits on its own panel, between the page and the card
  await page.tap('#next');
  await page.waitForTimeout(700); // the card and the panel move with a transition
  await page.tap('#next');
  await page.waitForTimeout(700);
  const pp = await page.evaluate(() => {
    const here = document.querySelector('#text p.is-here'),
      other = document.querySelector('#text p:not(.is-here):not(.hint):not(.kicker)');
    const mate = here.querySelector('.chunk:not(.is-current)');
    return {
      panel: getComputedStyle(here, '::before').backgroundColor,
      page: getComputedStyle(document.getElementById('page')).backgroundColor,
      card: getComputedStyle(here.querySelector('.chunk.is-current')).backgroundColor,
      none: getComputedStyle(other, '::before').content,
      mate: mate ? getComputedStyle(mate).color : '',
      far: getComputedStyle(other.querySelector('.chunk')).color,
    };
  });
  check(
    pp.panel !== 'rgba(0, 0, 0, 0)' &&
      pp.panel !== pp.page &&
      pp.panel !== pp.card &&
      pp.none === 'none' &&
      (!pp.mate || pp.mate !== pp.far),
    'in the thread, the paragraph you are in should have its own panel, different from the page and from the card: ' +
      JSON.stringify(pp),
  );
  await shot(page, 'T6-paragraph.png');
  // a few words at a time
  await page.tap('#aa');
  check(
    (await page.evaluate(() =>
      ['parts-fine', 'parts-split', 'parts-whole']
        .map((id) => document.getElementById(id).getAttribute('aria-pressed'))
        .join(),
    )) === 'false,false,true',
    'Each step should show the choice made, among a few words, long sentences in parts and a whole sentence',
  );
  await page.tap('#parts-fine');
  check(
    await page.evaluate(
      () =>
        window.__sr.store.parts === 'fine' &&
        document.getElementById('parts-fine').getAttribute('aria-pressed') === 'true',
    ),
    'A few words should be remembered',
  );
  await page.tap('#aa');
  await page.tap('#stop');
  await page.waitForTimeout(150);
  if ((await viewOf(page)) === 'results')
    await page.evaluate(() => document.getElementById('res-again') && document.getElementById('res-again').click());
  await page.goto(file);
  await page.waitForTimeout(200);
  await page.tap('#open-paste');
  await page.fill('#paste-text', TEXT);
  await page.tap('#paste-start');
  await page.waitForTimeout(300);
  await page.tap('#next');
  await page.waitForTimeout(500);
  await page.tap('#next');
  await page.waitForTimeout(500);
  const fw = await page.evaluate(() => {
    const cs = window.__sr.session.chunks;
    const g = [...document.querySelectorAll('.chunk.grp')];
    return {
      max: Math.max(...cs.filter((c) => c.kind === 'text').map((c) => c.words)),
      n: cs.length,
      parts: g.length,
      lit: g.filter((e) => e.classList.contains('is-current')).length,
      hd: g[0] && g[0].dataset.hd,
    };
  });
  check(
    fw.max <= 6 && fw.parts >= 2 && fw.lit === 1 && /part \d+ of \d+/.test(fw.hd || ''),
    'with A few words, every step should be a phrase of at most six words, shown inside its whole sentence: ' +
      JSON.stringify(fw),
  );
  await page.tap('#aa');
  check(
    (await page.isVisible('#words-set')) &&
      (await page.evaluate(() => document.getElementById('words-now').textContent)) === '6',
    'A few words should show how many, with Fewer and More',
  );
  await page.tap('#words-down');
  await page.tap('#words-down');
  await page.tap('#words-down');
  check(
    await page.evaluate(
      () =>
        window.__sr.store.fewWords === 3 &&
        document.getElementById('words-now').textContent === '3' &&
        document.getElementById('words-down').disabled,
    ),
    'Fewer should stop at three words, and be remembered',
  );
  await page.tap('#aa');
  await shot(page, 'T7-few-words.png');
  await ctx.close();
};
