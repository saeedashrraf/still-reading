// The full text of posts the site cuts short: one the stand-in X opens in place (after 150 ms), and one it only
// shows on the post's own page (it goes there after 700 ms), which the reader fetches and comes back from with the
// feed where it was and no replies mixed in. Continues from sentences.js.
'use strict';
const { st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  const postText = (i) => sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('.textbox').textContent, i);
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="full"]').click());
  await page.waitForTimeout(900); // the stand-in opens this post in place after 150 ms
  check(
    /It only shows once the post has been opened in full\./.test(await postText(2)) &&
      (await sh(
        page,
        (r) =>
          !r.querySelectorAll('.post')[2].querySelector('.more') &&
          r.querySelectorAll('.post')[2].querySelectorAll('.s').length === 4,
      )),
    'a post the site opens in place should show in full, as sentences: ' + (await postText(2)),
  );
  const nBefore = (await st(page)).n;
  await sh(page, (r) => r.querySelectorAll('.post')[6].querySelector('[data-id="full"]').click());
  await page.waitForTimeout(300);
  check(
    (await st(page)).hold &&
      /Getting the rest/.test(
        await sh(page, (r) => r.querySelectorAll('.post')[6].querySelector('[data-id="full"]').textContent),
      ),
    'while the rest is fetched the button should say so',
  );
  await page.waitForTimeout(2500); // the stand-in goes to the post's own page after 700 ms; then back again
  let ex = await st(page);
  check(
    /It only shows once the post has been opened in full\./.test(await postText(6)) &&
      (await page.evaluate(() => location.pathname)) === '/home' &&
      ex.n >= nBefore &&
      !ex.hold &&
      !ex.keys.some((k) => /status\/19\d\d/.test(k)),
    'a post that needs its own page should come back in full, with the feed where it was and no replies mixed in: ' +
      JSON.stringify({ n: ex.n, nBefore, hold: ex.hold, path: await page.evaluate(() => location.pathname) }),
  );
  check(
    (await sh(page, (r) => !r.querySelector('.root').hidden && r.querySelectorAll('.post').length)) === ex.n,
    'the reader should stay up throughout',
  );
  // back to the first post before the Claude checks
  await page.evaluate(() => {
    window.__srFeed.goTo(0);
  });

  Object.assign(shared, { postText });
};
