// Moving through the text: marking by tapping, swipes of every length.
'use strict';
const { shot, noOverflow, sess, tick, text, swipe } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, timeFor, cdp } = shared;
  // marking: tap the sentence you are on, tap again to unmark
  await page.tap('.chunk[data-i="0"]');
  check(
    (await sess(page)).notes === 1 && (await text(page, '#noted-chip')) === '1 note',
    'tapping the current sentence should mark it',
  );
  check(
    await page.evaluate(() => document.querySelector('.chunk[data-i="0"]').classList.contains('is-noted')),
    'a marked sentence should show its mark',
  );
  await page.tap('.chunk[data-i="0"]');
  check((await sess(page)).notes === 0 && !(await page.isVisible('#noted-chip')), 'tapping again should unmark');
  await page.tap('.chunk[data-i="0"]');

  for (const [k, len] of [
    [0, 60],
    [1, 420],
    [2, 90],
    [3, 250],
  ]) {
    await tick(page, timeFor(k, true));
    await swipe(cdp, 195, 560, 560 - len);
    await page.waitForTimeout(60);
    check((await sess(page)).cur === k + 1, `a swipe of ${len}px should move exactly one sentence`);
  }
  await swipe(cdp, 195, 300, 520);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 3, 'swipe down should go back one sentence');
  await swipe(cdp, 195, 520, 400);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 4, 'swipe up should return');
  await swipe(cdp, 195, 500, 490);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 4, 'a tiny drag should not move the page');
  // a tap straight after a swipe must still register (the browser used to swallow it)
  await page.tap('.chunk[data-i="2"]');
  check(
    (await sess(page)).notes === 2 && (await sess(page)).cur === 4,
    'tapping a sentence already read should mark it without moving',
  );
  await page.waitForTimeout(450);
  await shot(page, '02-reader.png');
  await noOverflow(page, 'reader');
};
