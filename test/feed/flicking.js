// Flicking through (0.8 s a post on the fake clock): six posts in a row bring the probe, going back lands on the
// first post of the run, and it does not ask again straight away. Continues from videos.js.
'use strict';
const path = require('node:path');
const { st, sh, step } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, s } = shared;
  for (let i = 19; i <= 30; i++) {
    await step(page, i, 0.8);
    // every third post a longer real wait, so the stand-in site can load more posts as the reader scrolls
    await page.waitForTimeout(i % 3 === 0 ? 500 : 30);
    if (await sh(page, (r) => !r.querySelector('.sheet').hidden)) break;
  }
  s = await st(page);
  check(
    s.asked.length === 1 &&
      (await sh(
        page,
        (r) =>
          /Still reading\?/.test(r.querySelector('.sheet h2').textContent) &&
          /The last 6 posts/.test(r.querySelector('.sheet p').textContent),
      )),
    'six posts flicked past in a row should bring the question: ' + JSON.stringify(s.asked) + s.cur,
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '31-feed-ask.png') });
  const startOfRun = s.states.findIndex((x, i) => i >= 18 && x === 'fast');
  await sh(page, (r) => r.querySelector('.sheet [data-id="zoned"]').click());
  await sh(page, (r) => r.querySelector('.sheet [data-id="back"]').click());
  s = await st(page);
  check(
    s.cur === startOfRun && s.asked[0].answer === 'zoned' && (await sh(page, (r) => r.querySelector('.sheet').hidden)),
    'going back should land on the first post of the run: ' + s.cur + ' vs ' + startOfRun,
  );
  const before = s.cur;
  for (let i = before + 1; i <= before + 10; i++) {
    await step(page, i, 0.8);
  }
  check(
    (await st(page)).asked.length === 1,
    'it should not ask again straight away, and never about posts already passed once',
  );

  Object.assign(shared, { s });
};
