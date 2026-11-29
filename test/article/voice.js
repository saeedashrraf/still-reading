// Voice and speed in the settings: the device voices listed with the page's language first, a sample on choosing,
// the speed and its limit, and the highlight following the words the voice reports (onboundary is called by hand).
// Continues from highlight.js.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { tab, page } = shared;
  await tab('Aa');
  check(
    await sh(
      page,
      (r) =>
        [...r.querySelectorAll('.panel .set > span:first-child')].map((x) => x.textContent).join() ===
          'Theme,Accent,Text size,Layout,Voice,Reading aids,Highlight,Highlight speed,Clicks' &&
        [...r.querySelectorAll('#voice option')].map((o) => o.value).join() === ',Bea,Abe,Zed' &&
        /Best on this phone: Bea Natural|Best on this phone/.test(r.querySelector('#voice option').textContent) &&
        /only work inside Claude/.test(r.querySelector('.panel').textContent) &&
        r.querySelector('#rate-now').textContent === '1×',
    ),
    'with a voice on offer, the settings should have a Voice row: a list (page language first), Slower, the speed, Faster',
  );
  await sh(page, (r) => {
    const v = r.querySelector('#voice');
    v.value = 'Bea';
    v.dispatchEvent(new Event('change'));
  });
  check(
    await page.evaluate(
      () =>
        window.__u.voice &&
        window.__u.voice.name === 'Bea' &&
        window.__u.lang === 'en-GB' &&
        window.__srArticle.voice().name === 'Bea',
    ),
    'choosing a voice should play a sample in it and remember it',
  );
  await sh(page, (r) => r.querySelector('#rate-up').click());
  await sh(page, (r) => r.querySelector('#rate-up').click());
  check(
    await sh(
      page,
      (r) => r.querySelector('#rate-now').textContent === '1.2×' && r.querySelector('#voice').value === 'Bea',
    ),
    'Faster should go up a tenth at a time and show the speed',
  );
  for (let i = 0; i < 5; i++) await sh(page, (r) => r.querySelector('#rate-up').click());
  check(
    await sh(page, (r) => r.querySelector('#rate-now').textContent === '1.5×' && r.querySelector('#rate-up').disabled),
    'the speed should stop at 1.5',
  );
  await tab('Aa');
  await tab('Listen');
  check(
    await page.evaluate(() => window.__u.voice.name === 'Bea' && window.__u.rate === 1.5),
    'Listen should then read in the chosen voice and speed',
  );
  await page.evaluate(() => window.__u.onboundary({ name: 'word', charIndex: 0 }));
  await page.evaluate(() =>
    window.__u.onboundary({ name: 'word', charIndex: Math.floor(window.__u.text.length * 0.6) }),
  );
  const fv = await sh(page, (r) => {
    const ws = [...r.querySelectorAll('.chunk.is-current .w')];
    return {
      voiced: r.querySelector('.chunk.is-current').classList.contains('voiced'),
      said: ws.filter((w) => w.classList.contains('said')).length,
      n: ws.length,
      first: ws[0] && ws[0].classList.contains('said'),
      last: ws.length && ws[ws.length - 1].classList.contains('said'),
    };
  });
  check(
    fv.voiced && fv.first && !fv.last && fv.said >= fv.n * 0.3 && fv.said <= fv.n * 0.8,
    'once the voice reports its words, the highlight should fill up to the word being spoken: ' + JSON.stringify(fv),
  );
  await tab('Pause');
  check(await sh(page, (r) => !r.querySelector('.chunk.voiced')), 'pausing should end the voice highlight');
  await tab('Aa');
  await sh(page, (r) => r.querySelector('#hl-voice').click());
  await tab('Aa');
  await tab('Listen');
  check(
    await page.evaluate(() => {
      window.__u.onboundary({ name: 'word', charIndex: 5 });
      return !window.__srArticle.shadow.querySelector('.w.said');
    }),
    'with Follow the voice off, the voice should not move the highlight',
  );
  await tab('Pause');
  await tab('Aa');
  await sh(page, (r) => r.querySelector('#hl-voice').click());
  await tab('Aa');
};
