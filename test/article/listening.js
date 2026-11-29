// Listen: the title is read first, the light follows the voice sentence by sentence, and stepping by hand stops the
// voice without counting heard sentences as rushed. Continues from features.js; each line ends when onend is called.
'use strict';
const { st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { tab, page } = shared;
  await tab('Listen');
  let s = await st(page);
  check(
    s.speaking &&
      (await page.evaluate(() => window.__said[0])) === s.title &&
      (await sh(page, (r) => [...r.querySelectorAll('.tab')].some((b) => b.textContent === 'Pause'))),
    'Listen should start with the title and turn into Pause',
  );
  await page.evaluate(() => window.__u.onend());
  await page.evaluate(() => window.__u.onend());
  s = await st(page);
  check(
    s.cur === 1 &&
      (await page.evaluate(
        () =>
          window.__said.length === 3 &&
          window.__said[2] === window.__srArticle.shadow.querySelector('.chunk.is-current').textContent,
      )),
    'the light should follow the voice sentence by sentence',
  );
  await next(page, 2);
  s = await st(page);
  check(
    !s.speaking && s.cur === 2 && s.asked === 0 && (await page.evaluate(() => window.__cancelled >= 1)),
    'stepping by hand should stop the voice, and heard sentences should not count as rushed',
  );
  Object.assign(shared, { s });
};
