// A page with no posts, such as a login page, is left alone; after a while the pill says no posts were found and
// its report says what the script sees; plain articles without X's usual labels are still read.
// window.__srDiagDelay shortens that while to 1.5 s. Reuses the page of facebook.js on a blank document.
'use strict';
const { dir, sh } = require('../helpers/feed.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  console.log('A page with no posts');
  await page.goto('about:blank');
  await page.setContent('<p>Log in to continue</p>');
  await page.evaluate(() => {
    window.__srSite = 'x';
    window.__srDiagDelay = 1500;
  });
  await addScripts(page, dir, 'feed.js');
  await page.waitForTimeout(300);
  check(
    await sh(page, (r) => r.querySelector('.root').hidden && r.querySelector('.pill').hidden),
    'a page with no posts, such as a login page, must be left alone',
  );
  await page.waitForTimeout(2000); // past the 1.5 s of window.__srDiagDelay
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.root').hidden &&
        !r.querySelector('.pill').hidden &&
        r.querySelector('.pill').textContent === 'Reader: no posts found',
    ),
    'after a while with no posts it should say so, and still leave the page alone',
  );
  await sh(page, (r) => r.querySelector('.pill').click());
  const rp = await sh(page, (r) => r.querySelector('[data-id="report"] pre').textContent);
  check(
    /feed 0\.3\.1/.test(rp) && /tweet articles: 0/.test(rp) && /posts read: 0/.test(rp) && /last error: none/.test(rp),
    'the report should say what the script sees: ' + rp,
  );
  // if X drops its usual labels: plain articles with a language-marked text and a time should still be read
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<article><div><span>Dana</span> <span>@dana</span> <a href="/dana/status/77"><time datetime="2026-11-23T08:00:00.000Z">1h</time></a></div><div lang="en">The labels are gone but this is still plainly a post with some text in it.</div></article><article><div lang="en">An advert has no time on it.</div></article>',
    );
  });
  await page.waitForTimeout(600); // the script looks for new posts as the page changes, not at once
  const loose = await page.evaluate(() => window.__srFeed.state());
  check(
    loose.n === 1 &&
      loose.keys[0] === '/dana/status/77' &&
      /no time \(advert\?\) 1/.test(await page.evaluate(() => window.__srFeed.report())),
    'posts should still be found when the site drops its labels: ' +
      JSON.stringify(loose.keys) +
      (await page.evaluate(() => window.__srFeed.report())),
  );
};
