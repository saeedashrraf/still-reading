// The end sheet: one mark a sentence in the strip and the marked sentence listed. Last file on the page of
// features.js; it also saves a screenshot and puts the stand-in Claude back to normal.
'use strict';
const { st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, errors, ctx } = shared;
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
  // open again and step six sentences in, for the screenshot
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
