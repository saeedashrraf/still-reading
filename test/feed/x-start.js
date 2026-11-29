// The feed reader on the X stand-in (test/fixtures/x.html) on a phone: the first posts found with the advert left
// out, the reader over the site, author, text, link and repost line, markup shown as text, nothing overflowing.
// Opens the page (open in test/helpers/feed.js: window.__srSite = 'x' and the fake clock) that photos.js to
// keep-export.js continue on.
'use strict';
const path = require('node:path');
const { open, st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }, shared) => {
  console.log('X stand-in, phone');
  let { page, errors } = await open(browser, 'x.html', 'x', { width: 390, height: 780 });
  let s = await st(page);
  check(s.n === 7, 'the first batch should give 7 posts, the advert left out: ' + s.n);
  check(
    await sh(page, (r) => !r.querySelector('.root').hidden && r.querySelector('.pill').hidden),
    'the reader should cover the site once posts are found',
  );
  const first = await sh(page, (r) => {
    const p = r.querySelectorAll('.post');
    return {
      who: p[0].querySelector('.who').textContent,
      text: p[0].querySelector('.textbox').textContent,
      link: p[0].querySelector('.acts a').getAttribute('href'),
      ctx: p[2].querySelector('.ctx') && p[2].querySelector('.ctx').textContent,
      xss: p[4].querySelector('.textbox').textContent,
      img: r.querySelectorAll('.post img').length,
    };
  });
  check(
    /^Person 0 @person0 · /.test(first.who) &&
      /^Post number 0 says/.test(first.text) &&
      /rounds it off properly\.\s*$/.test(first.text) &&
      /\/person0\/status\/1000$/.test(first.link),
    'a post should carry its author, text and link: ' + JSON.stringify(first),
  );
  check(first.ctx === 'Someone reposted', 'a repost should say so');
  check(
    /^<img src=x onerror/.test(first.xss) && first.img === 2 && !(await page.evaluate(() => window.__pwned)),
    'markup in a post must be shown as text',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '30-feed-x.png') });
  check(
    (await page.evaluate(
      () =>
        innerWidth === 390 &&
        window.__srFeed.shadow.querySelector('.bar .btn:last-child').getBoundingClientRect().right <= 390 &&
        window.__srFeed.shadow.querySelector('.text').getBoundingClientRect().right <= 390 - 12,
    )) && (await sh(page, (r) => r.querySelector('.scroll').scrollWidth <= r.querySelector('.scroll').clientWidth)),
    'nothing should overflow sideways on a phone',
  );

  Object.assign(shared, { page, s, errors });
};
