// The feed reader on the Facebook stand-in (test/fixtures/fb.html) on a desktop: three posts and no comment,
// author, text, picture and a link without tracking, a cut-short post opened, a post without the usual marker.
// Opens the page android.js and no-posts.js continue on.
'use strict';
const path = require('node:path');
const { open, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }, shared) => {
  console.log('Facebook stand-in, desktop');
  const { page, errors } = await open(browser, 'fb.html', 'facebook', { width: 1200, height: 800 });
  await page.waitForTimeout(500); // the reader finds the posts and opens the cut-short one
  const fb = await sh(page, (r) =>
    Array.from(r.querySelectorAll('.post')).map((p) => ({
      who: p.querySelector('.who').textContent,
      text: p.querySelector('.text').textContent,
      link: p.querySelector('.acts a') ? p.querySelector('.acts a').getAttribute('href') : '',
      img: p.querySelectorAll('img').length,
    })),
  );
  check(fb.length === 3, 'three posts, and the comment is not one of them: ' + fb.length);
  check(
    fb[0].who === 'Anna Example' &&
      /^We finally finished/.test(fb[0].text) &&
      /\/anna\/posts\/pfbid0abc$/.test(fb[0].link) &&
      fb[0].img === 1,
    'a post should carry author, text, picture and a link without tracking: ' + JSON.stringify(fb[0]),
  );
  check(
    /and this is the rest of it/.test(fb[1].text) && !/See more/.test(fb[1].text),
    'a post cut short should be opened before it is read: ' + fb[1].text,
  );
  check(
    /^No message marker/.test(fb[2].text) && fb[2].who === 'Cara Example',
    'a post without the usual marker should fall back to its longest text',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '33-feed-fb.png') });
  check(errors.length === 0, 'page errors: ' + errors.join(' | '));
  Object.assign(shared, { page });
};
