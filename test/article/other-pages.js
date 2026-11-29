// Pages that are not articles get no Read button (test/fixtures/shop.html); on a wide screen the column stays
// narrow and centred; on a page with a strict content policy (/strict serves news.html with one) the reader still
// opens, styled, and adds no errors of its own.
'use strict';
const { open, st, sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async () => {
  console.log('B. pages that are not articles, wide screens, strict pages');
  const { page, errors } = await open('/shop', { width: 390, height: 844 });
  check(
    (await st(page)).offered === false && !(await page.evaluate(() => window.__srArticle.open())),
    'a shop page should get no Read button and should not open',
  );
  check(errors.length === 0, 'no errors on a page without an article');
  const w = await open('/news', { width: 1280, height: 800 });
  await w.page.evaluate(() => window.__srArticle.open());
  check(
    await sh(w.page, (r) => {
      const c = r.querySelector('.col').getBoundingClientRect();
      return c.width <= 680 && Math.abs((c.left + c.right) / 2 - 640) < 12;
    }),
    'on a wide screen the column should stay narrow and centred',
  );
  await w.page.keyboard.press('Escape');
  check(!(await st(w.page)).open, 'Escape should close the reader');
  check(w.errors.length === 0, 'no errors on a wide screen: ' + w.errors.join(' / '));
  const s = await open('/strict', { width: 390, height: 844 }, true);
  const ok = await s.page.evaluate(() => !!window.__srArticle && window.__srArticle.open());
  check(
    ok &&
      (await sh(
        s.page,
        (r) =>
          getComputedStyle(r.querySelector('.band')).backgroundColor === 'rgb(21, 24, 29)' &&
          r.querySelectorAll('.chunk').length > 15,
      )),
    'on a page with a strict content policy the reader should still open and be styled',
  );
  check(
    s.before >= 1 && s.errors.length === s.before,
    "on a strict page the reader should add no errors to the page's own: " + s.errors.slice(s.before).join(' / '),
  );
};
