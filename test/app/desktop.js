// A desktop with keyboard and wheel and no touch: Space and the arrows move, N marks, D opens the drift sheet, and
// one wheel gesture moves exactly one sentence. A fresh 1280 by 800 page on the sample text.
'use strict';
const { shot, noOverflow, sess, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const { ctx, page } = await newPage(browser, { width: 1280, height: 800, touch: false });
  await noOverflow(page, 'desktop home');
  await page.click('#start-sample');
  await page.waitForTimeout(250);
  const cur = () => page.evaluate(() => window.__sr.session.cur);
  await page.keyboard.press('Space');
  check((await cur()) === 1, 'Space should move on');
  await page.keyboard.press('ArrowRight');
  check((await cur()) === 2, 'Right arrow should move on');
  await page.keyboard.press('ArrowLeft');
  check((await cur()) === 1, 'Left arrow should go back');
  await page.keyboard.press('ArrowDown');
  check((await cur()) === 2, 'Down arrow should move on');
  await page.keyboard.press('n');
  check((await sess(page)).notes === 1, 'N should mark the sentence');
  await page.mouse.move(640, 400);
  // a wheel gesture ends after 160 ms without wheel events: 40 ms apart is one gesture, 260 ms is a new one
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(40);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(40);
  check((await cur()) === 3, 'a wheel gesture should move exactly one sentence, got ' + (await cur()));
  await page.waitForTimeout(260);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(260);
  check((await cur()) === 2, 'wheel up should go back one sentence');
  await page.click('.chunk[data-i="0"]');
  check((await sess(page)).notes === 2 && (await cur()) === 2, 'clicking a read sentence should mark it');
  await page.keyboard.press('d');
  check(await page.isVisible('#sheet'), 'D should open the drift sheet');
  await page.keyboard.press('Enter');
  check(!(await page.isVisible('#sheet')), 'Enter on the focused sheet button should close it');
  await page.waitForTimeout(300);
  await shot(page, '22-desktop-reader.png');
  await ctx.close();
};
