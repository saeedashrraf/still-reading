// Browser storage that throws on every call: a reading of the sample text still finishes.
// A fresh phone page whose localStorage is replaced before the page loads.
'use strict';
const { viewOf, tick, text, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const { ctx, page } = await newPage(browser, {
    init: () => {
      const boom = () => {
        throw new Error('storage disabled');
      };
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get: () => ({ getItem: boom, setItem: boom, removeItem: boom }),
      });
    },
  });
  await page.click('#start-sample');
  for (let i = 0; i < 9; i++) {
    await tick(page, 3500);
    await page.click('#next');
    if (await page.isVisible('#sheet')) await page.click('#ans-on');
  }
  await page.click('#stop');
  await page.waitForTimeout(300);
  check(
    (await viewOf(page)) === 'results' && /sentences/.test(await text(page, '#res-sub')),
    'with storage disabled a session should still finish',
  );
  await ctx.close();
};
