// Help without a key: Draw shows its prompt with the lit paragraph and links to claude.ai with exactly that prompt,
// the prompt can be edited, This sentence narrows it, and Shorten sends the whole article. Continues from reading.js.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
  check(
    await sh(page, (r) =>
      ['simpler', 'explain', 'rewrite', 'draw', 'shorter'].every((k) => r.querySelector('#help-' + k)),
    ),
    'Help should offer simpler, explain, rewrite, draw and shorten',
  );
  await sh(page, (r) => r.querySelector('#help-draw').click());
  let q = await sh(page, (r) => ({
    p: r.querySelector('#ask-prompt').value,
    href: r.querySelector('#ask-send').href,
    target: r.querySelector('#ask-send').target,
    rel: r.querySelector('#ask-send').rel,
    lit: r.querySelector('.para.is-lit').textContent.trim().slice(0, 60),
  }));
  check(
    /^Draw the passage/.test(q.p) && q.p.includes(q.lit.slice(0, 40)) && /The Stand-in Courier/.test(q.p),
    'Draw should show its prompt with the lit paragraph in it',
  );
  check(
    q.href.startsWith('https://claude.ai/new?q=') &&
      decodeURIComponent(q.href.split('q=')[1]) === q.p &&
      q.target === '_blank' &&
      /noopener/.test(q.rel),
    'the link should carry exactly the prompt shown, to claude.ai, in a new tab',
  );
  await sh(page, (r) => {
    const t = r.querySelector('#ask-prompt');
    t.value = 'my own words';
    t.dispatchEvent(new Event('input'));
  });
  check(
    await sh(page, (r) => decodeURIComponent(r.querySelector('#ask-send').href.split('q=')[1]) === 'my own words'),
    'editing the prompt should change what is sent',
  );
  await sh(page, (r) => r.querySelector('.chip[data-scope="sentence"]').click());
  q = await sh(page, (r) => ({
    p: r.querySelector('#ask-prompt').value,
    cur: r.querySelector('.chunk.is-current').textContent,
  }));
  check(q.p.endsWith(q.cur) && q.p.length < 700, '"This sentence" should send only the lit sentence');
  await page.keyboard.press('Escape');
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
  await sh(page, (r) => r.querySelector('#help-shorter').click());
  q = await sh(page, (r) => r.querySelector('#ask-prompt').value);
  check(
    /voted on Tuesday night/.test(q) && /public gallery/.test(q) && !r_has(q),
    'Shorten should send the whole article and nothing else from the page',
  );
  function r_has(t) {
    return /cookies|commenter|Advertisement/.test(t);
  }
  await sh(page, (r) =>
    [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Back to the text').click(),
  );
};
