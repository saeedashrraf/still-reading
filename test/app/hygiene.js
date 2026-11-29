// Page hygiene on the start page, the reader and the results: no duplicate ids, every control named, every field
// labelled; then the contrast of each colour pair, read from src/app/styles/tokens.css, in light and dark.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { shot, tick, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

function contrast(a, b) {
  const lum = (hex) => {
    const v = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

module.exports = async ({ browser }) => {
  console.log('D: page hygiene');
  const { ctx, page } = await newPage(browser, { platform: true });
  const audit = async (label) => {
    const a = await page.evaluate(() => {
      const ids = {};
      for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1;
      const dup = Object.keys(ids).filter((k) => ids[k] > 1);
      const unnamed = Array.from(document.querySelectorAll('button, a[href]'))
        .filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label')))
        .map((b) => b.id || b.outerHTML.slice(0, 40));
      const unlabelled = Array.from(document.querySelectorAll('input, textarea, select'))
        .filter(
          (i) =>
            !(i.id && document.querySelector(`label[for="${i.id}"]`)) &&
            !i.getAttribute('aria-label') &&
            !i.closest('label'),
        )
        .map((i) => i.id || i.outerHTML.slice(0, 40));
      return { dup, unnamed, unlabelled, lang: document.documentElement.lang, title: document.title };
    });
    check(a.dup.length === 0, label + ': duplicate ids ' + a.dup);
    check(a.unnamed.length === 0, label + ': controls without a name ' + a.unnamed);
    check(a.unlabelled.length === 0, label + ': form fields without a label ' + a.unlabelled);
    check(a.lang === 'en' && a.title === 'Still Reading?', label + ': language or title missing');
  };
  await audit('home');
  await page.click('#start-sample');
  for (let i = 0; i < 9; i++) {
    await tick(page, 3500);
    await page.click('#next');
    if (await page.isVisible('#sheet')) {
      await audit('reader with sheet');
      await page.click('#ans-on');
    }
  }
  await audit('reader');
  await page.click('#stop');
  await page.waitForTimeout(300);
  await audit('results');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(150);
  await shot(page, '23-results-dark.png');
  await ctx.close();

  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'app', 'styles', 'tokens.css'), 'utf8');
  const block = (re) => {
    const out = {};
    const m = css.match(re);
    for (const t of m[1].matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) out[t[1]] = t[2];
    return out;
  };
  const light = block(/:root \{([\s\S]*?)\n\}/);
  const dark = block(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/);
  const pairs = [
    ['ink', 'paper', 7],
    ['ink', 'surface', 7],
    ['muted', 'paper', 4.5],
    ['muted', 'surface', 4.5],
    ['ink-read', 'paper', 4.5],
    ['off', 'paper', 4.5],
    ['off', 'surface', 3],
    ['bar', 'surface', 3],
    ['cta-ink', 'cta', 7],
    ['note', 'paper', 3],
    ['focus', 'paper', 3],
  ];
  for (const [name, tokens] of [
    ['light', light],
    ['dark', dark],
  ]) {
    for (const [fg, bg, min] of pairs) {
      const r = contrast(tokens[fg], tokens[bg]);
      check(r >= min, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
    }
  }
  console.log(
    `  contrast, light: text ${contrast(light.ink, light.paper).toFixed(1)}:1, secondary ${contrast(light.muted, light.paper).toFixed(1)}:1; dark: text ${contrast(dark.ink, dark.paper).toFixed(1)}:1, secondary ${contrast(dark.muted, dark.paper).toFixed(1)}:1`,
  );
};
