// The reading aids: short lines, wider spacing and focus switch on and off, One sentence per line stacks the
// sentences, touching the text closes the settings, and tapping and keys move the light. Continues from settings.js.
'use strict';
const { st, sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, c0 } = shared;
  const colW = await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width);
  await sh(page, (r) => r.querySelector('#aid-short').click());
  check(
    (await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width)) < colW - 20 &&
      (await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width <= 19 * 15 + 80)),
    'Short lines should narrow the column to about fifteen letter-widths of text',
  );
  await sh(page, (r) => r.querySelector('#aid-short').click());
  check(
    await sh(
      page,
      (r) =>
        parseFloat(getComputedStyle(r.querySelector('.para')).letterSpacing) > 0 &&
        r.querySelector('#aid-wide').getAttribute('aria-pressed') === 'true',
    ),
    'wider spacing should be on to begin with',
  );
  await sh(page, (r) => r.querySelector('#aid-wide').click());
  check(await sh(page, (r) => getComputedStyle(r.querySelector('.para')).letterSpacing === 'normal'), 'and switch off');
  await sh(page, (r) => r.querySelector('#aid-wide').click());
  await sh(page, (r) => r.querySelector('#aid-focus').click());
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await page.waitForTimeout(450); // the fade is a transition: wait for it to end before reading the opacity
  const fo = await sh(page, (r) => ({
    lit: getComputedStyle(r.querySelector('.para.is-lit')).opacity,
    other: getComputedStyle(r.querySelector('.para:not(.is-lit)')).opacity,
    h2: getComputedStyle(r.querySelector('h2')).opacity,
    focus: r.querySelector('.root').dataset.focus,
  }));
  check(
    fo.focus === '1' && fo.lit === '1' && Number(fo.other) < 0.5 && Number(fo.h2) < 0.5,
    'Focus, in the page layout, should keep the paragraph you are in and fade the rest: ' + JSON.stringify(fo),
  );
  const f0 = await st(page);
  await page.evaluate(() => {
    window.__t += 5000;
    window.__srArticle.step(1);
  });
  check((await st(page)).cur === f0.cur + 1, 'in focus, Next should still move one sentence');
  await page.evaluate(() => window.__srArticle.step(-1));
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await sh(page, (r) => r.querySelector('#aid-focus').click());
  await page.waitForTimeout(450);
  check(
    await sh(page, (r) => getComputedStyle(r.querySelector('.para:not(.is-lit)')).opacity === '1'),
    'and switch off, giving the page back',
  );
  await sh(page, (r) => r.querySelector('#layout-stacked').click());
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.root').dataset.layout === 'stacked' &&
        getComputedStyle(r.querySelector('.chunk')).display === 'block' &&
        r.querySelector('#layout-stacked').getAttribute('aria-pressed') === 'true',
    ),
    'One sentence per line should stack the sentences',
  );
  await sh(page, (r) => r.querySelector('#layout-flowing').click());
  await sh(page, (r) => r.querySelector('.page').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  check(await sh(page, (r) => r.querySelector('.panel').hidden), 'touching the text should close the settings');
  await sh(page, (r) => r.querySelectorAll('.chunk')[3].click());
  check((await st(page)).cur === 3, 'tapping a sentence should move the light to it');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(' ');
  await page.keyboard.press('ArrowLeft');
  check((await st(page)).cur === 4 && (await st(page)).clicks > c0, 'arrow keys and space should step');
};
