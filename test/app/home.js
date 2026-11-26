// The start page without Claude: asking, a too-short paste, opening the sample text.
'use strict';
const { shot, noOverflow, viewOf, text, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');
const C = require('../helpers/core.js');

module.exports = async ({ browser }, shared) => {
  console.log('A: phone, no Claude');
  const { ctx, page, cdp } = await newPage(browser, {});
  await noOverflow(page, 'home');
  await shot(page, '01-home.png');
  check(/Nothing yet/.test(await text(page, '#profile')), 'profile should start empty');

  await page.fill('#ask-text', 'Why is the sky blue?');
  await page.click('#ask-start');
  await page.waitForTimeout(200);
  check(
    (await viewOf(page)) === 'home' && /cannot reach Claude/.test(await text(page, '#ask-msg')),
    'ask without Claude should explain and stay on the start page',
  );
  check(!(await page.isVisible('#help')), 'Help should be hidden when Claude is not reachable');

  await page.click('#open-paste');
  await page.fill('#paste-text', 'One sentence only. And a second one here.');
  await page.click('#paste-start');
  check(/needs at least twelve/.test(await text(page, '#paste-msg')), 'paste: no too-short message');
  await page.click('#paste-back');

  await page.click('#start-sample');
  await page.waitForTimeout(250);
  check(
    await page.evaluate(
      () =>
        !document.getElementById('text').classList.contains('stacked') &&
        !!document.querySelector('#text .head h1') &&
        /^Sample text, \d+ sentences$/.test(document.querySelector('#text .kicker').textContent) &&
        document.querySelectorAll('#text p.is-here').length === 1,
    ),
    'the reader should open as set paragraphs under a title block, with the paragraph you are in marked',
  );
  check(
    /an average reader about \d:\d\d/.test(await text(page, '#text .hint')),
    'first session should predict for an average reader: ' + (await text(page, '#text .hint')).slice(0, 70),
  );
  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const med = C.median(loads);
  const rng = C.mulberry32(42);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const mu = Math.log(60 / 260);
  const offSet = new Set([14, 15, 16, 17, 18, 19]);
  const timeFor = (i, attentive) =>
    350 +
    1000 *
      (attentive
        ? Math.exp(mu + Math.log(loads[i]) + 0.2 * gauss())
        : Math.exp(mu + Math.log(med) + Math.log(0.55) + 0.25 * gauss()));

  Object.assign(shared, { page, timeFor, cdp, offSet, ctx });
};
