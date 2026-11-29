// To the end of the stand-in feed: all 59 posts arrive once each and in order, with no advert, and a cut-short post
// the site has since unloaded is reported. Continues from flicking.js.
'use strict';
const { st, sh, step } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, s } = shared;
  for (let k = 0; k < 40 && (await st(page)).n < 59; k++) {
    // to the last post found, then a real wait while the stand-in site loads the next batch
    await step(page, (await st(page)).n - 1, 6);
    await page.waitForTimeout(700);
    if (await sh(page, (r) => !r.querySelector('.sheet').hidden))
      await sh(page, (r) => r.querySelector('.sheet [data-id="skim"]').click());
  }
  s = await st(page);
  const nums = s.keys.map((k) => Number(k.split('/status/')[1]) - 1000);
  check(
    s.n === 59 && nums.every((n, i) => i === 0 || n > nums[i - 1]) && !nums.includes(5),
    'all 59 posts should arrive once each and in order: ' + s.n + ' ' + nums.slice(0, 12),
  );

  // a cut-short post the site has since unloaded cannot be fetched: say so, and keep the button
  await sh(page, (r) => r.querySelectorAll('.post')[8].querySelector('[data-id="full"]').click());
  check(
    /has unloaded this post/.test(
      await sh(page, (r) => r.querySelectorAll('.post')[8].querySelector('.more').textContent),
    ) && !(await st(page)).hold,
    'when the site has dropped the post, the reader should say the rest cannot be fetched',
  );
};
