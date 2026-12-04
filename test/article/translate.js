// Translating as you read in the article reader, with the engine answered for (window.__srTranslate): the tab
// opens the sheet, only reachable languages are offered, the note says what will be downloaded; once started, the
// chunk you are on is shown translated in its place and every other chunk as written; Next and Back move the
// translation along and put the chunk left behind back; the word-by-word sweep runs over the translated words;
// Stop puts everything back; and with the pair saved and the pack here, the tab starts at once.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  console.log('H. translating as you read');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__calls = [];
    window.__srTranslate = (texts, from, to) => {
      window.__calls.push({ texts, from, to });
      return texts.map((t) => to + ': ' + t);
    };
  });
  await addScripts(page, dir, 'article.js');
  await page.evaluate(() => {
    window.__srArticle.open();
    window.__srArticle.step(1);
  });
  const openIt = async () => {
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Translate').click());
    await page.waitForTimeout(150);
  };
  const look = () =>
    sh(page, (r) => {
      const q = (s) => r.querySelector(s);
      return {
        title: q('.sheet h2') ? q('.sheet h2').textContent : '',
        from: q('#tr-from').value,
        froms: q('#tr-from').options.length,
        tos: [...q('#tr-to').options].map((o) => o.value),
        note: q('#tr-note').textContent,
        go: q('#tr-go').textContent,
        stop: !!q('#tr-stop'),
      };
    });
  // the chunks as shown: the current one's words and language, and how many others differ from what was written
  const written = await sh(page, (r) => [...r.querySelectorAll('.chunk')].map((e) => e.textContent));
  const text = () =>
    sh(
      page,
      (r, written) => {
        const all = [...r.querySelectorAll('.chunk')];
        const i = all.findIndex((e) => e.classList.contains('is-current'));
        return {
          i,
          written: written[i],
          shown: all[i].textContent,
          lang: all[i].getAttribute('lang'),
          words: all[i].querySelectorAll('.w').length,
          others: all.filter((e, k) => k !== i && (e.textContent !== written[k] || e.hasAttribute('lang'))).length,
          sheet: window.__srArticle.state().sheet,
          on: r.querySelector('.tab.on') ? r.querySelector('.tab.on').textContent : '',
        };
      },
      written,
    );
  const choose = async (id, value) => {
    await sh(
      page,
      (r, [id, value]) => {
        const s = r.querySelector(id);
        s.value = value;
        s.dispatchEvent(new Event('change'));
      },
      [id, value],
    );
    await page.waitForTimeout(60);
  };
  const step = async (by) => {
    await page.evaluate((by) => {
      window.__t += 5000;
      window.__srArticle.step(by);
    }, by);
    await page.waitForTimeout(120);
  };
  await openIt();
  let v = await look();
  check(
    v.title === 'Translate as you read' && v.froms === 17 && !v.stop,
    'the Translate tab should open the sheet with 17 languages',
  );
  check(
    v.from === 'en' && /downloads one language pack, about 16 MB/.test(v.note) && v.go === 'Download and translate',
    'before the first use the note and the button should say a pack will be downloaded: ' + v.note,
  );
  await choose('#tr-from', 'de');
  v = await look();
  check(
    v.tos.includes('en') && v.tos.includes('fr') && !v.tos.includes('de') && !v.tos.includes('is'),
    'from German, only languages that can be reached should be offered',
  );
  await choose('#tr-to', 'fr');
  check(
    /two language packs \(it goes through English\)/.test((await look()).note),
    'German to French should say it takes two packs',
  );
  await choose('#tr-to', 'en');
  await sh(page, (r) => r.querySelector('#tr-go').click());
  await page.waitForTimeout(200);
  let t = await text();
  check(t.sheet === false && t.on === 'Translate', 'starting should close the sheet and mark the tab');
  check(
    t.shown === 'en: ' + t.written && t.lang === 'en' && t.others === 0,
    'the chunk you are on, and only it, should be shown translated: ' + JSON.stringify(t),
  );
  const first = t;
  await step(1);
  t = await text();
  check(
    t.i === first.i + 1 && t.shown === 'en: ' + t.written && t.others === 0,
    'Next should translate the chunk arrived at and put the one left behind back: ' + JSON.stringify(t),
  );
  await step(-1);
  t = await text();
  check(t.i === first.i && t.shown === first.shown && t.others === 0, 'Back should do the same the other way');
  const calls = await page.evaluate(() => window.__calls);
  check(
    calls.every((c) => c.from === 'de' && c.to === 'en' && c.texts.length === 1) &&
      calls.filter((c) => c.texts[0] === first.written).length === 1,
    'each chunk should be handed over once, with the two languages',
  );
  const before = calls.length;
  await step(1);
  check(
    (await page.evaluate(() => window.__calls.length)) <= before + 1,
    'the chunk ahead should already have been translated',
  );
  // the sweep, word by word, runs over the translated words
  await page.evaluate(() => {
    window.__srArticle.voice().sweep = true;
  });
  await step(1);
  t = await text();
  check(
    t.words === ('en: ' + t.written).split(' ').length && t.shown === 'en: ' + t.written,
    'the word-by-word highlight should run over the translated words: ' + t.words,
  );
  await page.evaluate(() => {
    window.__srArticle.voice().sweep = false;
  });
  await step(1);
  // the sheet again: Stop puts everything back
  await openIt();
  v = await look();
  check(v.stop && v.go === 'Translate as I read', 'while translating, the sheet should offer Stop and stay open');
  await sh(page, (r) => r.querySelector('#tr-stop').click());
  await page.waitForTimeout(100);
  t = await text();
  check(
    t.shown === t.written && t.lang === null && t.others === 0 && t.on === '' && t.sheet === false,
    'Stop should put the text back as it was written: ' + JSON.stringify(t),
  );
  await step(1);
  check((await text()).shown === (await text()).written, 'and it should stay so on the next chunk');
  // the pack is here and the pair chosen: the tab starts at once
  await openIt();
  await page.waitForTimeout(150);
  t = await text();
  check(
    t.sheet === false && t.shown === 'en: ' + t.written,
    'with the pair chosen and the pack here, the tab should start at once',
  );
  check(errors.length === 0, 'translating should raise no errors: ' + errors.join(' | '));
  await ctx.close();
};
