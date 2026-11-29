// The pace on the news page: careful reading is never questioned, tapping through brings the probe, and Take me back
// returns to where the pace changed. Continues from extract.js; next() in test/helpers/article.js moves the fake
// clock by the seconds given and steps once.
'use strict';
const { st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, s } = shared;
  // careful reading: 1.2 s plus 0.3 s a word, slower than any rushing; then 0.6 s a sentence, far too fast
  const secsFor = (i) =>
    page.evaluate((i) => {
      const c = window.__srArticle.shadow.querySelectorAll('.chunk')[i];
      return 1.2 + c.textContent.split(/\s+/).length * 0.3;
    }, i);
  for (let i = 0; i < 8; i++) await next(page, await secsFor(i));
  s = await st(page);
  check(s.cur === 8 && s.asked === 0 && !s.sheet, 'careful reading should not be questioned: ' + JSON.stringify(s));
  let asked = false;
  for (let i = 0; i < 8 && !asked; i++) {
    await next(page, 0.6);
    asked = (await st(page)).sheet;
  }
  s = await st(page);
  check(asked && s.asked === 1, 'tapping through without reading should bring the question: ' + JSON.stringify(s));
  const at = s.cur;
  await next(page, 1); // a Next while the probe is open
  check((await st(page)).cur === at, 'Next should wait while the question is open');
  await sh(page, (r) => r.querySelector('#ans-off').click());
  check(
    await sh(page, (r) => /Go back/.test(r.querySelector('.card h2').textContent) && !!r.querySelector('#rw-back')),
    'saying "somewhere else" should offer to go back',
  );
  await sh(page, (r) => r.querySelector('#rw-back').click());
  s = await st(page);
  check(
    !s.sheet && s.cur < at && s.cur >= 5,
    'Take me back should return to where the pace changed: ' + s.cur + ' from ' + at,
  );
  Object.assign(shared, { s });
};
