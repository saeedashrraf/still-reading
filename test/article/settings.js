// The settings panel (Aa) of the article reader: the same rows as the Claude version, fitting a phone, the clicks
// switch and the text sizes with their limits. Continues from help.js.
'use strict';
const { st, sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  const c0 = (await st(page)).clicks;
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  check(
    await sh(
      page,
      (r) =>
        !r.querySelector('.panel').hidden &&
        (() => {
          const rows = [...r.querySelectorAll('.panel .set > span:first-child')].map((x) => x.textContent).join();
          return (
            rows === 'Theme,Accent,Text size,Layout,Voice,Reading aids,Highlight,Highlight speed,Clicks' ||
            (rows === 'Theme,Accent,Text size,Layout,Reading aids,Highlight,Highlight speed,Clicks' &&
              /Reading aloud is not offered/.test(r.querySelector('.set-note').textContent))
          );
        })(),
    ),
    'Aa should open the same settings as the Claude version: text size, layout, voice or a note, clicks',
  );
  check(
    await sh(page, (r) => {
      const p = r.querySelector('.panel').getBoundingClientRect();
      return p.left >= 0 && p.right <= 390;
    }),
    'the settings should fit a phone',
  );
  await sh(page, (r) => r.querySelector('#sound-toggle').click());
  check(
    !(await st(page)).sound &&
      (await sh(
        page,
        (r) =>
          r.querySelector('#sound-toggle').textContent === 'Sound off' &&
          r.querySelector('#sound-toggle').getAttribute('aria-pressed') === 'false',
      )),
    'Clicks should turn the sound off',
  );
  await sh(page, (r) => r.querySelector('#size-up').click());
  check(
    await sh(page, (r) => getComputedStyle(r.querySelector('.para')).fontSize === '20.8px'),
    'A+ should make the text one step larger',
  );
  for (let i = 0; i < 5; i++) await sh(page, (r) => r.querySelector('#size-up').click());
  check(
    await sh(
      page,
      (r) =>
        getComputedStyle(r.querySelector('.para')).fontSize === '25px' &&
        r.querySelector('#size-up').disabled &&
        !r.querySelector('#size-down').disabled,
    ),
    'the size should stop at the largest step',
  );
  for (let i = 0; i < 9; i++) await sh(page, (r) => r.querySelector('#size-down').click());
  check(
    await sh(
      page,
      (r) => getComputedStyle(r.querySelector('.para')).fontSize === '13px' && r.querySelector('#size-down').disabled,
    ),
    'and go down to 13 px, two steps smaller than before',
  );
  for (let i = 0; i < 4; i++) await sh(page, (r) => r.querySelector('#size-up').click());
  Object.assign(shared, { c0 });
};
