// The on-device translator's plumbing in the article reader, against a stand-in for its downloads
// (test/helpers/translate-stand-in.js): the engine's two files and a pack's three are fetched once and kept, the
// engine starts in a worker and translates the chunk you are on, a pair without its own pack goes through English with
// two packs, a second visit downloads nothing, a page that allows no worker runs the engine itself, and a download
// that fails says so. The real engine is not run here.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');
const { standIn } = require('../helpers/translate-stand-in.js');

module.exports = async ({ browser, base }) => {
  console.log('I. the translator, downloading and starting');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const asked = await standIn(ctx);
  const start = async (before) => {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + '/news');
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
    });
    if (before) await page.evaluate(before);
    await addScripts(page, dir, 'article.js');
    await page.evaluate(() => {
      window.__srArticle.open();
      window.__srArticle.step(1);
    });
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Translate').click());
    await page.waitForTimeout(150);
    return { page, errors };
  };
  const choose = (page, from, to) =>
    sh(
      page,
      (r, [from, to]) => {
        const set = (id, value) => {
          r.querySelector(id).value = value;
          r.querySelector(id).dispatchEvent(new Event('change'));
        };
        set('#tr-from', from);
        set('#tr-to', to);
      },
      [from, to],
    );
  // presses the button and waits for translating to start (the sheet closes and the chunk changes) or to fail
  const go = async (page) => {
    await sh(page, (r) => r.querySelector('#tr-go').click());
    await page.waitForFunction(() => {
      const r = window.__srArticle.shadow;
      const cur = r.querySelector('.chunk.is-current');
      const going = r.querySelector('#tr-go') && /^Downloading$/.test(r.querySelector('#tr-go').textContent);
      return cur.hasAttribute('lang') || (window.__srArticle.state().sheet && !going);
    });
    await page.waitForTimeout(100);
    return sh(page, (r) => ({
      out: r.querySelector('.chunk.is-current').hasAttribute('lang')
        ? r.querySelector('.chunk.is-current').textContent
        : null,
      note: r.querySelector('#tr-note') ? r.querySelector('#tr-note').textContent : '',
      go: r.querySelector('#tr-go') ? r.querySelector('#tr-go').textContent : '',
    }));
  };
  const count = (re) => asked.filter((u) => re.test(u)).length;

  let { page, errors } = await start();
  await choose(page, 'de', 'en');
  await page.waitForTimeout(80);
  const para = await sh(page, (r) => r.querySelector('.chunk.is-current').textContent);
  let v = await go(page);
  check(
    v.out === '[deen worker] ' + para,
    'German to English should run in a worker with the one pack: ' + JSON.stringify(v),
  );
  check(
    count(/bergamot-translator@0\.4\.9\/worker\/bergamot-translator-worker\.(js|wasm)$/) === 2 &&
      count(/0\.3\.3\/registry\.json$/) === 1 &&
      count(/0\.3\.3\/deen\/(model|lex|vocab)\.deen/) === 3 &&
      asked.length === 6,
    'it should fetch the engine (2 files), the registry and the pack (3 files), and nothing else: ' + asked.length,
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Translate').click());
  await page.waitForTimeout(150);
  const after = await sh(
    page,
    (r) => r.querySelector('#tr-note').textContent + '|' + r.querySelector('#tr-go').textContent,
  );
  check(
    /on this device.*\|Translate as I read$/.test(after),
    'afterwards the pack should count as on this device: ' + after,
  );
  await choose(page, 'de', 'fr');
  await page.waitForTimeout(80);
  v = await go(page);
  check(v.out === '[deen>enfr worker] ' + para, 'German to French should go through English: ' + JSON.stringify(v));
  check(
    asked.length === 9 && count(/\/enfr\//) === 3,
    'only the second pack should be fetched for it: ' + asked.length,
  );
  check(errors.length === 0, 'the worker should raise no errors: ' + errors.join(' | '));
  await page.close();

  // a second visit to the site: the files are kept (the chosen pair is not, without a place to save settings)
  ({ page, errors } = await start());
  await choose(page, 'de', 'fr');
  await page.waitForTimeout(80);
  const kept = await sh(
    page,
    (r) => r.querySelector('#tr-note').textContent + '|' + r.querySelector('#tr-go').textContent,
  );
  check(
    /on this device.*\|Translate as I read$/.test(kept),
    'on a second visit the packs should count as on this device: ' + kept,
  );
  v = await go(page);
  check(v.out === '[deen>enfr worker] ' + para, 'and translate as before: ' + JSON.stringify(v));
  check(asked.length === 9, 'with nothing downloaded again: ' + asked.length);
  await page.close();

  // a site that allows no worker made from downloaded text
  ({ page, errors } = await start(() => {
    window.Worker = function () {
      throw new Error('blocked');
    };
  }));
  await choose(page, 'de', 'fr');
  await page.waitForTimeout(80);
  v = await go(page);
  check(v.out === '[deen>enfr page] ' + para, 'without workers the engine should run on the page itself: ' + v.out);
  check(errors.length === 0, 'that should raise no errors: ' + errors.join(' | '));

  // a pack that will not download
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Translate').click());
  await page.waitForTimeout(150);
  await choose(page, 'en', 'de');
  await ctx.route('https://storage.googleapis.com/**/ende/**', (route) => route.abort());
  await page.waitForTimeout(80);
  v = await go(page);
  check(
    v.out === '[deen>enfr page] ' + para && /download did not finish/.test(v.note) && v.go === 'Download and translate',
    'a failed download should say so, offer to try again and leave the earlier pair translating: ' + JSON.stringify(v),
  );
  await ctx.close();
};
