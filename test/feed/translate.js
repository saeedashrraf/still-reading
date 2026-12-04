// Translating as you read in the feed reader, with the engine answered for (window.__srTranslate): each post with
// text has a Translate button; once started, the sentence you are on is shown translated in its place and every
// other sentence as written; Next and Back move the translation along; the pair is saved with the other settings;
// Stop puts everything back; and a held word shows its meaning and can be saved to the words to learn.
'use strict';
const { open, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');
const { wordPlace, hold } = require('../helpers/hold.js');

module.exports = async ({ browser }) => {
  console.log('Translating as you read');
  const { page, errors } = await open(browser, 'x.html', 'x', { width: 390, height: 844 });
  await page.evaluate(() => {
    window.__calls = [];
    window.__srTranslate = (texts, from, to) => {
      window.__calls.push({ texts, from, to });
      return texts.map((t) => to + ': ' + t);
    };
  });
  const written = await sh(page, (r) => [...r.querySelectorAll('.s')].map((e) => e.textContent));
  const tapTranslate = async (i) => {
    await sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('[data-id="translate"]').click(), i);
    await page.waitForTimeout(150);
  };
  const tap = async (i) => {
    await sh(page, (r, i) => r.querySelectorAll('.bottom .btn')[i].click(), i);
    await page.waitForTimeout(150);
  };
  const text = () =>
    sh(
      page,
      (r, written) => {
        const all = [...r.querySelectorAll('.s')];
        const i = all.findIndex((e) => e.classList.contains('cur'));
        return {
          i,
          written: written[i],
          shown: i < 0 ? null : all[i].textContent,
          lang: i < 0 ? null : all[i].getAttribute('lang'),
          others: all.filter((e, k) => k !== i && (e.textContent !== written[k] || e.hasAttribute('lang'))).length,
          sheet: !r.querySelector('.sheet').hidden,
        };
      },
      written,
    );
  check(
    await sh(page, (r) =>
      [...r.querySelectorAll('.post')].slice(0, 3).every((p) => p.querySelector('[data-id="translate"]')),
    ),
    'each post with text should have a Translate button',
  );
  await tap(2);
  await tapTranslate(0);
  const v = await sh(page, (r) => ({
    title: r.querySelector('.sheet h2').textContent,
    go: r.querySelector('#tr-go').textContent,
    stop: !!r.querySelector('.sheet [data-id="tr-stop"]'),
  }));
  check(
    v.title === 'Translate as you read' && v.go === 'Download and translate' && !v.stop,
    'the button should open the sheet: ' + JSON.stringify(v),
  );
  await sh(page, (r) => {
    const set = (id, value) => {
      r.querySelector(id).value = value;
      r.querySelector(id).dispatchEvent(new Event('change'));
    };
    set('#tr-from', 'en');
    set('#tr-to', 'de');
    r.querySelector('#tr-go').click();
  });
  await page.waitForTimeout(200);
  let t = await text();
  check(
    !t.sheet && t.i >= 0 && t.shown === 'de: ' + t.written && t.lang === 'de' && t.others === 0,
    'the sentence you are on, and only it, should be shown translated: ' + JSON.stringify(t),
  );
  const first = t;
  await tap(2);
  t = await text();
  check(
    t.i === first.i + 1 && t.shown === 'de: ' + t.written && t.others === 0,
    'Next should translate the sentence arrived at and put the one left behind back: ' + JSON.stringify(t),
  );
  await tap(0);
  t = await text();
  check(t.i === first.i && t.shown === first.shown && t.others === 0, 'Back should do the same the other way');
  const calls = await page.evaluate(() => window.__calls);
  check(
    calls.every((c) => c.from === 'en' && c.to === 'de') &&
      calls.filter((c) => c.texts[0] === first.written).length === 1,
    'each sentence should be handed over once, with the two languages',
  );
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('still-reading-feed:v1') || '{}').translate);
  check(saved && saved.from === 'en' && saved.to === 'de', 'the pair should be saved with the other settings');
  await tapTranslate(0);
  check((await text()).sheet, 'while translating, the button should open the sheet and leave it open');
  await sh(page, (r) => r.querySelector('.sheet [data-id="tr-stop"]').click());
  await page.waitForTimeout(100);
  t = await text();
  check(
    !t.sheet && t.shown === t.written && t.lang === null && t.others === 0,
    'Stop should put the posts back as they were written: ' + JSON.stringify(t),
  );
  // holding a word: its meaning beside it, saved to the words to learn, and the reader stays where it is
  const place = await wordPlace(page, '__srFeed', '.s.cur', 0, 1);
  await hold(page, place, 650);
  const b = await sh(page, (r) => {
    const w = r.querySelector('#wb');
    return w && { word: w.querySelector('.wb-word').textContent, mean: w.querySelector('.wb-mean').textContent };
  });
  check(b && b.mean === 'de: ' + b.word, 'a held word should show its meaning: ' + JSON.stringify(b));
  check((await text()).i === t.i, 'holding a word should not move the reader');
  await sh(page, (r) => r.querySelector('.wb-save').click());
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('still-reading-feed:v1') || '{}').words);
  check(
    kept && kept.length === 1 && kept[0].word === b.word && kept[0].meaning === b.mean && kept[0].to === 'de',
    'Save should keep the word with the other settings: ' + JSON.stringify(kept),
  );
  await tapTranslate(0);
  const label = await sh(page, (r) => r.querySelector('.sheet [data-id="tr-words"]').textContent);
  await sh(page, (r) => r.querySelector('.sheet [data-id="tr-words"]').click());
  await page.waitForTimeout(100);
  check(
    label === 'Words to learn (1)' && (await sh(page, (r) => r.querySelectorAll('.wl-row').length)) === 1,
    'the Translate sheet should lead to the saved words: ' + label,
  );
  check(errors.length === 0, 'translating should raise no errors: ' + errors.join(' | '));
  await page.context().close();
};
