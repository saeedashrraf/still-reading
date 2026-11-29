// Draw here: a figure the reader can draw is asked for and drawn as numbered steps, an answer that is not a figure is
// said plainly, and a refused key is reported and forgotten. Continues from answers.js; window.__badFig and
// window.__fail make the stand-in Claude misbehave.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { tab, page, c } = shared;
  await tab('Help');
  await sh(page, (r) => r.querySelector('#help-draw').click());
  await sh(page, (r) => r.querySelector('#ask-here').click());
  await page.waitForTimeout(80);
  c = await page.evaluate(() => window.__calls);
  check(
    c.length === 3 &&
      c[2].model === 'claude-haiku-4-5' &&
      /Reply with one JSON object/.test(c[2].content) &&
      !/artifact/.test(c[2].content),
    'Draw here should ask for a figure the reader can draw, on the model that answered before',
  );
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.card h2').textContent === 'From vote to bridge' &&
        r.querySelectorAll('.fig .box').length === 3 &&
        r.querySelectorAll('.fig .arrow').length === 2 &&
        /1\. Council votes/.test(r.querySelector('.fig .box').textContent),
    ),
    'the figure should be drawn as numbered steps',
  );
  check(
    await sh(page, (r) => {
      const f = r.querySelector('.fig').getBoundingClientRect();
      return f.left >= 0 && f.right <= 390;
    }),
    'the figure should fit the screen',
  );
  await page.evaluate(() => {
    window.__badFig = true;
  });
  await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Ask again').click());
  await sh(page, (r) => r.querySelector('#ask-here').click());
  await page.waitForTimeout(80);
  check(
    await sh(
      page,
      (r) =>
        /not in a form this reader can draw/.test(r.querySelector('.card').textContent) && !r.querySelector('.fig'),
    ),
    'an answer that is not a figure should be said plainly, not drawn',
  );
  await page.evaluate(() => {
    window.__fail = true;
  });
  await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Ask again').click());
  await sh(page, (r) => r.querySelector('#ask-here').click());
  await page.waitForTimeout(80);
  check(
    await sh(page, (r) => /did not accept the key/.test(r.querySelector('.card').textContent)),
    'a refused key should be reported',
  );
  await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Try again').click());
  await sh(page, (r) => r.querySelector('#ask-here').click());
  await page.waitForTimeout(50);
  check(
    await sh(page, (r) => /Connect Claude/.test(r.querySelector('.card h2').textContent)),
    'and a refused key should be forgotten, so that a new one can be given',
  );
  await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Cancel').click());
};
