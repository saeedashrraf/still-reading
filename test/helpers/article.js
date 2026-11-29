// Shared by the article reader checks: the stand-in pages served from a local address, the browser, and helpers to
// open a page with the content script in it and read the reader's state.
// SR_DIR=<folder>: run every check against another build, such as the bundled userscript.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require('../../build/tools.js').playwright();
const { addScripts, scriptsFor } = require('./scripts.js');
const dir = process.env.SR_DIR || path.join(__dirname, '..', '..', 'extension');
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/pic/')) {
    res.setHeader('content-type', 'image/svg+xml');
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#89a"/></svg>',
    );
  }
  res.setHeader('content-type', 'text/html');
  if (req.url.startsWith('/strict'))
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; style-src 'self'; script-src 'self' 'unsafe-inline'; require-trusted-types-for 'script'",
    );
  res.end(
    fs.readFileSync(
      path.join(
        __dirname,
        '..',
        'fixtures',
        req.url.startsWith('/shop')
          ? 'shop.html'
          : req.url.startsWith('/arch')
            ? 'arch.html'
            : req.url.startsWith('/long')
              ? 'long.html'
              : req.url.startsWith('/video')
                ? 'video.html'
                : 'news.html',
      ),
    ),
  );
});
const env = { browser: null, base: '' };

/** Starts the server and the browser; every file gets { browser, base }. */
async function start() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  env.base = 'http://127.0.0.1:' + server.address().port;
  env.browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  return env;
}
/** Closes the browser and the server. */
async function stop() {
  await env.browser.close();
  server.close();
}

/**
 * Opens a stand-in page with the article reader in it, its clock stopped at 0.
 * @param {string} url a path on the server: /news, /shop, /arch, /long, /video, or /strict (a strict CSP)
 * @param {{ width: number, height: number }} vp the viewport; under 500 wide it is a phone
 * @param {boolean} [strict] add the scripts through the debugger, as the extension does past a strict CSP
 * @returns {Promise<{ page: object, errors: string[], ctx: object, before: number }>} before: the errors seen
 *   before the reader was added
 */
async function open(url, vp, strict) {
  const ctx = await env.browser.newContext({
    viewport: vp,
    hasTouch: vp.width < 500,
    isMobile: vp.width < 500,
    bypassCSP: !!strict && false,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text());
  });
  await page.goto(env.base + url);
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__srPlain = true;
  });
  const before = errors.length;
  if (strict) {
    const c = await ctx.newCDPSession(page);
    for (const f of scriptsFor(dir, 'article.js')) {
      const r = await c.send('Runtime.evaluate', { expression: fs.readFileSync(path.join(dir, f), 'utf8') });
      if (r.exceptionDetails) errors.push(f + ': ' + r.exceptionDetails.text);
    }
  } else {
    await addScripts(page, dir, 'article.js');
  }
  await page.waitForTimeout(200);
  return { page, errors, ctx, before };
}
/** The reader's state, from its test hook. */
const st = (page) => page.evaluate(() => window.__srArticle.state());
/** Runs fn(root, a) in the page, with root the reader's shadow root. */
const sh = (page, fn, a) =>
  page.evaluate(
    ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srArticle.shadow, a),
    [fn.toString(), a],
  );
/** Spends `secs` on the current chunk, then steps forward. */
const next = (page, secs) =>
  page.evaluate((s) => {
    window.__t += s * 1000;
    window.__srArticle.step(1);
  }, secs);

module.exports = { dir, start, stop, open, st, sh, next };
