// Reading at a believable pace (nine seconds a post on the fake clock): posts count as read, nothing is asked, and
// scrolling on makes the stand-in site load more posts. Continues from claude-key.js.
'use strict';
const { st, sh, step } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, s } = shared;
  for (let i = 1; i <= 18; i++) {
    await step(page, i, 9);
    // every fourth post a longer real wait, so the stand-in site can load more posts as the reader scrolls
    await page.waitForTimeout(i % 4 === 0 ? 700 : 30);
  }
  await page.waitForTimeout(1500);
  s = await st(page);
  check(
    s.asked.length === 0 && s.states.slice(6, 18).filter((x) => x === 'read').length === 10 && s.states[9] === 'short',
    'posts given reading time should count as read, and nothing should be asked: ' +
      JSON.stringify(s.states.slice(0, 18)),
  );
  check(s.n >= 20, 'scrolling on should make the site load more posts: ' + s.n);
  check(
    await sh(page, (r) => /posts passed, \d+ long enough to read/.test(r.querySelector('.stat').textContent)),
    'the bar should count what went by',
  );

  Object.assign(shared, { s });
};
