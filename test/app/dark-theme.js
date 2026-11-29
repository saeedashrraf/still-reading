// With no theme chosen, a phone in dark mode gets the dark page and Graphite shows as the theme in use.
// A fresh phone page emulating a dark colour scheme, in the default layout (plain: false).
'use strict';
const { shot, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  // no theme chosen: the device's dark setting decides
  const { ctx, page } = await newPage(browser, {
    plain: false,
    scheme: 'dark',
    init: () => {
      window.__withTitle = true;
      window.__srSkipTitle = false;
    },
  });
  await page.click('#start-sample');
  await page.waitForTimeout(300);
  const d = await page.evaluate(() => ({
    th: document.documentElement.dataset.th || '',
    bg: getComputedStyle(document.body).backgroundColor,
    card: getComputedStyle(document.querySelector('.head h1')).backgroundColor,
  }));
  check(
    d.th === '' && d.bg === 'rgb(18, 20, 24)' && d.card === 'rgb(27, 30, 36)',
    'with no theme chosen, a phone in dark mode should get the dark page: ' + JSON.stringify(d),
  );
  await page.tap('#aa');
  check(
    await page.evaluate(
      () => document.querySelector('#settings [data-th="graphite"]').getAttribute('aria-pressed') === 'true',
    ),
    'and Graphite should show as the theme in use',
  );
  await shot(page, 'T5-dark-default.png');
  await ctx.close();
};
