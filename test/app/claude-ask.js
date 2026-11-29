// Asking Claude from the start page: a busy Claude is reported, the time budget goes into the brief, and the Markdown
// answer is laid out in the reader with any HTML in it shown as text.
// Opens a phone page with the stand-in platform (installPlatform in test/helpers/app-platform.js): window.claude
// answers with ANSWER, keeps a database in window.__db and records every request in window.__calls.
'use strict';
const { shot, noOverflow, viewOf, text, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }, shared) => {
  console.log('B: phone, Claude + database + downloads mocked');
  const { ctx, page, cdp } = await newPage(browser, { platform: true });
  check(
    await page.evaluate(
      () =>
        document.documentElement.classList.contains('has-claude') &&
        document.documentElement.classList.contains('has-downloads'),
    ),
    'page did not notice Claude and file saving',
  );
  check(
    (await page.evaluate(() => window.__sr.sync)) === 'account',
    'page should use the account storage when it is there',
  );

  await page.evaluate(() => {
    window.__mode = 'rate'; // the stand-in Claude now refuses as if rate limited
  });
  await page.fill('#ask-text', 'Why does bread go stale faster in the fridge?');
  await page.click('#ask-start');
  await page.waitForTimeout(250);
  check(
    (await viewOf(page)) === 'home' && /busy right now/.test(await text(page, '#ask-msg')),
    'a busy Claude should be reported on the start page',
  );
  await page.evaluate(() => {
    window.__mode = 'ok';
  });

  // the time budget: "I have 1 min"
  await page.tap('#ask-form .seg[data-seconds="60"]');
  check(
    (await page.evaluate(() =>
      Array.from(document.querySelectorAll('.time-row .seg[aria-pressed="true"]'))
        .map((b) => b.dataset.seconds)
        .join(','),
    )) === '60,60',
    'the time choice should show in both forms',
  );
  await shot(page, '10-ask.png');
  await page.click('#ask-start');
  await page.waitForTimeout(30); // the stand-in takes about 40 ms to answer: still writing here
  check((await viewOf(page)) === 'writing', 'asking should show the writing view');
  await page.waitForTimeout(400); // by now the answer has come and been laid out
  check((await viewOf(page)) === 'reader', 'the answer should open in the reader');
  const first = await page.evaluate(() => window.__calls[window.__calls.length - 1]);
  check(
    Array.isArray(first) &&
      first.length === 1 &&
      /one sentence at a time/.test(first[0].content) &&
      /bread go stale/.test(first[0].content),
    'first question should carry the reading brief and the question',
  );
  check(
    /has 60 seconds and reads about 240 words a minute\. Write close to 220 words/.test(first[0].content),
    'the time budget should be in the brief: ' + first[0].content.slice(-260, -40),
  );
  const dom = await page.evaluate(() => ({
    heads: document.querySelectorAll('#text h2.sub').length,
    items: document.querySelectorAll('#text p.li').length,
    markers: Array.from(document.querySelectorAll('#text .marker'))
      .map((m) => m.textContent)
      .join(''),
    pre: document.querySelectorAll('#text pre.chunk').length,
    img: document.querySelectorAll('#text img, #text script').length,
    xss: window.__xss,
  }));
  check(
    dom.heads === 2 && dom.items === 3 && dom.pre === 1 && dom.markers === '123',
    'Markdown answer not laid out as headings, list and code: ' + JSON.stringify(dom),
  );
  check(dom.img === 0 && dom.xss === undefined, 'HTML inside an answer must be shown as text, never run');
  await page.waitForTimeout(350);
  await shot(page, '11-answer.png');
  await noOverflow(page, 'answer in reader');

  Object.assign(shared, { page, cdp, ctx });
};
