// Reaching the end of the news page: Next turns into Finish, the end sheet calls its verdict a guess, and closing
// gives the page back exactly as it was. Last file on the page extract.js opened.
'use strict';
const { st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, s, errors } = shared;
  const n = (await st(page)).n;
  await sh(page, (r, n) => r.querySelectorAll('.chunk')[n - 1].click(), n);
  check(
    await sh(page, (r) => r.querySelector('.nb.cta').textContent === 'Finish'),
    'the last sentence should turn Next into Finish',
  );
  await next(page, 4);
  s = await st(page);
  check(
    s.done &&
      s.sheet &&
      (await sh(
        page,
        (r) =>
          /reached the end/.test(r.querySelector('.card h2').textContent) &&
          /guess from timing/.test(r.querySelector('.card p').textContent),
      )),
    'finishing should say how the read went, as a guess',
  );
  await sh(page, (r) => r.querySelector('.card .btn.cta').click());
  check(
    !(await st(page)).open &&
      (await page.evaluate(
        () =>
          document.documentElement.style.overflow === '' &&
          document.body.style.display === '' &&
          document.querySelector('meta[name=viewport]').content === 'width=device-width,initial-scale=1',
      )) &&
      (await sh(page, (r) => r.querySelector('.root').hidden && !r.querySelector('.launch').hidden)),
    'closing should give the page back as it was, with the Read button',
  );
  check(
    await page.evaluate(
      () =>
        document.querySelector('article h1').textContent.startsWith('City council') &&
        document.querySelectorAll('article p').length >= 9,
    ),
    'the original page should be untouched',
  );
  check(errors.length === 0, 'no errors: ' + errors.join(' / '));
};
