// Shared by the feed reader checks: the X and Facebook stand-in pages served from a local address, so that the X
// stand-in can change its address like the real site, and helpers to open them with the feed script in them.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require('../../build/tools.js').playwright();
const { addScripts } = require('./scripts.js');
const dir = path.join(__dirname, '..', '..', 'extension');
const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(fs.readFileSync(path.join(__dirname, '..', 'fixtures', req.url.startsWith('/fb') ? 'fb.html' : 'x.html')));
});
let base = '';
const fix = (n) => base + (n === 'fb.html' ? '/fb' : '/home');

/** Starts the server and the browser; every file gets { browser }. */
async function start() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  return { browser };
}
async function stop({ browser }) {
  await browser.close();
  server.close();
}

async function open(browser, file, site, vp) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 500, isMobile: vp.width < 500 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(fix(file));
  await page.evaluate((s) => {
    window.__srSite = s;
    window.__t = 0;
    window.__srNow = () => window.__t;
  }, site);
  await addScripts(page, dir, 'feed.js');
  await page.waitForTimeout(300);
  return { page, errors };
}
const st = (page) => page.evaluate(() => window.__srFeed.state());
const sh = (page, fn, arg) =>
  page.evaluate(
    ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srFeed.shadow, a),
    [fn.toString(), arg],
  );
// move the reader so that post i sits on the reading line, after `secs` on the post before it
const step = async (page, i, secs) => {
  await page.evaluate(
    ([i, s]) => {
      window.__t += s * 1000;
      window.__srFeed.tick();
      window.__srFeed.goTo(i);
    },
    [i, secs],
  );
};

module.exports = { dir, fix, start, stop, open, st, sh, step };
