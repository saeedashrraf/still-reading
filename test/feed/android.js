// On Android the Claude sheet offers where Claude opens: a browser tab, the Claude app or Chrome, the last two
// through intent:// links. A fresh phone page on the X stand-in with window.__srAndroid set, window.open recorded,
// and intent links caught before they navigate.
'use strict';
const path = require('node:path');
const { dir, fix } = require('../helpers/feed.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  console.log('Android: Claude in another app');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const pg = await ctx.newPage();
  await pg.goto(fix('x.html'));
  await pg.evaluate(() => {
    window.__srSite = 'x';
    window.__srAndroid = true;
    window.__opened = [];
    window.open = (u) => {
      window.__opened.push(u);
      return {};
    };
    window.__nav = [];
    document.addEventListener(
      'click',
      (e) => {
        const a = e.composedPath().find((n) => n.tagName === 'A');
        if (a && a.getAttribute('href').startsWith('intent:')) {
          window.__nav.push(a.getAttribute('href'));
          e.preventDefault();
        }
      },
      true,
    );
  });
  await addScripts(pg, dir, 'feed.js');
  await pg.waitForTimeout(300);
  const shp = (fn, arg) =>
    pg.evaluate(
      ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srFeed.shadow, a),
      [fn.toString(), arg],
    );
  const open1 = async () => {
    await shp((r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
    await pg.waitForTimeout(80);
  };
  await open1();
  check(
    await shp(
      (r) =>
        /Opens in: a browser tab \(change\)/.test(r.querySelector('.sheet [data-id="place"]').textContent) &&
        /split screen or a pop-up window/.test(r.querySelector('.sheet p').textContent),
    ),
    'on Android the sheet should offer where Claude opens',
  );
  await shp((r) => r.querySelector('.sheet [data-id="place"]').click());
  await pg.waitForTimeout(80);
  check(
    await shp((r) => /Opens in: the Claude app/.test(r.querySelector('.sheet [data-id="place"]').textContent)),
    'the place should change to the Claude app',
  );
  await pg.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '44-feed-android.png') });
  await shp((r) => r.querySelector('.sheet [data-id="summary"]').click());
  let nav = await pg.evaluate(() => ({ nav: window.__nav, opened: window.__opened.length, path: location.pathname }));
  check(
    nav.nav.length === 1 &&
      /^intent:\/\/claude\.ai\/new\?q=Summarize.*#Intent;scheme=https;package=com\.anthropic\.claude;end$/.test(
        nav.nav[0],
      ) &&
      nav.opened === 0 &&
      nav.path === '/home',
    'Summarize should hand the request to the Claude app and leave the feed where it is: ' +
      JSON.stringify(nav).slice(0, 160),
  );
  check(
    await shp((r) => {
      const a = r.querySelectorAll('.post')[1].querySelector('.alt');
      return (
        /Opened in the Claude app\. Press send there and read the answer there/.test(a.textContent) &&
        a.querySelector('[data-id="claude-link"]').getAttribute('href').startsWith('intent://claude.ai/new') &&
        r.querySelector('.mini').hidden
      );
    }),
    'the post should say where it went, with a link to open it again and nothing waiting',
  );
  await open1();
  await shp((r) => r.querySelector('.sheet [data-id="place"]').click());
  await pg.waitForTimeout(80);
  await shp((r) => r.querySelector('.sheet [data-id="simple"]').click());
  check(
    (await pg.evaluate(() => window.__nav[1] || '')).endsWith('package=com.android.chrome;end'),
    'Chrome should be the third place',
  );
  await ctx.close();
};
