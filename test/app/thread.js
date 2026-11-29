// The thread layout: the title and sentence cards, the dot and line, grey, pink and ringed dots, the six themes and
// six accents, focus in the thread, and switching layout and back. A fresh phone page on the sample text with
// its title, in the layout a reader gets by default (plain: false).
'use strict';
const { shot, noOverflow, text, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  console.log('T: the thread layout, themes and long sentences');
  const { ctx, page } = await newPage(browser, {
    plain: false,
    init: () => {
      window.__withTitle = true;
      window.__srSkipTitle = false;
    },
  });
  await page.click('#start-sample');
  await page.waitForTimeout(400);
  const t0 = await page.evaluate(() => {
    const T = document.getElementById('text'),
      h1 = T.querySelector('.head h1'),
      d = document.getElementById('th-dot'),
      r = h1.getBoundingClientRect(),
      tr = T.getBoundingClientRect(),
      dr = d.getBoundingClientRect();
    return {
      layout: document.getElementById('reader').dataset.layout,
      thread: T.classList.contains('thread'),
      h1card: h1.classList.contains('is-current') && getComputedStyle(h1).borderRadius === '18px',
      dotY: dr.top + 7 - r.top,
      dotX: Math.round(dr.left + 7),
      lineX: Math.round(tr.left + parseFloat(getComputedStyle(T, '::before').left) + 1),
      count: document.getElementById('count').textContent,
      sec: document.getElementById('where-sec').textContent,
      next0: document.querySelector('.chunk[data-i="0"]').classList.contains('is-next'),
      focus: document.getElementById('reader').dataset.focus,
      progress: getComputedStyle(document.querySelector('.progress')).display,
    };
  });
  check(
    t0.layout === 'thread' && t0.thread && t0.h1card && t0.focus === '0' && t0.progress === 'none',
    'the thread should be the layout to begin with, focus off, the title the first card: ' + JSON.stringify(t0),
  );
  check(
    t0.dotY > 18 && t0.dotY < 40 && Math.abs(t0.dotX - t0.lineX) <= 1,
    'the dot should sit on the line beside the title card: ' + JSON.stringify(t0),
  );
  check(
    t0.count === 'Title' && /^· \d+ min read$/.test(t0.sec) && t0.next0,
    'the place should read "Title · n min read" and the first sentence should be shown in full: ' + JSON.stringify(t0),
  );
  await noOverflow(page, 'thread on the title');
  // no probe before chunk 9999, so no question interrupts the layout checks below
  await page.evaluate(() => {
    window.__sr.session.nextControl = 9999;
  });
  await page.tap('#next');
  await page.waitForTimeout(350);
  const t1 = await page.evaluate(() => {
    const c = document.querySelector('.chunk.is-current'),
      cs = getComputedStyle(c),
      row = document.querySelector('.chunk[data-i="5"]'),
      rs = getComputedStyle(row),
      d = document.getElementById('th-dot'),
      f = document.getElementById('th-fill'),
      T = document.getElementById('text');
    return {
      i: c.dataset.i,
      hd: c.dataset.hd,
      before: getComputedStyle(c, '::before').content,
      card: cs.borderRadius === '18px' && cs.whiteSpace === 'normal' && cs.backgroundColor === 'rgb(255, 255, 255)',
      row: rs.whiteSpace === 'nowrap' && rs.textOverflow === 'ellipsis' && row.getBoundingClientRect().height < 26,
      rowSize: parseFloat(rs.fontSize),
      cardSize: parseFloat(cs.fontSize),
      next: document.querySelector('.chunk.is-next').dataset.i,
      dotY: d.getBoundingClientRect().top - c.getBoundingClientRect().top,
      fill: parseFloat(f.style.height) - parseFloat(d.style.top),
      count: document.getElementById('count').textContent,
      sec: document.getElementById('where-sec').textContent,
      h1: T.querySelector('.head h1').classList.contains('is-current'),
    };
  });
  check(
    t1.i === '0' && /^Sentence 1 /.test(t1.hd) && /SENTENCE 1|Sentence 1/i.test(t1.before) && t1.card && !t1.h1,
    'Next should open the first sentence as a card with its header: ' + JSON.stringify(t1),
  );
  check(
    t1.row && t1.rowSize < t1.cardSize * 0.8 && t1.next === '1' && t1.dotY > 5 && t1.dotY < 20 && t1.fill === 7,
    'other sentences should be one quiet line each, the next one in full, the dot beside the card and the line filled down to it: ' +
      JSON.stringify(t1),
  );
  check(
    t1.count === '1 / ' + (await page.evaluate(() => window.__sr.session.chunks.length)) &&
      /^· \d+ min left$/.test(t1.sec),
    'the place should read "1 / n · x min left": ' + t1.count + ' ' + t1.sec,
  );
  await shot(page, 'T1-thread.png');
  // steady reading: the card moves down the line, the page scrolls only when it must, read sentences get a dot
  const tops = [];
  for (let k = 0; k < 7; k++) {
    await page.evaluate(() => {
      const c = window.__sr.session.chunks[window.__sr.session.cur];
      window.__t += 1500 + c.words * 280; // more than enough time for this sentence: on pace
    });
    await page.tap('#next');
    await page.waitForTimeout(80);
    tops.push(
      await page.evaluate(() => {
        const p = document.getElementById('page').getBoundingClientRect(),
          c = document.querySelector('.chunk.is-current').getBoundingClientRect();
        return Math.round(((c.top - p.top) / p.height) * 100);
      }),
    );
  }
  const t2 = await page.evaluate(() => ({
    read: document.querySelectorAll('.chunk.is-read').length,
    readDot: getComputedStyle(document.querySelector('.chunk.is-read'), '::before').backgroundColor,
    off: document.querySelectorAll('.chunk.is-off').length,
    scroll: document.getElementById('page').scrollTop,
  }));
  check(
    tops.every((y) => y >= 8 && y <= 60) && t2.read === 7 && t2.readDot === 'rgb(180, 185, 194)' && t2.off === 0,
    'reading steadily, the card should stay in the upper part of the screen, read sentences should get grey dots and none pink: ' +
      JSON.stringify({ tops, t2 }),
  );
  // rushing: once the model sees it, those sentences get pink dots
  for (let k = 0; k < 7; k++) {
    await page.evaluate(() => {
      window.__t += 450; // under half a second a sentence: far too fast to be reading
    });
    await page.tap('#next');
    await page.waitForTimeout(60);
    if (await page.isVisible('#ans-off')) {
      await page.tap('#ans-off');
      await page.waitForTimeout(80);
      if (await page.isVisible('#rw-stay')) await page.tap('#rw-stay');
      await page.waitForTimeout(80);
    }
  }
  const t3 = await page.evaluate(() => ({
    off: document.querySelectorAll('.chunk.is-off').length,
    pink: document.querySelector('.chunk.is-off')
      ? getComputedStyle(document.querySelector('.chunk.is-off'), '::before').backgroundColor
      : '',
  }));
  check(
    t3.off >= 2 && t3.pink === 'rgb(194, 37, 92)',
    'sentences tapped through without reading should get pink dots: ' + JSON.stringify(t3),
  );
  // marking a read sentence gives its dot a blue ring
  await page.evaluate(() => document.querySelector('.chunk[data-i="2"]').scrollIntoView({ block: 'center' }));
  await page.tap('.chunk[data-i="2"]');
  const t4 = await page.evaluate(() => {
    const e = document.querySelector('.chunk[data-i="2"]'),
      b = getComputedStyle(e, '::before');
    return { noted: e.classList.contains('is-noted'), ring: b.borderTopColor, width: b.borderTopWidth };
  });
  check(
    t4.noted && t4.ring === 'rgb(31, 79, 216)' && t4.width === '2px',
    'a marked sentence should get a blue ring on the line: ' + JSON.stringify(t4),
  );
  // themes and accents
  await page.tap('#aa');
  await page.waitForTimeout(200);
  const sw = await page.evaluate(() => ({
    th: [...document.querySelectorAll('#settings [data-th]')]
      .map((b) => b.dataset.th + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))
      .join(),
    acc: [...document.querySelectorAll('#settings [data-acc]')]
      .map((b) => b.dataset.acc + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))
      .join(),
    size: (() => {
      const i = document.querySelector('#settings [data-acc="sun"] i').getBoundingClientRect();
      return [Math.round(i.width), Math.round(i.height)];
    })(),
    oneRow: new Set(
      [...document.querySelectorAll('#settings [data-th]')].map((b) => Math.round(b.getBoundingClientRect().top)),
    ).size,
    rows: [...document.querySelectorAll('#settings .set')]
      .filter((s) => !s.hidden)
      .map((s) => s.firstElementChild.textContent)
      .join(),
  }));
  check(
    sw.th === 'paper*,cream,sage,mist,graphite,night' &&
      sw.acc === 'ink*,sun,apricot,fern,mint,lilac' &&
      sw.size.join() === '28,28' &&
      sw.oneRow === 1,
    'Aa should offer six themes and six accents, each in one row, with Paper and Ink chosen: ' + JSON.stringify(sw),
  );
  check(
    (/^Theme,Accent,Text size,Layout,Each step,Reading aids,Highlight/.test(sw.rows) &&
      !/Changing colours/.test(await text(page, '#settings'))) ||
      /^Theme,Accent,Text size,Layout,Each step,Reading aids,Highlight/.test(sw.rows),
    'the settings should be Theme, Accent, Text size, Layout, Each step, Reading aids, Highlight…: ' + sw.rows,
  );
  check(
    !(await page.isVisible('#hl-colours')),
    'Changing colours should not be offered in the thread, where the accent marks your place',
  );
  await page.tap('#settings [data-th="cream"]');
  const c1 = await page.evaluate(() => ({
    th: document.documentElement.dataset.th,
    theme: document.documentElement.dataset.theme,
    bg: getComputedStyle(document.body).backgroundColor,
    saved: window.__sr.store.theme,
    pressed: document.querySelector('#settings [data-th="cream"]').getAttribute('aria-pressed'),
  }));
  check(
    c1.th === 'cream' &&
      c1.theme === 'light' &&
      c1.bg === 'rgb(243, 237, 226)' &&
      c1.saved === 'cream' &&
      c1.pressed === 'true',
    'Cream should colour the page and be remembered: ' + JSON.stringify(c1),
  );
  await page.tap('#settings [data-th="night"]');
  await page.tap('#settings [data-acc="lilac"]');
  const c2 = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    bg: getComputedStyle(document.body).backgroundColor,
    dot: getComputedStyle(document.getElementById('th-dot')).backgroundColor,
    next: getComputedStyle(document.getElementById('next')).backgroundColor,
    ink: getComputedStyle(document.querySelector('.chunk.is-current')).color,
    panel: getComputedStyle(document.getElementById('settings')).backgroundColor,
  }));
  check(
    c2.theme === 'dark' &&
      c2.bg === 'rgb(5, 5, 6)' &&
      c2.dot === 'rgb(123, 92, 240)' &&
      c2.next === 'rgb(123, 92, 240)' &&
      c2.ink === 'rgb(221, 225, 231)',
    'Night with a Lilac accent should darken the page and colour the dot and Next: ' + JSON.stringify(c2),
  );
  await page.tap('#aa');
  await page.waitForTimeout(300);
  await shot(page, 'T2-night-lilac.png');
  await noOverflow(page, 'thread, night');
  await page.tap('#aa');
  await page.tap('#settings [data-th="paper"]');
  await page.tap('#settings [data-acc="ink"]');
  // focus in the thread
  await page.tap('#aid-focus');
  await page.tap('#aa');
  await page.waitForTimeout(400);
  const f1 = await page.evaluate(() => {
    const alpha = (c) => {
      const m = /\/\s*([\d.]+)\s*\)$/.exec(c) || /rgba\([^)]*,\s*([\d.]+)\)/.exec(c);
      return m ? Number(m[1]) : 1;
    };
    const row =
      document.querySelector('.chunk.is-read:not(.is-current)') ||
      document.querySelector('.chunk:not(.is-current):not(.is-next)');
    return {
      row: alpha(getComputedStyle(row).color),
      dot: alpha(getComputedStyle(row, '::before').borderTopColor) * Number(getComputedStyle(row).opacity),
      line: getComputedStyle(document.getElementById('th-dot')).opacity,
      card: getComputedStyle(document.querySelector('.chunk.is-current')).opacity,
      border: getComputedStyle(document.querySelector('.chunk.is-current')).borderTopColor,
    };
  });
  check(
    f1.row < 0.4 && f1.dot === 1 && f1.line === '1' && f1.card === '1' && f1.border === 'rgb(21, 24, 29)',
    'focus in the thread should fade the text of everything but the card, keep the line and its dots, and outline the card in the accent: ' +
      JSON.stringify(f1),
  );
  await shot(page, 'T3-focus.png');
  await page.tap('#aa');
  await page.tap('#aid-focus');
  // switching layout
  await page.tap('[data-layout="flowing"]');
  const l1 = await page.evaluate(() => ({
    thread: document.getElementById('text').classList.contains('thread'),
    dot: getComputedStyle(document.getElementById('th-dot')).display,
    count: document.getElementById('count').textContent,
    next: document.querySelectorAll('.chunk.is-next').length,
    parts: document.getElementById('parts-set').hidden,
    colours: document.getElementById('hl-colours').hidden,
  }));
  check(
    !l1.thread && l1.dot === 'none' && / of /.test(l1.count) && l1.next === 0 && l1.parts && !l1.colours,
    'switching to Paragraphs should leave the thread entirely: ' + JSON.stringify(l1),
  );
  await page.tap('[data-layout="thread"]');
  const l2 = await page.evaluate(() => ({
    thread: document.getElementById('text').classList.contains('thread'),
    next: document.querySelectorAll('.chunk.is-next').length,
    count: document.getElementById('count').textContent,
  }));
  check(
    l2.thread && l2.next === 1 && / \/ /.test(l2.count),
    'and back to Thread should restore it: ' + JSON.stringify(l2),
  );
  await ctx.close();
};
