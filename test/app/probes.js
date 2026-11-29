// Reading the sample text to the end with a stretch off pace: the probe sheet, Take me back, a jump forward by
// tapping, the "I drifted" button, and time away from the page. Continues from settings.js.
// Sentences in offSet (from home.js) are read too fast until the reader has gone back once; the rest at a steady pace.
'use strict';
const { shot, viewOf, sess, tick, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, offSet, timeFor } = shared;
  let wentBack = false,
    shotProbe = false,
    shotRewind = false,
    pressedDrift = false,
    jumped = false,
    away = false,
    guard = 0;
  const log = [];
  // One pass per Next; the guard only stops a broken page from looping for ever.
  while (guard++ < 200) {
    if ((await viewOf(page)) !== 'reader') break;
    const st = await sess(page);
    if (st.cur === 24 && !jumped && st.cur > st.maxSeen) {
      jumped = true;
      await page.tap('.chunk[data-i="26"]');
      await page.waitForTimeout(60);
      check((await sess(page)).cur === 26, 'tapping a sentence further down should jump to it');
      continue;
    }
    if (st.cur === 28 && !pressedDrift) {
      pressedDrift = true;
      await page.click('#drifted');
      log.push('self at 29 -> ' + (await text(page, '#sheet-body')));
      check(!(await page.isVisible('#rw-explain')), 'no Claude: the rewording offer should not appear');
      check(
        (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'rw-back',
        'the question sheet should take keyboard focus',
      );
      await page.click('#rw-stay');
      continue;
    }
    if (st.cur === 31 && !away && st.cur > st.maxSeen) {
      // leaving the page mid-sentence sets that sentence aside. A headless tab cannot be hidden for real, so
      // document.hidden is made true for one visibilitychange, then the fake clock moves 20 s while "away".
      away = true;
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      });
      await tick(page, 20000);
      await page.click('#next');
      continue;
    }
    // off pace only on the first pass through offSet and only until the reader has gone back once
    const firstPass = st.cur > st.maxSeen;
    const attentive = !(offSet.has(st.cur) && firstPass && !wentBack);
    await tick(page, timeFor(st.cur, attentive));
    await page.click('#next');
    if (await page.isVisible('#sheet')) {
      if (!shotProbe) {
        await page.waitForTimeout(250); // the sheet slides in: let it settle before the screenshot
        await shot(page, '04-question.png');
        shotProbe = true;
      }
      const wasOff = offSet.has(st.cur) && !wentBack;
      log.push(`asked after sentence ${st.cur + 1} (${wasOff ? 'drifting' : 'attentive'})`);
      await page.click(wasOff ? '#ans-off' : '#ans-on');
      if (await page.isVisible('#sheet')) {
        log.push('  offer: ' + (await text(page, '#sheet-body')));
        if (!shotRewind) {
          await page.waitForTimeout(250);
          await shot(page, '05-take-me-back.png');
          shotRewind = true;
        }
        if (!wentBack) {
          wentBack = true;
          await page.click('#rw-back');
          log.push('  went back to sentence ' + ((await sess(page)).cur + 1));
        } else await page.click('#rw-stay');
      }
    }
  }
  console.log('  ' + log.join('\n  '));
  await page.waitForTimeout(250); // the results view is filled after the last Next
  Object.assign(shared, { wentBack });
};
