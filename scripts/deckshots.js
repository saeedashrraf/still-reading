/* node scripts/deckshots.js — the "fits your time" screens for the presentation.
 * A simulated reader with a known pace asks for a one-minute answer; Claude is a stand-in. */
'use strict';
const path = require('node:path');
const { chromium } = require('../build/tools.js').playwright();
const core = require('../test/helpers/core.js');
const file = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
const shots = path.join(__dirname, '..', 'shots');
const ANSWER = `Jet lag happens because the clock inside your body is still set to the place you left.

That clock sits in the brain and runs on a cycle of about a day. It decides when you feel sleepy, hungry and alert. Daylight is what keeps it on time, mainly through light reaching your eyes in the morning and evening.

A long flight moves you faster than the clock can follow. It shifts by only about an hour a day. So after crossing six time zones your body may need most of a week to catch up. Until then it asks for sleep at lunch and for dinner at three in the night.

Flying east is usually harder than flying west. Going east you must fall asleep earlier than your body wants. Going west you only have to stay up late, which most people find easier.

Three things help the clock move. Get outside in daylight at your destination, above all in the morning after an eastward flight. Eat and sleep on local time from the first day. Keep naps short, under half an hour, so you are still tired at night.

I cannot check current medical advice from here, so ask a doctor before using sleep aids.`;

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const mu = Math.log(60 / 250);
  await page.addInitScript(
    (arg) => {
      window.__t = 1000;
      window.__srNow = () => window.__t;
      localStorage.setItem(
        'still-reading:v1',
        JSON.stringify({ rev: 1, sessions: 6, pace: { mu: arg.mu, sigma: 0.24 } }),
      );
      const sample = async (input, o) => {
        if (o && o.onText) o.onText({ text: arg.answer });
        return { text: arg.answer, truncated: false };
      };
      window.claude = { use: (name) => Promise.resolve(name === 'sample' ? sample : null) };
    },
    { mu, answer: ANSWER },
  );
  await page.goto(file);
  await page.waitForTimeout(300);
  await page.fill('#ask-text', 'Why do we get jet lag?');
  await page.tap('#ask-form .seg[data-seconds="60"]');
  await page.screenshot({ path: path.join(shots, '30-fit-ask.png') });
  await page.click('#ask-start');
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => ({
    brief: window.__sr.session ? null : null,
    loads: window.__sr.session.chunks.map((c) => c.load),
    words: window.__sr.session.chunks.reduce((a, c) => a + c.words, 0),
    hint: document.querySelector('#text .hint').textContent.slice(0, 60),
  }));
  console.log(info.words, 'words;', info.hint);
  await page.screenshot({ path: path.join(shots, '31-fit-reader.png') });
  const rng = core.mulberry32(11);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  for (let i = 0; i < info.loads.length; i++) {
    await page.evaluate(
      (ms) => {
        window.__t += ms;
      },
      350 + 1000 * Math.exp(mu + Math.log(info.loads[i]) + 0.16 * gauss()),
    );
    await page.click('#next');
    if (await page.isVisible('#sheet')) await page.click('#ans-on');
  }
  await page.waitForTimeout(400);
  console.log(await page.evaluate(() => document.getElementById('res-sub').textContent));
  await page.screenshot({ path: path.join(shots, '32-fit-result.png') });
  await browser.close();
})();
