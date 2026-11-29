// An archive copy of an article (test/fixtures/arch.html): plain boxes with no paragraph or heading tags, laid out
// for a desk. The headline, paragraphs and bold headings are found and the archive bar and clutter left out; the
// Read button is drawn larger and the open reader is phone width.
'use strict';
const { open, st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async () => {
  console.log('C. an archive copy: plain boxes, no paragraph tags, laid out for a desk');
  const { page, errors } = await open('/arch', { width: 390, height: 844 });
  const a = await page.evaluate(() => window.__srArticle.extract());
  const all = a.blocks.map((b) => b.type + ':' + b.text).join(' | ');
  check(
    a.title === 'Agencies Find Old Breach in Shared Network. Who Knew?',
    'the headline should be found without a heading tag or a page title, even when it ends like a sentence: ' + a.title,
  );
  check(!a.blocks.some((b) => /Who Knew/.test(b.text)), 'the headline should not be repeated in the text');
  check(
    a.blocks.filter((b) => b.type === 'p').length === 8 &&
      /^p:Investigators say/.test(all.split(' | ').find((x) => x.startsWith('p:'))),
    'the summary and seven paragraphs should be found in boxes that are not paragraph tags: ' +
      a.blocks.filter((b) => b.type === 'p').length,
  );
  check(
    a.blocks
      .filter((b) => b.type === 'h')
      .map((b) => b.text)
      .join() === 'How it was found,What changes now',
    'large bold lines inside the text should be taken as headings: ' +
      a.blocks
        .filter((b) => b.type === 'h')
        .map((b) => b.text)
        .join(),
  );
  check(
    !/Advertisement|ADVERTISEMENT|Subscribe for|Share full|Credit|By Ada|Nov\. 24|newsletter|five minutes|More in Politics|long headline|Site Index|©|webpage capture|Saved from|covers security/.test(
      all,
    ),
    'the archive bar, menus, adverts, credits, sign-up box and links below should be left out: ' + all.slice(0, 300),
  );
  check(
    /inside a shared computer network for at least fourteen/.test(all) && /briefed on the review said/.test(all),
    'links and italics inside a paragraph should stay part of its sentence',
  );
  check(
    a.blocks.some((b) => b.type === 'img' && /net\.jpg$/.test(b.src)),
    'the picture should be kept',
  );
  const wide = await page.evaluate(() => window.innerWidth);
  check(
    wide > 900 &&
      (await sh(
        page,
        (r) => !r.querySelector('.launch').hidden && /scale\(2/.test(r.querySelector('.launch').style.transform),
      )),
    'on a desk-width page shown small on a phone, the Read button should be drawn larger: ' + wide,
  );
  await sh(page, (r) => r.querySelector('.launch').click());
  await page.waitForTimeout(150);
  check(
    (await sh(page, (r) => Math.round(r.querySelector('.root').getBoundingClientRect().width))) === 390 &&
      (await page.evaluate(() => window.innerWidth === 390)),
    'once open, the reader should be phone width, not desk width: ' + (await page.evaluate(() => window.innerWidth)),
  );
  for (let i = 0; i < 3; i++) await next(page, 4);
  check(
    (await st(page)).cur === 2 &&
      (await sh(page, (r) => parseFloat(getComputedStyle(r.querySelector('.para')).fontSize) === 19)),
    'stepping should work and the text should be a readable size',
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Close').click());
  await page.waitForTimeout(100);
  check(
    await page.evaluate(
      () =>
        document.body.style.display === '' &&
        !document.querySelector('meta[name=viewport]') &&
        !!document.getElementById('CONTENT'),
    ),
    'closing should bring the archive page back',
  );
  check(errors.length === 0, 'no errors on the archive page: ' + errors.join(' / '));
};
