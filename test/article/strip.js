// The end: the strip and the marked sentence.
'use strict';
const { st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, errors, ctx } = shared;
  // the end: the strip and the marked sentence
  const n = (await st(page)).n;
  await sh(page, (r, n) => r.querySelectorAll('.chunk')[n - 1].click(), n);
  await next(page, 4);
  check(
    await sh(
      page,
      (r, n) =>
        r.querySelectorAll('.strip i').length === n &&
        r.querySelectorAll('.card p.ans').length === 1 &&
        /small ferry|ferry/.test(r.querySelector('.card p.ans').textContent) &&
        !!r.querySelector('#copy-marks'),
      n,
    ),
    'the end should show one mark a sentence and list the marked sentence',
  );
  check(errors.length === 0, 'no errors: ' + errors.join(' / '));
  await page.evaluate(() => window.__srArticle.close());
  await page.evaluate(() => {
    window.__srArticle.open();
    for (let i = 0; i < 6; i++) {
      window.__t += 4000;
      window.__srArticle.step(1);
    }
  });
  await page.screenshot({ path: '/home/claude/article-a.jpg', type: 'jpeg', quality: 85 });
  await page.evaluate(() => {
    window.__fail = false;
    window.__badFig = false;
  });
  await ctx.close();
};
