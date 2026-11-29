// The settings panel (Aa): clicks and the sound switch, focus, short lines, wider spacing, text size, the two
// highlight settings and the layout, each remembered in browser storage. Continues on the sample text of reading.js.
'use strict';
const { shot, noOverflow, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  // clicks: on by default, one sound per sentence; the switch silences them and is remembered
  const before = await page.evaluate(() => window.__sr.sounds);
  await page.tap('#aa');
  check(
    before >= 6 && (await text(page, '#sound-toggle')) === 'Sound on' && (await page.isVisible('#settings')),
    'moving through sentences should click, and Aa should open the settings: ' + before,
  );
  await shot(page, '02b-settings.png');
  await noOverflow(page, 'settings panel');
  await page.tap('#sound-toggle');
  const offNow = await page.evaluate(() => ({
    label: document.getElementById('sound-toggle').textContent,
    pressed: document.getElementById('sound-toggle').getAttribute('aria-pressed'),
    n: window.__sr.sounds,
    saved: window.__sr.store.sound,
  }));
  // focus, in the page layout: the paragraph you are in stays, the rest fades back
  await page.tap('#aid-focus');
  await page.tap('#aa');
  await page.waitForTimeout(450); // the fade is a transition: wait for it to end before reading the opacity
  const foc = await page.evaluate(() => ({
    r: document.getElementById('reader').dataset.focus,
    lit: getComputedStyle(document.querySelector('#text > p.is-here')).opacity,
    other: getComputedStyle(document.querySelector('#text > p:not(.is-here)')).opacity,
    cur: window.__sr.session.cur,
  }));
  check(
    foc.r === '1' && foc.lit === '1' && Number(foc.other) < 0.5,
    'focus, in the page layout, should keep the paragraph you are in and fade the rest: ' + JSON.stringify(foc),
  );
  await page.tap('#aa');
  await page.tap('#aid-focus');
  const ls0 = await page.evaluate(() => ({
    pressed: ['focus', 'short', 'wide']
      .map((k) => document.getElementById('aid-' + k).getAttribute('aria-pressed'))
      .join(),
    sweep: document.getElementById('hl-sweep').getAttribute('aria-pressed'),
    ls: getComputedStyle(document.querySelector('#text p')).letterSpacing,
    r: document.getElementById('reader').dataset.focus,
  }));
  check(
    ls0.pressed === 'false,false,true' && ls0.r === '0' && ls0.sweep === 'false' && parseFloat(ls0.ls) > 0,
    'focus and short lines off, wider spacing on, and a still highlight to begin with: ' + JSON.stringify(ls0),
  );
  const wCol = await page.evaluate(() => document.getElementById('text').getBoundingClientRect().width);
  await page.tap('#aid-short');
  const short = await page.evaluate(() => ({
    w: document.getElementById('text').getBoundingClientRect().width,
    saved: window.__sr.store.short,
    fs: parseFloat(getComputedStyle(document.getElementById('text')).fontSize),
  }));
  check(
    short.saved === true && short.w < wCol - 20 && short.w <= short.fs * 15 + 110,
    'Short lines should narrow the column to about fifteen letters-widths of text: ' +
      wCol +
      ' to ' +
      JSON.stringify(short),
  );
  await noOverflow(page, 'short lines');
  await page.tap('#aid-short');
  await page.tap('#aid-wide');
  const aids1 = await page.evaluate(() => ({
    ls: getComputedStyle(document.querySelector('#text p')).letterSpacing,
    w: document.getElementById('text').getBoundingClientRect().width,
  }));
  check(
    aids1.ls === 'normal' && Math.abs(aids1.w - wCol) < 1,
    'each aid should switch off again: ' + JSON.stringify(aids1),
  );
  await page.tap('#aid-wide');
  // more taps than there are sizes: the button turns disabled at the smallest, so a failed tap is expected
  for (let i = 0; i < 8; i++) await page.tap('#size-down', { force: true }).catch(() => {});
  const tiny = await page.evaluate(() => ({
    fs: parseFloat(getComputedStyle(document.querySelector('#text .chunk')).fontSize),
    off: document.getElementById('size-down').disabled,
    saved: window.__sr.store.size2,
  }));
  check(
    tiny.off && tiny.saved === 0 && tiny.fs > 12 && tiny.fs < 15.5,
    'the text should go down to a size smaller than before (about 13 px): ' + JSON.stringify(tiny),
  );
  for (let i = 0; i < 4; i++) await page.tap('#size-up');
  // the two highlight settings: a word at a time at reading pace, and a new colour each step
  await page.tap('#hl-sweep');
  const hl0 = await page.evaluate(() => {
    const c = document.querySelector('.chunk.is-current');
    const ws = [...c.querySelectorAll('.w')];
    return {
      rows: [...document.querySelectorAll('#settings .set > span:first-child, #settings .set > label')]
        .filter((x) => !x.parentElement.hidden)
        .map((x) => x.textContent)
        .join(),
      sweep: c.classList.contains('sweep'),
      n: ws.length,
      words: c.textContent.trim().split(/\s+/).length,
      d0: ws[0].style.animationDelay,
      joined:
        ws
          .slice(0, 5)
          .every(
            (w, k) =>
              k === 0 ||
              parseFloat(w.style.animationDelay) -
                (parseFloat(ws[k - 1].style.animationDelay) + parseFloat(ws[k - 1].style.animationDuration)) >=
                40,
          ) && getComputedStyle(ws[1]).animationTimingFunction === 'ease-in-out',
      speed: document.getElementById('hl-speed').textContent,
      d3: ws[3] ? parseFloat(ws[3].style.animationDelay) : 600,
      only: document.querySelectorAll('#text .w').length,
      pressed:
        document.getElementById('hl-sweep').getAttribute('aria-pressed') +
        document.getElementById('hl-colours').getAttribute('aria-pressed'),
      hue: getComputedStyle(c).getPropertyValue('--hue').trim(),
    };
  });
  check(
    /Highlight/.test(hl0.rows) &&
      hl0.pressed === 'truetrue' &&
      hl0.joined &&
      hl0.sweep &&
      hl0.n === hl0.words &&
      hl0.only === hl0.n &&
      hl0.d0 === '0ms' &&
      hl0.d3 > 500 &&
      hl0.d3 < 2600 &&
      hl0.speed === '0.7×',
    'the lit sentence should be laid down a word at a time with a pause between words, at 0.7 speed to begin with, and only that sentence: ' +
      JSON.stringify(hl0),
  );
  await page.tap('#hl-faster');
  await page.tap('#hl-faster');
  await page.tap('#hl-faster');
  const hlF = await page.evaluate(() => ({
    d3: parseFloat(document.querySelectorAll('.chunk.is-current .w')[3].style.animationDelay),
    label: document.getElementById('hl-speed').textContent,
    saved: window.__sr.store.hlSpeed,
  }));
  check(
    hlF.label === '1×' && hlF.saved === 1 && Math.abs(hlF.d3 / hl0.d3 - 0.7) < 0.06,
    'Faster should speed up the highlight on the sentence being read, and be remembered: ' +
      JSON.stringify([hl0.d3, hlF]),
  );
  await page.tap('#hl-slower');
  await page.tap('#hl-slower');
  await page.tap('#hl-slower');
  await page.tap('#hl-sweep');
  await page.tap('#hl-colours');
  const hl1 = await page.evaluate(() => ({
    w: document.querySelectorAll('.w').length,
    sweep: !!document.querySelector('.chunk.sweep'),
    img: getComputedStyle(document.querySelector('.chunk.is-current')).backgroundImage,
    hue: getComputedStyle(document.querySelector('.chunk.is-current')).getPropertyValue('--hue').trim(),
    saved: [window.__sr.store.sweep2, window.__sr.store.colours].join(),
  }));
  check(
    hl1.w === 0 &&
      !hl1.sweep &&
      /gradient/.test(hl1.img) &&
      /255, 225, 77/.test(hl1.img) &&
      hl1.hue === '255, 225, 77' &&
      hl1.saved === 'false,false',
    'with both off the sentence should be one yellow marker stroke at once, and the choice remembered: ' +
      JSON.stringify(hl1).slice(0, 200),
  );
  await page.tap('#hl-colours');
  await page.tap('#aa');
  await page.tap('.chunk[data-i="1"]');
  await page.tap('#aa');
  await page.tap('#hl-sweep');
  await page.tap('#aa');
  await page.tap('.chunk[data-i="1"]');
  check(!(await page.isVisible('#settings')), 'touching the text should close the settings');
  await page.tap('#aa');
  check(
    offNow.label === 'Sound off' &&
      offNow.pressed === 'false' &&
      offNow.saved === false &&
      (await page.evaluate(() => window.__sr.sounds)) === offNow.n,
    'Sound off should silence the clicks: ' + JSON.stringify(offNow),
  );
  await page.tap('#sound-toggle');
  check(
    (await text(page, '#sound-toggle')) === 'Sound on' &&
      (await page.evaluate(() => window.__sr.sounds)) === offNow.n + 1,
    'Sound on should click once to confirm',
  );
  check(
    !(await page.evaluate(() => document.getElementById('text').classList.contains('stacked'))) &&
      (await page.getAttribute('.seg[data-layout="flowing"]', 'aria-pressed')) === 'true',
    'paragraphs should be the layout to start with',
  );
  await page.tap('.seg[data-layout="stacked"]');
  check(
    await page.evaluate(
      () => document.getElementById('text').classList.contains('stacked') && window.__sr.store.layout === 'stacked',
    ),
    'one sentence per line should still be there to choose',
  );
  await page.waitForTimeout(350);
  await shot(page, '03-reader-stacked.png');
  await page.tap('.seg[data-layout="flowing"]');
  const sz0 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#text .chunk')).fontSize));
  await page.tap('#size-up');
  const sz1 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#text .chunk')).fontSize));
  await page.tap('#size-down');
  await page.tap('#size-down');
  const sz2 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#text .chunk')).fontSize));
  check(
    sz1 > sz0 + 1 && sz2 < sz0 - 0.5 && (await page.evaluate(() => window.__sr.store.size2)) === 3,
    'A+ and A− should change the text size and remember it: ' + [sz0, sz1, sz2].join(' '),
  );
  await page.tap('#size-up');
  await page.tap('#aa');
  check(!(await page.isVisible('#settings')), 'Aa should close the settings again');
  await page.waitForTimeout(350);
};
