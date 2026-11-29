// Shared by the reading-aloud checks of the Claude version: a short text pasted into a fresh phone page.
'use strict';
const { file } = require('./app.js');

const TEXT =
  'Bread goes stale faster in the fridge than on the counter. Cold makes the starch set sooner. That is the whole reason.\n\n## What to do\n\nFreeze what you will not eat in two days. Toast it straight from the freezer. It comes back almost fresh.';

/** Returns open(init): a new phone page with `init` run first, the text pasted and opened in the reader. */
const opener = (browser) => async (init) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__srSkipTitle = !window.__withTitle;
    window.__srPlain = true;
  });
  await page.addInitScript(init);
  await page.goto(file);
  await page.waitForTimeout(150);
  await page.tap('#open-paste');
  await page.fill(
    '#paste-text',
    TEXT +
      '\n\n' +
      Array.from(
        { length: 8 },
        (_, i) => `Closing sentence number ${i + 1} is here to make the text long enough to start.`,
      ).join(' '),
  );
  await page.tap('#paste-start');
  await page.waitForTimeout(200);
  return { ctx, page, errors };
};
/** The reader's place and the Listen button's state. */
const st = (page) =>
  page.evaluate(() => ({
    cur: window.__sr.session ? window.__sr.session.cur : -1,
    maxSeen: window.__sr.session ? window.__sr.session.maxSeen : -1,
    label: document.getElementById('listen').textContent,
    hidden: document.getElementById('listen').hidden,
    pressed: document.getElementById('listen').getAttribute('aria-pressed'),
  }));

module.exports = { TEXT, opener, st };
