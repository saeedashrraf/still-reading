// Robustness: reduced motion.
'use strict';
const { tick, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  // reduced motion: the replay waits to be asked
  const { ctx, page } = await newPage(browser, { reduced: true });
  await page.click('#start-sample');
  for (let i = 0; i < 9; i++) {
    await tick(page, 3500);
    await page.click('#next');
    if (await page.isVisible('#sheet')) await page.click('#ans-on');
  }
  await page.click('#stop');
  await page.waitForTimeout(1500);
  check(
    (await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 0,
    'with reduced motion the replay should not start by itself',
  );
  await page.click('#replay-btn');
  await page.waitForTimeout(300);
  check(
    (await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 1,
    'the Replay button should still work',
  );
  await ctx.close();
};
