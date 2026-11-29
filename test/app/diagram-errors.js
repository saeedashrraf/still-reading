// A diagram with a mistake is asked for once more and then drawn; after two failures the page says so and leaves
// nothing behind; a refusal and a reply that is not a figure are reported in words. Continues from diagrams.js.
'use strict';
const { text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // the first reply does not draw; the stand-in sends a good one when the request says it "could not be drawn"
  await second.page.evaluate(() => {
    window.__figCalls = 0;
    window.__fig = (p) => {
      window.__figCalls++;
      return JSON.stringify({
        kind: 'diagram',
        title: 'Second try',
        code: /could not be drawn/.test(p)
          ? 'flowchart TD\n  A[Bread cools] --> B[Starch sets]'
          : 'flowchart TD\n  A[[[ --> ???',
      });
    };
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  check(
    (await second.page.evaluate(() => window.__figCalls)) === 2 &&
      /Starch sets/.test(await text(second.page, '#sheet-fig svg')),
    'a diagram with a mistake in it should be asked for again and then drawn',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__figCalls = 0;
    window.__fig = () => {
      window.__figCalls++;
      return JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n  A[[[ --> ???' });
    };
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page
    .waitForFunction(() => /could not be drawn/.test(document.getElementById('sheet-prompt').textContent), null, {
      timeout: 20000,
    })
    .catch(() => {});
  check(
    (await second.page.evaluate(() => window.__figCalls)) === 2 &&
      /could not be drawn/.test(await text(second.page, '#fig-msg')) &&
      !(await second.page.isVisible('#sheet-fig')) &&
      (await second.page.evaluate(() => document.querySelectorAll('body > [id^="dsrfig"], body > svg').length)) === 0,
    'after two failures it should stop and say so, leaving nothing behind on the page',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = '{"kind":"none","why":"It states one plain fact."}';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    /nothing here that a figure would make clearer\. It states one plain fact\./.test(
      await text(second.page, '#fig-msg'),
    ) && !(await second.page.isVisible('#sheet-fig')),
    'when a picture would not help, the page should say so',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = 'I would draw a circle.';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    /could be drawn/.test(await text(second.page, '#fig-msg')),
    'a reply that is not a figure should be refused in plain words',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = null;
  });
};
