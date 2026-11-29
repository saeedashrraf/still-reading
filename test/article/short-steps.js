// Each step in Aa: a few words, long sentences in parts (the start) and a whole sentence; Fewer and More, and
// every step a phrase of at most that many words. Last file on the video page of videos.js.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, errors, ctx } = shared;
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  check(
    await sh(
      page,
      (r) =>
        ['parts-fine', 'parts-split', 'parts-whole']
          .map((id) => r.querySelector('#' + id).getAttribute('aria-pressed'))
          .join() === 'false,true,false',
    ),
    'Each step should offer a few words, long sentences in parts (the start) and a whole sentence',
  );
  const was = await page.evaluate(() => {
    const A = window.__srArticle;
    return {
      n: A.state().n,
      cur: A.state().cur,
      text: A.shadow.querySelector('.chunk.is-current').textContent.trim(),
    };
  });
  await sh(page, (r) => r.querySelector('#parts-fine').click());
  const live = await page.evaluate(() => {
    const A = window.__srArticle,
      r = A.shadow;
    return {
      n: A.state().n,
      cur: A.state().cur,
      text: r.querySelector('.chunk.is-current').textContent.trim(),
      pressed: r.querySelector('#parts-fine').getAttribute('aria-pressed'),
      note: !!r.querySelector('#parts-note'),
      words: r.querySelector('#words-now').textContent,
      panel: !r.querySelector('.panel').hidden,
      read: r.querySelectorAll('.chunk.is-read').length,
    };
  });
  check(
    live.pressed === 'true' &&
      !live.note &&
      live.words === '6' &&
      live.panel &&
      live.n > was.n * 2 &&
      live.cur > was.cur &&
      was.text.startsWith(live.text) &&
      live.read === live.cur,
    'choosing A few words should cut the article again at once, keep you at the same words, and show six words with Fewer and More: ' +
      JSON.stringify([was, live]),
  );
  await sh(page, (r) => r.querySelector('#words-up').click());
  await sh(page, (r) => r.querySelector('#words-down').click());
  await sh(page, (r) => r.querySelector('#words-down').click());
  check(
    (await sh(page, (r) => r.querySelector('#words-now').textContent === '5')) &&
      (await page.evaluate(() => window.__srArticle.state().settings.words === 5)),
    'Fewer and More should change the number of words, and it should be remembered',
  );
  const n0 = was.n;
  await page.evaluate(() => {
    window.__srArticle.close();
    window.__srArticle.open();
  });
  for (let i = 0; i < 2; i++)
    await page.evaluate(() => {
      window.__t += 3000;
      window.__srArticle.step(1);
    });
  await page.waitForTimeout(350);
  const fw = await page.evaluate(() => {
    const A = window.__srArticle,
      r = A.shadow;
    const lens = [...r.querySelectorAll('.chunk')].map((c) => c.textContent.trim().split(/\s+/).length);
    const g = [...r.querySelectorAll('.chunk.grp')];
    return {
      n: A.state().n,
      max: Math.max(...lens),
      parts: g.length,
      lit: g.filter((e) => e.classList.contains('is-current')).length,
      litWords: (r.querySelector('.chunk.is-current') || { textContent: '' }).textContent.trim().split(/\s+/).length,
      hd: g[0] && g[0].dataset.hd,
      joined: g
        .map((e) => e.textContent.trim())
        .join(' ')
        .slice(0, 60),
    };
  });
  check(
    fw.n > n0 * 2 &&
      fw.max <= 6 &&
      fw.parts >= 2 &&
      fw.lit === 1 &&
      fw.litWords <= 6 &&
      /part 2 of \d+/.test(fw.hd || ''),
    'with A few words set to five, each step should light a phrase of at most five or six words, the sentence staying together as one card: ' +
      JSON.stringify(fw) +
      ' was ' +
      n0,
  );
  await page.screenshot({ path: '/home/claude/article-fewwords.jpg', type: 'jpeg', quality: 85 });
  await page.evaluate(() => window.__srArticle.close());
  const ttl = await page.evaluate(() => {
    const h = document.createElement('h1');
    h.textContent = 'static01.nyt.com is blocked';
    document.body.insertBefore(h, document.body.firstChild);
    return window.__srArticle.extract().title;
  });
  check(
    /^City council votes/.test(ttl),
    'a notice left by a blocked resource should not be taken for the headline: ' + ttl,
  );
  check(errors.length === 0, 'no errors with videos and short steps: ' + errors.join(' / '));
  await ctx.close();
};
