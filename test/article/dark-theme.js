// A phone in dark mode with no theme chosen gets Graphite; settings stored in the older form (v: 2, with the page
// layout) are moved to the thread once, and a later choice of Paragraphs is kept. A fresh news page whose
// userscript storage (window.GM) is a stand-in holding those older settings.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__saved = [];
    window.GM = {
      getValue: async () => JSON.stringify({ v: 2, layout: 'flowing', focus: true, size: 5, name: '', sweep: false }),
      setValue: async (k, v) => {
        window.__saved.push(v);
      },
    };
  });
  await addScripts(page, dir, 'article.js');
  await page.waitForTimeout(150); // GM.getValue is asynchronous: let the stored settings load
  await page.evaluate(() => window.__srArticle.open());
  await page.waitForTimeout(300);
  const d0 = await sh(page, (r) => ({
    th: r.querySelector('.root').dataset.th,
    layout: r.querySelector('.root').dataset.layout,
    focus: r.querySelector('.root').dataset.focus,
    bg: getComputedStyle(r.querySelector('.root')).backgroundColor,
    ink: getComputedStyle(r.querySelector('.band h1')).color,
    card: getComputedStyle(r.querySelector('.band h1')).backgroundColor,
  }));
  const set0 = await page.evaluate(() => window.__srArticle.state().settings);
  check(
    d0.th === 'graphite' &&
      d0.bg === 'rgb(18, 20, 24)' &&
      d0.ink === 'rgb(236, 238, 241)' &&
      d0.card === 'rgb(27, 30, 36)',
    'on a dark phone, with no theme chosen, the reader should open in Graphite: ' + JSON.stringify(d0),
  );
  check(
    d0.layout === 'thread' && d0.focus === '0' && set0.size === 5 && set0.v === 3,
    'settings saved before the thread should move to it once, with focus off and the rest kept: ' +
      JSON.stringify([d0.layout, d0.focus, set0.size, set0.v]),
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await sh(page, (r) => r.querySelector('#layout-flowing').click());
  check(
    await page.evaluate(() => {
      const last = JSON.parse(window.__saved[window.__saved.length - 1] || '{}');
      return last.layout === 'flowing' && last.v === 3;
    }),
    'choosing Paragraphs afterwards should be saved, and not be moved back',
  );
  check(errors.length === 0, 'no errors on a dark phone: ' + errors.join(' / '));
  await ctx.close();
};
