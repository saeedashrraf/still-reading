// The Translate sheet of the article reader, with the engine answered for (window.__srTranslate): the tab opens it
// for the lit paragraph, the two languages can be chosen and only reachable ones are offered, the note says what
// will be downloaded, the translation is shown, the pair is saved, and with the pack here the next paragraph is
// translated at once.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  console.log('H. translating a paragraph');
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
    await page.waitForTimeout(120);
  };
  const look = () =>
    sh(page, (r) => {
      const q = (s) => r.querySelector(s);
      return {
        title: q('.sheet h2') ? q('.sheet h2').textContent : '',
        from: q('#tr-from').value,
        to: q('#tr-to').value,
        froms: q('#tr-from').options.length,
        tos: [...q('#tr-to').options].map((o) => o.value),
        note: q('#tr-note').textContent,
        go: q('#tr-go').textContent,
        off: q('#tr-go').disabled,
        out: q('#tr-out').hidden ? null : q('#tr-out').textContent,
        lang: q('#tr-out').lang,
      };
    });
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
  await openIt();
  let v = await look();
  check(
    v.title === 'Translate this paragraph' && v.froms === 17,
    'the Translate tab should open the sheet with 17 languages',
  );
  check(v.from === 'en' && v.out === null, 'an English page should start from English, with nothing translated yet');
  check(
    /downloads one language pack, about 16 MB/.test(v.note) && v.go === 'Download and translate' && !v.off,
    'before the first use the note and the button should say a pack will be downloaded: ' + v.note,
  );
  await choose('#tr-from', 'de');
  v = await look();
  check(
    v.tos.includes('en') && v.tos.includes('fr') && !v.tos.includes('de') && !v.tos.includes('is'),
    'from German, only languages that can be reached should be offered',
  );
  await choose('#tr-to', 'fr');
  v = await look();
  check(
    /two language packs \(it goes through English\)/.test(v.note),
    'German to French should say it takes two packs',
  );
  await choose('#tr-to', 'en');
  const para = await sh(page, (r) => r.querySelector('.para.is-lit').textContent.trim());
  await sh(page, (r) => r.querySelector('#tr-go').click());
  await page.waitForTimeout(150);
  v = await look();
  const calls = await page.evaluate(() => window.__calls);
  check(
    calls.length === 1 && calls[0].from === 'de' && calls[0].to === 'en' && calls[0].texts[0] === para,
    'the lit paragraph should be handed over whole, with the two languages',
  );
  check(v.out === 'en: ' + para && v.lang === 'en', 'the translation should be shown, marked with its language');
  check(
    v.go === 'Translate' && /on this device/.test(v.note),
    'afterwards the note should say the pack is on this device',
  );
  const clockBefore = await page.evaluate(() => window.__srArticle.state().sheet);
  await sh(page, (r) => r.querySelector('#tr-close').click());
  check(
    clockBefore === true && (await page.evaluate(() => window.__srArticle.state().sheet)) === false,
    'Back to the text should close the sheet',
  );
  await page.evaluate(() => window.__srArticle.step(1));
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.__srArticle.step(1);
  });
  const para2 = await sh(page, (r) => r.querySelector('.para.is-lit').textContent.trim());
  await openIt();
  await page.waitForTimeout(150);
  v = await look();
  check(
    v.from === 'de' && v.to === 'en' && v.out === 'en: ' + para2 && para2 !== para,
    'with the pair saved and the pack here, the next paragraph should be translated at once',
  );
  check(errors.length === 0, 'translating should raise no errors: ' + errors.join(' | '));
  await ctx.close();
};
