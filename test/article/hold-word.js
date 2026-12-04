// Holding a word in the article reader, with the engine answered for (window.__srTranslate): before any languages
// are chosen the bubble says so; afterwards a held word shows its meaning beside it and can be saved; holding does
// not move the reader, a tap still does, and a finger that slides is not a hold; a chunk shown translated is left
// alone; and the saved words are listed from the Translate sheet, where they can be taken out again.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');
const { wordPlace, hold } = require('../helpers/hold.js');

module.exports = async ({ browser, base }) => {
  console.log('J. holding a word');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__srPlain = true;
    window.__srTranslate = (texts, from, to) => texts.map((t) => to + ': ' + t);
  });
  await addScripts(page, dir, 'article.js');
  await page.evaluate(() => {
    window.__srArticle.open();
    window.__srArticle.step(1);
  });
  await page.waitForTimeout(300);
  const bubble = () =>
    sh(page, (r) => {
      const b = r.querySelector('#wb');
      if (!b) return null;
      const box = b.getBoundingClientRect();
      return {
        word: b.querySelector('.wb-word').textContent,
        mean: b.querySelector('.wb-mean').textContent,
        save: b.querySelector('.wb-save').hidden ? null : b.querySelector('.wb-save').textContent,
        inside: box.left >= 0 && box.right <= window.innerWidth && box.top >= 0,
        // the bubble must not lie over the word it is about
        top: box.top,
        bottom: box.bottom,
      };
    });
  const cur = () => page.evaluate(() => window.__srArticle.state().cur);
  const at = await wordPlace(page, '__srArticle', '.chunk', 3, 1);
  await hold(page, at, 650);
  let b = await bubble();
  check(
    b &&
      b.word === at.word.replace(/[.,]/g, '') &&
      /Turn on Translate once first/.test(b.mean) &&
      b.save === null &&
      (at.y < b.top || at.y > b.bottom) &&
      b.inside,
    'before any languages are chosen, the bubble should say to turn on Translate first, beside the word: ' +
      JSON.stringify(b),
  );
  check((await cur()) === 0, 'holding a word should not move the reader');
  // start translating
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((x) => x.textContent === 'Translate').click());
  await page.waitForTimeout(150);
  // the pair first offered (English to Bulgarian, on this page) is taken as it is, without touching the menus
  await sh(page, (r) => r.querySelector('#tr-go').click());
  await page.waitForTimeout(200);
  // the chunk shown translated is longer now, so the word has moved
  const place = await wordPlace(page, '__srArticle', '.chunk', 3, 1);
  await hold(page, place, 650);
  b = await bubble();
  check(
    b && b.mean === 'bg: ' + b.word && b.save === 'Save' && b.inside,
    'a held word should show its meaning beside it, with Save: ' + JSON.stringify(b),
  );
  check((await cur()) === 0, 'and still not move the reader');
  await sh(page, (r) => r.querySelector('.wb-save').click());
  b = await bubble();
  const words = await page.evaluate(() => window.__srArticle.voice().words);
  check(
    b.save === 'Saved' && words.length === 1 && words[0].word === b.word && words[0].meaning === 'bg: ' + b.word,
    'Save should put the word and its meaning in the words to learn: ' + JSON.stringify(words),
  );
  check(words[0].from === 'en' && words[0].to === 'bg', 'with the two languages');
  // the current chunk is shown translated: holding it does nothing
  const onCur = await wordPlace(page, '__srArticle', '.chunk.is-current', 0, 1);
  await hold(page, onCur, 650);
  b = await bubble();
  check(b === null, 'a chunk shown translated should be left alone, and pressing elsewhere should close the bubble');
  // a phone asks for its own menu during a long press, sooner than the hold is over: that counts as the hold, and
  // the menu is refused
  await page.mouse.click(5, 5);
  await page.mouse.move(place.x, place.y);
  await page.mouse.down();
  const refused = await page.evaluate((p) => {
    const target = window.__srArticle.shadow.elementFromPoint(p.x, p.y);
    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: p.x,
      clientY: p.y,
    });
    target.dispatchEvent(menu);
    return menu.defaultPrevented;
  }, place);
  b = await bubble();
  await page.mouse.up();
  await page.waitForTimeout(100);
  check(
    refused && b && b.word === 'were',
    "the phone's own long-press menu should be refused and count as the hold: " + refused,
  );
  await page.mouse.click(5, 5);
  // a slide is not a hold, and a tap still moves the reader
  await hold(page, place, 650, 30);
  check((await bubble()) === null, 'a finger that slides should not count as a hold');
  await hold(page, place, 60);
  check((await bubble()) === null && (await cur()) === 3, 'a tap should still move the reader to that chunk');
  // the list
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((x) => x.textContent === 'Translate').click());
  await page.waitForTimeout(150);
  const label = await sh(page, (r) => r.querySelector('#tr-words').textContent);
  await sh(page, (r) => r.querySelector('#tr-words').click());
  await page.waitForTimeout(100);
  let list = await sh(page, (r) => ({
    title: r.querySelector('.sheet h2').textContent,
    rows: [...r.querySelectorAll('.wl-row')].map(
      (x) => x.querySelector('b').textContent + '=' + x.querySelector('span').textContent,
    ),
    copy: !!r.querySelector('#wl-copy'),
  }));
  check(
    label === 'Words to learn (1)' &&
      list.title === 'Words to learn' &&
      list.rows[0] === words[0].word + '=' + words[0].meaning &&
      list.copy,
    'the Translate sheet should lead to the list of saved words: ' + label + ' ' + JSON.stringify(list),
  );
  await sh(page, (r) => r.querySelector('.wl-out').click());
  list = await sh(page, (r) => r.querySelectorAll('.wl-row').length);
  check(
    list === 0 && (await page.evaluate(() => window.__srArticle.voice().words.length)) === 0,
    'Remove should take a word out of the list',
  );
  check(errors.length === 0, 'holding words should raise no errors: ' + errors.join(' | '));
  await ctx.close();
};
