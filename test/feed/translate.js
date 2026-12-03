// The Translate sheet of the feed reader, with the engine answered for (window.__srTranslate): each post with text
// has a Translate button, the sheet takes that post's text, shows the translation, saves the pair with the other
// settings, and translates the next post at once.
'use strict';
const { open, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  console.log('Translating a post');
  const { page, errors } = await open(browser, 'x.html', 'x', { width: 390, height: 844 });
  await page.evaluate(() => {
    window.__calls = [];
    window.__srTranslate = (texts, from, to) => {
      window.__calls.push({ texts, from, to });
      return texts.map((t) => to + ': ' + t);
    };
  });
  const tapTranslate = async (i) => {
    await sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('[data-id="translate"]').click(), i);
    await page.waitForTimeout(150);
  };
  const look = () =>
    sh(page, (r) => ({
      title: r.querySelector('.sheet h2').textContent,
      from: r.querySelector('#tr-from').value,
      to: r.querySelector('#tr-to').value,
      go: r.querySelector('#tr-go').textContent,
      out: r.querySelector('#tr-out').hidden ? null : r.querySelector('#tr-out').textContent,
    }));
  const text = (i) => page.evaluate((i) => window.__srFeed.state().posts[i].text, i).catch(() => null);
  check(
    await sh(page, (r) =>
      [...r.querySelectorAll('.post')].slice(0, 3).every((p) => p.querySelector('[data-id="translate"]')),
    ),
    'each post with text should have a Translate button',
  );
  await tapTranslate(0);
  let v = await look();
  check(
    v.title === 'Translate this post' && v.go === 'Download and translate' && v.out === null,
    'the button should open the sheet, with nothing translated yet: ' + JSON.stringify(v),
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
  v = await look();
  const calls = await page.evaluate(() => window.__calls);
  check(
    calls.length === 1 && calls[0].from === 'en' && calls[0].to === 'de' && v.out === 'de: ' + calls[0].texts[0],
    'the post should be handed over and its translation shown: ' + JSON.stringify(v).slice(0, 200),
  );
  const first = await sh(page, (r) => r.querySelectorAll('.post')[0].querySelector('.textbox').textContent.trim());
  check(calls[0].texts[0].slice(0, 30) === first.slice(0, 30), 'what is handed over should be the post tapped');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('still-reading-feed:v1') || '{}').translate);
  check(saved && saved.from === 'en' && saved.to === 'de', 'the pair should be saved with the other settings');
  await sh(page, (r) => r.querySelector('.sheet [data-id="tr-close"]').click());
  check(await sh(page, (r) => r.querySelector('.sheet').hidden), 'Back to the feed should close the sheet');
  await tapTranslate(1);
  await page.waitForTimeout(150);
  v = await look();
  const again = await page.evaluate(() => window.__calls);
  check(
    again.length === 2 && v.out === 'de: ' + again[1].texts[0] && again[1].texts[0] !== again[0].texts[0],
    'with the pair saved, the next post should be translated at once',
  );
  check(errors.length === 0, 'translating should raise no errors: ' + errors.join(' | '));
  await page.context().close();
};
