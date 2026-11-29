// Keep and export: a kept post is listed and exports as Markdown notes, Original layout uncovers the site, the pill
// brings the reader back, and after a reload the single-file userscript (dist/still-reading-feed.user.js) still
// marks the kept post. Last file on the page of x-start.js.
'use strict';
const path = require('node:path');
const { dir, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, errors } = shared;
  await sh(page, (r) => {
    r.querySelectorAll('.post')[1].querySelector('.acts button').click();
  });
  await sh(page, (r) => r.querySelector('.bar .btn').click());
  check(
    await sh(
      page,
      (r) =>
        /Kept \(1\)/.test(r.querySelector('.bar .btn').textContent) && r.querySelectorAll('.sheet li').length === 1,
    ),
    'a kept post should be listed',
  );
  check(
    /^# Kept posts\n\n> Post number 1 says[\s\S]*— Person 1, @person1, X, \d{4}-\d\d-\d\d http:.*\/person1\/status\/1001/.test(
      await page.evaluate(() => window.__srFeed.markdown()),
    ),
    'kept posts should export as notes with their source',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '32-feed-kept.png') });
  await sh(page, (r) => r.querySelector('.sheet [data-id="close"]').click());
  await sh(page, (r) => r.querySelectorAll('.bar .btn')[1].click());
  check(
    await sh(page, (r) => r.querySelector('.root').hidden && !r.querySelector('.pill').hidden),
    'Original layout should uncover the site and leave a way back',
  );
  await sh(page, (r) => r.querySelector('.pill').click());
  check(await sh(page, (r) => !r.querySelector('.root').hidden), 'the pill should bring the reader back');
  await page.reload();
  await page.evaluate(() => {
    window.__srSite = 'x';
  });
  // the single-file userscript this time, the version a phone installs
  await page.addScriptTag({ path: path.join(dir, '..', 'dist', 'still-reading-feed.user.js') });
  await page.waitForTimeout(300);
  check(
    await sh(page, (r) => r.querySelectorAll('.post')[1].classList.contains('is-kept')),
    'a kept post should still be marked after a reload',
  );
  check(errors.length === 0, 'page errors: ' + errors.join(' | '));
  await page.context().close();
};
