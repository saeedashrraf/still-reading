// The smallest phone (320 by 568): nothing overflows and every reader control is on screen, big enough to tap and
// clear of the others. A fresh page with the stand-in platform on the sample text.
'use strict';
const { shot, noOverflow, viewOf, tick, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  console.log('C: robustness');
  const { ctx, page } = await newPage(browser, { width: 320, height: 568, platform: true });
  await noOverflow(page, '320px home');
  await page.click('#start-sample');
  await page.waitForTimeout(300);
  await noOverflow(page, '320px reader');
  const bar = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#reader .tab, #reader .navbtn'))
      .filter((b) => !b.hidden && getComputedStyle(b).display !== 'none')
      .map((b) => {
        const r = b.getBoundingClientRect();
        return {
          id: b.id,
          l: Math.round(r.left),
          r: Math.round(r.right),
          t: Math.round(r.top),
          b: Math.round(r.bottom),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      }),
  );
  const clash = bar.some((x, i) => bar.some((y, j) => j > i && x.t < y.b && y.t < x.b && x.l < y.r && y.l < x.r));
  const nav = bar.filter((b) => b.id === 'next' || b.id === 'back');
  check(
    bar.length >= 6 &&
      !clash &&
      bar.every((b) => b.l >= 0 && b.r <= 320 && b.t >= 0 && b.b <= 568 && b.h >= 44 && b.w >= 36) &&
      nav.length === 2 &&
      nav.every((b) => b.t > 568 - 70 && b.h <= 48) &&
      (await page.evaluate(() => !document.querySelector('.topbar') && !document.querySelector('.bottombar'))),
    '320px: every control should be on screen, big enough to tap and clear of the others, with Next and Back small at the bottom: ' +
      JSON.stringify(bar),
  );
  await shot(page, '20-small-reader.png');
  for (let i = 0; i < 10; i++) {
    await tick(page, 3000 + 150 * i);
    await page.click('#next');
    if (await page.isVisible('#sheet')) await page.click('#ans-on');
  }
  await page.click('#stop');
  await page.waitForTimeout(600);
  check((await viewOf(page)) === 'results', 'stopping after ten sentences should show results');
  await noOverflow(page, '320px results');
  await shot(page, '21-small-results.png');
  await ctx.close();
};
