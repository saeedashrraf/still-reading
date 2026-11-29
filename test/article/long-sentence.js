// A long sentence in the thread, cut where a clause ends and shown as parts of one card, and Keep whole.
// A fresh page on test/fixtures/long.html in the default layout.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/long');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
  });
  await addScripts(page, dir, 'article.js');
  await page.evaluate(() => window.__srArticle.open());
  for (let k = 0; k < 20 && !(await sh(page, (r) => !!r.querySelector('.chunk.grp.is-current'))); k++)
    await page.evaluate(() => {
      window.__t += 6000;
      window.__srArticle.step(1);
    });
  await page.waitForTimeout(300);
  const g1 = await sh(page, (r) => {
    const g = [...r.querySelectorAll('.chunk.grp')];
    return {
      n: g.length,
      cur: g.findIndex((e) => e.classList.contains('is-current')),
      hd: g[0] && g[0].dataset.hd,
      radius: g.length
        ? [getComputedStyle(g[0]).borderTopLeftRadius, getComputedStyle(g[g.length - 1]).borderBottomLeftRadius].join()
        : '',
      gap: g.length ? Math.round(g[1].getBoundingClientRect().top - g[0].getBoundingClientRect().bottom) : -1,
      ink: g.length ? getComputedStyle(g[0]).color : '',
      grey: g.length ? getComputedStyle(g[1]).color : '',
    };
  });
  check(
    g1.n === 2 &&
      g1.cur === 0 &&
      /part 1 of 2/.test(g1.hd) &&
      g1.radius === '18px,18px' &&
      g1.gap === 0 &&
      g1.ink !== g1.grey,
    'a 50-word sentence should be one card in two parts, the first in ink: ' + JSON.stringify(g1),
  );
  await page.screenshot({ path: '/home/claude/article-thread-long.jpg', type: 'jpeg', quality: 85 });
  await page.evaluate(() => {
    window.__t += 6000;
    window.__srArticle.step(1);
  });
  const g2 = await sh(page, (r) => {
    const g = [...r.querySelectorAll('.chunk.grp')];
    return { n: g.length, cur: g.findIndex((e) => e.classList.contains('is-current')), hd: g[0] && g[0].dataset.hd };
  });
  check(
    g2.n === 2 && g2.cur === 1 && /part 2 of 2/.test(g2.hd),
    'Next should move to the second part, in the same card: ' + JSON.stringify(g2),
  );
  await page.evaluate(() => {
    window.__t += 6000;
    window.__srArticle.step(1);
  });
  check(await sh(page, (r) => !r.querySelector('.chunk.grp')), 'leaving the sentence should close it back into rows');
  check(errors.length === 0, 'no errors with long sentences: ' + errors.join(' / '));
  await ctx.close();
};
