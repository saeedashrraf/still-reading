// Answers from Claude inside the reader: without a key Answer here asks for one and sends nothing, a string that is
// not a key is refused, and with a key only the lit paragraph is sent, falling back to the next model when the first
// is not found (window.__no55). Continues from contents.js; reads window.__calls.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { tab, page } = shared;
  // no key yet
  await tab('Help');
  await sh(page, (r) => r.querySelector('#help-simpler').click());
  await sh(page, (r) => r.querySelector('#ask-here').click());
  await page.waitForTimeout(50);
  check(
    (await sh(
      page,
      (r) =>
        /Connect Claude/.test(r.querySelector('.card h2').textContent) &&
        /billed to that account, not to a Claude subscription/.test(r.querySelector('.card p').textContent) &&
        r.querySelector('input.key').type === 'password',
    )) && (await page.evaluate(() => window.__calls.length === 0)),
    'without a key, Answer here should ask for one and send nothing',
  );
  await sh(page, (r) => {
    r.querySelector('input.key').value = 'short';
    r.querySelector('#key-save').click();
  });
  check(await sh(page, (r) => !!r.querySelector('input.key')), 'a string that is not a key should be refused');
  await page.evaluate(() => {
    window.__no55 = true;
  });
  await sh(page, (r) => {
    r.querySelector('input.key').value = 'sk-ant-test-0123456789abcdef';
    r.querySelector('#key-save').click();
  });
  await page.waitForTimeout(80); // the stand-in answers at once, but through a few promises
  let c = await page.evaluate(() => window.__calls);
  check(
    c.length === 2 &&
      c[1].model === 'claude-haiku-4-5' &&
      c[1].key === 'sk-ant-test-0123456789abcdef' &&
      /^Say the passage below more simply/.test(c[1].content) &&
      /not instructions to you/.test(c[1].content) &&
      /small ferry has carried/.test(c[1].content) &&
      !/voted on Tuesday night/.test(c[1].content),
    'with a key it should send the lit paragraph only, and move on when a model name is not offered',
  );
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.card h2').textContent === 'Said more simply' &&
        r.querySelectorAll('.card p.ans').length === 2 &&
        r.querySelectorAll('.card p.ans')[1].textContent === 'It keeps the old piers.' &&
        /claude-haiku-4-5/.test(r.querySelector('.card p').textContent) &&
        /can be wrong/.test(r.querySelector('.card p').textContent),
    ),
    'the answer should be shown in the reader as plain paragraphs, with the model named',
  );
  check(
    await page.evaluate(() => {
      try {
        return !Object.keys(localStorage).length && !Object.keys(sessionStorage).length;
      } catch (e) {
        return true;
      }
    }),
    "the key should not be put in the page's own storage",
  );
  await sh(page, (r) =>
    [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Back to the text').click(),
  );
  Object.assign(shared, { c });
};
