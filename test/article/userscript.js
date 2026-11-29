// The bundled userscript (dist/still-reading-article.user.js): plain ASCII, a userscript header, still parsing after
// invisible characters are stripped or the file is re-encoded, and run in the news page with a stand-in userscript
// manager (GM) the way a manager runs it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  console.log('F. the bundled userscript, run as a userscript manager runs it');
  const file = path.join(__dirname, '..', '..', 'dist', 'still-reading-article.user.js');
  const code = fs.readFileSync(file, 'utf8');
  check(
    !/[^\x09\x0A\x20-\x7E]/.test(code),
    'the userscript should be plain ASCII, so nothing on the way to the phone can drop or re-encode a character',
  );
  check(
    /^\/\/ ==UserScript==\n/.test(code) &&
      /\n\/\/ @version +\d+\.\d+\.\d+\n/.test(code) &&
      /\n\/\/ ==\/UserScript==\n/.test(code),
    'it should open with a userscript header',
  );
  // what a tool that removes invisible characters or re-encodes the file would leave must still parse
  let parses = true;
  try {
    new Function('GM', code.replace(/[­​﻿ ]/g, ''));
    new Function('GM', Buffer.from(code, 'utf8').toString('latin1'));
  } catch (e) {
    parses = false;
  }
  check(
    parses,
    'it should still parse after invisible characters are stripped or the file is read in another encoding',
  );
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  await page.evaluate((src) => {
    const store = {};
    const GM = {
      getValue: async (k, d) => (k in store ? store[k] : d),
      setValue: async (k, v) => {
        store[k] = v;
      },
      deleteValue: async (k) => {
        delete store[k];
      },
      xmlHttpRequest() {},
    };
    new Function('GM', 'GM_xmlhttpRequest', src).call(window, GM, () => {});
  }, code);
  // this page has no fake clock: the bundled script runs on real time, so the waits here are real
  await page.waitForTimeout(1200);
  const offer = await sh(page, (r) => {
    const b = [...r.querySelectorAll('button')].find(
      (x) => x.getBoundingClientRect().width > 0 && /^Read/.test(x.textContent),
    );
    if (!b) return null;
    const q = b.getBoundingClientRect();
    return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
  });
  check(!!offer, 'the bundled script should offer Read on an article');
  if (offer) {
    await page.touchscreen.tap(offer.x, offer.y);
    await page.waitForTimeout(600);
  }
  for (let i = 0; i < 3; i++) {
    const nx = await sh(page, (r) => {
      const b = [...r.querySelectorAll('.nb')].find((x) => /Next/.test(x.textContent));
      const q = b.getBoundingClientRect();
      return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
    });
    await page.touchscreen.tap(nx.x, nx.y);
    await page.waitForTimeout(700);
  }
  const b0 = await sh(page, (r) => ({
    cur: window.__srArticle.state().cur,
    layout: r.querySelector('.root').dataset.layout,
    hd: (r.querySelector('.chunk.is-current') || {}).dataset && r.querySelector('.chunk.is-current').dataset.hd,
    place: r.querySelector('.place').textContent,
  }));
  check(
    b0.cur === 2 &&
      b0.layout === 'thread' &&
      /^Sentence 3 {2}· {2}¶\d/.test(b0.hd || '') &&
      /^3 \/ \d+ · \d+ min left$/.test(b0.place),
    'tapping Read and Next in the bundled script should read in the thread, with its signs intact: ' +
      JSON.stringify(b0),
  );
  check(errors.length === 0, 'no errors from the bundled script: ' + errors.join(' / '));
  await ctx.close();
};
