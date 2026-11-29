// Shared by the checks of the Claude version (test/app): opening the built page in headless Chrome, and small
// helpers to read its state. Screenshots go to shots/.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../build/tools.js').playwright();
const { check, note } = require('./checks.js');
const { ANSWER, installPlatform } = require('./app-platform.js');
const file = 'file://' + path.join(__dirname, '..', '..', 'dist', 'index.html');
const shots = path.join(__dirname, '..', '..', 'shots');
fs.mkdirSync(shots, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });

/** Checks that nothing on the page scrolls sideways. */
async function noOverflow(page, label) {
  const o = await page.evaluate(() => {
    const out = [];
    for (const v of document.querySelectorAll('.view:not([hidden])'))
      if (v.scrollWidth > v.clientWidth + 1) out.push(v.id + ' ' + v.scrollWidth + '>' + v.clientWidth);
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('document');
    return out;
  });
  check(o.length === 0, label + ': sideways overflow ' + o.join(', '));
}
/** The id of the view showing: home, paste, writing, reader or results. */
const viewOf = (page) =>
  page.evaluate(() =>
    ['home', 'paste', 'writing', 'reader', 'results'].find((v) => !document.getElementById(v).hidden),
  );
/** The session's place, furthest chunk reached, number of chunks and marks. */
const sess = (page) =>
  page.evaluate(() => ({
    cur: window.__sr.session.cur,
    maxSeen: window.__sr.session.maxSeen,
    n: window.__sr.session.chunks.length,
    notes: window.__sr.session.notes.size,
  }));
/** Moves the page's clock (window.__srNow) on by `ms`. */
const tick = (page, ms) =>
  page.evaluate((m) => {
    window.__t += m;
  }, ms);
/** The text of the first element matching `sel`, or ''. */
const text = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    return e ? e.textContent : '';
  }, sel);

/** A finger swipe from (x, y1) to (x, y2), in four moves. */
async function swipe(cdp, x, y1, y2) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y1 }] });
  for (let k = 1; k <= 4; k++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y1 + ((y2 - y1) * k) / 4 }],
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/**
 * A fresh page of the built Claude version, with its clock stopped at 1000 ms (move it with tick).
 * @param {object} browser from launch()
 * @param {object} [o] width, height, touch (a phone), scheme ('light' or 'dark'), reduced (reduced motion),
 *   plain (the flowing layout instead of the thread; on unless false), init (a script run first), platform
 *   (install the stand-ins), seed and answer (for the stand-ins)
 * @returns {Promise<{ ctx: object, page: object, cdp: object }>}
 */
async function newPage(browser, o) {
  o = Object.assign(
    {
      width: 390,
      height: 780,
      touch: true,
      platform: false,
      scheme: 'light',
      seed: null,
      reduced: false,
      answer: ANSWER,
    },
    o,
  );
  const ctx = await browser.newContext({
    viewport: { width: o.width, height: o.height },
    deviceScaleFactor: 2,
    hasTouch: o.touch,
    isMobile: o.touch,
    colorScheme: o.scheme,
    reducedMotion: o.reduced ? 'reduce' : 'no-preference',
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) note('console: ' + m.text());
  });
  page.on('pageerror', (e) => note('pageerror: ' + e.message));
  await page.addInitScript((plain) => {
    window.__t = 1000;
    window.__srNow = () => window.__t;
    window.__srSkipTitle = !window.__withTitle;
    window.__srPlain = plain;
  }, o.plain !== false);
  if (o.init) await page.addInitScript(o.init);
  if (o.platform) await page.addInitScript(installPlatform, { seed: o.seed, answer: o.answer });
  await page.goto(file);
  await page.waitForTimeout(300);
  return { ctx, page, cdp: await ctx.newCDPSession(page) };
}

const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

module.exports = { file, shots, shot, noOverflow, viewOf, sess, tick, text, swipe, newPage, launch, ANSWER };
