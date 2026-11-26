// Figures: a sentence, a paragraph, and markup inside a label.
'use strict';
const { shot, noOverflow, tick, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // figures: a sentence, a paragraph, a refusal, and a reply that cannot be drawn
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-side', (e) => e.length)) === 2 &&
      (await text(second.page, '#sheet-title')) === 'Fridge against counter' &&
      /Claude's reading of this sentence/.test(await text(second.page, '#sheet-fig')),
    'a sentence should come back as a drawn comparison: ' + (await text(second.page, '#sheet')).slice(0, 160),
  );
  await shot(second.page, '19-figure-compare.png');
  await noOverflow(second.page, 'figure, comparison');
  await second.page.tap('#fig-close');
  for (let k = 0; k < 2; k++) {
    await tick(second.page, 3200);
    await second.page.tap('#next');
  }
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-flow li', (e) => e.length)) === 3 &&
      /paragraph/.test(await text(second.page, '#sheet-fig')),
    'a paragraph should come back as a drawn sequence',
  );
  await shot(second.page, '20-figure-flow.png');
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig =
      '{"kind":"parts","title":"What a loaf is","whole":"A loaf","items":[{"label":"Crust","note":"dry and browned"},{"label":"Crumb","note":"soft and holds the water"},{"label":"<img src=x onerror=window.__pwned=1>"}]}';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-parts li', (e) => e.length)) === 3 &&
      (await second.page.$$eval('#sheet-fig img', (e) => e.length)) === 0 &&
      !(await second.page.evaluate(() => window.__pwned)),
    'markup inside a figure label must be shown as text, never run',
  );
  await shot(second.page, '21-figure-parts.png');
  await second.page.tap('#fig-close');
};
