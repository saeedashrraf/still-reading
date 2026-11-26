/* node test/browser.js — full walk-through of the built page in headless Chrome.
 *  A  phone, no Claude: swipes, taps, marks, detection, results, replay, notes as written, profile
 *  B  phone, Claude + database + downloads mocked: ask with a time budget, notes, file, check, follow-up, profile, sync
 *  C  robustness: tiny phone, desktop keyboard and wheel, reduced motion, storage failure, odd and hostile input, long text
 *  D  page hygiene: duplicate ids, unlabelled controls, contrast of the colour tokens
 * Screenshots go to shots/. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../build/tools.js').playwright();
const C = require('./helpers/core.js');
const Sample = require('./helpers/sample.js');
const file = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
const shots = path.join(__dirname, '..', 'shots');
fs.mkdirSync(shots, { recursive: true });
const problems = [];
let checks = 0;
const note = (m) => {
  problems.push(m);
  console.log('  PROBLEM: ' + m);
};
const check = (cond, m) => {
  checks++;
  if (!cond) note(m);
};
const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });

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
const viewOf = (page) =>
  page.evaluate(() =>
    ['home', 'paste', 'writing', 'reader', 'results'].find((v) => !document.getElementById(v).hidden),
  );
const sess = (page) =>
  page.evaluate(() => ({
    cur: window.__sr.session.cur,
    maxSeen: window.__sr.session.maxSeen,
    n: window.__sr.session.chunks.length,
    notes: window.__sr.session.notes.size,
  }));
const tick = (page, ms) =>
  page.evaluate((m) => {
    window.__t += m;
  }, ms);
const text = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    return e ? e.textContent : '';
  }, sel);

async function swipe(cdp, x, y1, y2) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y1 }] });
  for (let k = 1; k <= 4; k++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y1 + ((y2 - y1) * k) / 4 }],
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const ANSWER = [
  '## Short answer',
  'Bread goes stale faster in the fridge because cold speeds up the way its starch hardens.',
  '',
  'Fresh bread holds water inside soft starch. As it cools, the starch slowly packs back into firm crystals and pushes the water out. That change runs fastest a little above freezing, which is exactly where a fridge sits.',
  '',
  '## What to do instead',
  '1. Keep bread for the next two days at room temperature in a paper bag.',
  '2. Freeze what you will not eat soon, because freezing stops the change almost completely.',
  '3. Toast or warm a stale slice, which loosens the starch again for a short while.',
  '',
  '```',
  'room: 2 days   fridge: 1 day   freezer: 3 months',
  '```',
  '',
  'Mould is a separate problem. A fridge does slow mould down, so in a hot and humid kitchen the trade can still be worth it. I cannot check current food-safety guidance from here, so treat the numbers as rough.',
  '',
  'The short version is simple. Cold but not frozen is the worst place for the texture of bread. Either keep it out on the counter or freeze it properly, and never choose the middle. <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>',
].join('\n');

// Stand-ins for the page platform: Claude, the per-reader database, the viewer's identity and file saving.
function installPlatform(opts) {
  window.__calls = [];
  window.__mode = 'ok';
  window.__db = opts.seed || {};
  window.__saved = [];
  const reply = (textIn) => {
    if (textIn.includes('array of strings')) {
      const n = (textIn.match(/^\d+\. before:/gm) || []).length;
      return JSON.stringify(
        Array.from({ length: n }, (_, k) => 'Note ' + (k + 1) + ': starch hardens fastest just above freezing.'),
      );
    }
    if (textIn.includes('Reply with JSON only')) {
      const n = Number((textIn.match(/followed by (\d+) numbered/) || [0, 3])[1]);
      return (
        'Here you go:\n' +
        JSON.stringify(
          Array.from({ length: n }, (_, k) => ({
            target: k + 1,
            question: 'What does target ' + (k + 1) + ' say?',
            options: ['The right thing', 'A wrong thing', 'Another wrong thing'],
            answer: 0,
          })),
        )
      );
    }
    if (textIn.includes('small figure')) {
      if (typeof window.__fig === 'function') return window.__fig(textIn);
      if (window.__fig) return window.__fig;
      return textIn.includes('Passage:\nBread goes stale faster') && !/Passage:\n[^\n]*\. [A-Z]/.test(textIn)
        ? '{"kind":"compare","title":"Fridge against counter","sides":[{"title":"In the fridge","points":["Starch sets sooner","Stale in a day"]},{"title":"On the counter","points":["Starch sets slowly"]}]}'
        : 'Sure:\n{"kind":"flow","title":"How bread goes stale","items":[{"label":"Bread cools","note":"the starch starts to set"},{"label":"Water moves out of the starch"},{"label":"The crumb turns hard"}]}';
    }
    if (textIn.includes('about half its length'))
      return (
        window.__short ||
        'Bread goes stale faster in the fridge than on the counter. Cold makes the starch set sooner.\n\nFreeze what you will not eat in two days. Toast it straight from the freezer.'
      );
    if (textIn.includes('Explain what it is saying'))
      return 'This part says cold bread goes hard sooner. Starch is the main stuff in flour. When it cools it packs tight and squeezes water out.';
    if (textIn.includes('Say it another way'))
      return 'Cold makes the starch in bread stiffen sooner. That is all this part says.';
    if (textIn.includes('Write a short profile'))
      return 'This reader marks concrete instructions and numbers, and passes over background. The pattern is fairly clear.\n- Lead with what to do.\n- Give the number.\n- Keep background to one sentence.';
    return opts.answer;
  };
  const sample = async (input, o) => {
    o = o || {};
    window.__calls.push(input);
    (window.__tiers = window.__tiers || []).push(o.modelTier);
    if (window.__mode === 'rate') throw { code: 'rate_limited', message: 'slow down' };
    const textIn = typeof input === 'string' ? input : input[input.length - 1].content;
    const out = reply(textIn);
    if (o.onText) o.onText({ text: out.slice(0, 30), delta: out.slice(0, 30) });
    await new Promise((r) => setTimeout(r, 40));
    if (o.onText) o.onText({ text: out, delta: '' });
    return {
      text: out,
      truncated: false,
      modelApplied: window.__noModel ? undefined : 'claude-stand-in-' + (o.modelTier || 'default'),
    };
  };
  const listeners = {};
  const snapOf = (p) => ({
    id: p.split('/').pop(),
    exists: p in window.__db,
    data: () => (p in window.__db ? Object.freeze(JSON.parse(JSON.stringify(window.__db[p]))) : undefined),
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const fire = (p) => (listeners[p] || []).forEach((fn) => fn(snapOf(p)));
  window.__dbSet = (p, d) => {
    window.__db[p] = JSON.parse(JSON.stringify(d));
    fire(p);
  };
  const doc = (p) => ({
    id: p.split('/').pop(),
    path: p,
    get: async () => snapOf(p),
    set: async (d) => {
      await new Promise((r) => setTimeout(r, 15));
      window.__dbSet(p, d);
    },
    onSnapshot: (next) => {
      (listeners[p] = listeners[p] || []).push(next);
      setTimeout(() => next(snapOf(p)), 5);
      return () => {};
    },
  });
  const caps = {
    sample,
    db: { doc },
    user: { id: async () => 'u_test' },
    downloads: {
      save: async (req) => {
        window.__saved.push({ filename: req.filename, data: req.data });
        return { status: 'saved' };
      },
    },
  };
  window.claude = { use: (name) => new Promise((r) => setTimeout(() => r(caps[name] || null), 20)) };
}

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

/* ------------------------------------------------------------------ T */
async function scenarioT(browser) {
  console.log('T: the thread layout, themes and long sentences');
  const LONG =
    'Although the region agreed on Monday to pay just over half of the cost, the loan for the rest was costed at a rate that two councillors called optimistic, and the finance office has not yet said what would happen if rates rose before the contract is signed in the spring.';
  const MID =
    'The council will publish the full figures next month, and a public meeting to discuss them is planned for the first week of December in the main hall of the library on Harbour Street.';
  const TEXT =
    '# What it will cost\n\nThe council put the cost at 41 million, of which the region will pay just over half. The rest will come from a loan that the city will repay over thirty years. ' +
    LONG +
    ' Councillor Dana Whit voted against the plan in the end. ' +
    MID +
    ' The vote is final.\n\n## What happens to the ferry\n\n' +
    Array.from(
      { length: 10 },
      (_, i) => `The ferry sentence number ${i + 1} is here so that the text is long enough to read.`,
    ).join(' ');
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
      window.__t += 1500 + c.words * 280;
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
      window.__t += 450;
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

  // a long sentence: cut where a clause ends, shown as parts of one card
  {
    const { ctx, page } = await newPage(browser, { plain: false });
    await page.tap('#open-paste');
    await page.fill('#paste-text', TEXT);
    await page.tap('#paste-start');
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__sr.session.nextControl = 9999;
    });
    const parts = await page.evaluate(() =>
      window.__sr.session.chunks.filter((c) => c.parts > 1).map((c) => c.words + ':' + c.part),
    );
    check(
      parts.length === 4 &&
        parts.map((p) => p.split(':')[1]).join() === '0,1,0,1' &&
        parts.every((p) => Number(p.split(':')[0]) <= 30),
      'a 50-word and a 34-word sentence should each be cut into two parts at a clause break: ' + JSON.stringify(parts),
    );
    for (let k = 0; k < 10 && !(await page.evaluate(() => !!document.querySelector('.chunk.grp.is-current'))); k++) {
      await page.evaluate(() => {
        window.__t += 6000;
      });
      await page.tap('#next');
      await page.waitForTimeout(60);
    }
    const g1 = await page.evaluate(() => {
      const g = [...document.querySelectorAll('.chunk.grp')],
        f = g[0],
        l = g[g.length - 1];
      return {
        n: g.length,
        first: f.classList.contains('is-current'),
        hd: f.dataset.hd,
        radius: [getComputedStyle(f).borderTopLeftRadius, getComputedStyle(l).borderBottomLeftRadius].join(),
        grey: getComputedStyle(l).color,
        ink: getComputedStyle(f).color,
        sub: getComputedStyle(l, '::before').borderTopColor,
        gap: Math.round(l.getBoundingClientRect().top - f.getBoundingClientRect().bottom),
        next: document.querySelector('.chunk.is-next').dataset.i,
        last: l.dataset.i,
      };
    });
    check(
      g1.n === 2 &&
        g1.first &&
        /part 1 of 2/.test(g1.hd) &&
        g1.radius === '18px,18px' &&
        g1.grey !== g1.ink &&
        g1.gap === 0 &&
        Number(g1.next) === Number(g1.last) + 1,
      'the card should hold the whole sentence, the first part in ink and the second grey, with the next sentence after both: ' +
        JSON.stringify(g1),
    );
    await shot(page, 'T4-long-part1.png');
    await page.evaluate(() => {
      window.__t += 6000;
    });
    await page.tap('#next');
    await page.waitForTimeout(200);
    const g2 = await page.evaluate(() => {
      const g = [...document.querySelectorAll('.chunk.grp')];
      return {
        n: g.length,
        cur: g.findIndex((e) => e.classList.contains('is-current')),
        hd: g[0].dataset.hd,
        ink: getComputedStyle(g[1]).color,
        grey: getComputedStyle(g[0]).color,
        sub: getComputedStyle(g[1], '::before').backgroundColor,
      };
    });
    check(
      g2.n === 2 && g2.cur === 1 && /part 2 of 2/.test(g2.hd) && g2.ink !== g2.grey && g2.sub === 'rgb(21, 24, 29)',
      'Next should move to the second part in the same card: ' + JSON.stringify(g2),
    );
    await page.evaluate(() => {
      window.__t += 6000;
    });
    await page.tap('#next');
    check(
      await page.evaluate(
        () =>
          document.querySelectorAll('.chunk.grp').length === 0 &&
          document.querySelectorAll('.chunk.is-current').length === 1,
      ),
      'leaving the sentence should close the parts into rows again',
    );
    await page.tap('#back');
    check(
      await page.evaluate(
        () =>
          document.querySelectorAll('.chunk.grp').length === 2 &&
          document.querySelector('.chunk.grp-last').classList.contains('is-current'),
      ),
      'Back should return to the last part',
    );
    await page.tap('#aa');
    await page.tap('#parts-whole');
    check(
      !(await page.isVisible('#parts-note')) &&
        (await page.isVisible('#settings')) &&
        (await page.evaluate(
          () =>
            window.__sr.store.parts === false &&
            window.__sr.session.chunks.filter((c) => /^The council will publish/.test(c.text)).length === 1 &&
            document.querySelectorAll('.chunk.is-current').length === 1 &&
            window.__sr.session.cur === window.__sr.session.maxSeen + 1,
        )),
      'A whole sentence should be remembered and cut the text again at once, keeping your place',
    );
    await page.tap('#aa');
    await page.tap('#stop');
    await page.waitForTimeout(150);
    if ((await viewOf(page)) === 'results')
      await page.evaluate(() => document.getElementById('res-again') && document.getElementById('res-again').click());
    await page.goto(file);
    await page.waitForTimeout(200);
    await page.tap('#open-paste');
    await page.fill('#paste-text', TEXT);
    await page.tap('#paste-start');
    await page.waitForTimeout(300);
    const whole = await page.evaluate(() =>
      window.__sr.session.chunks
        .filter((c) => /^The council will publish/.test(c.text))
        .map((c) => c.words + ':' + c.parts),
    );
    check(
      whole.length === 1 && /^3\d:1$/.test(whole[0]),
      'with Keep whole, a 34-word sentence should be one step (only sentences over 45 words are still cut): ' +
        JSON.stringify(whole),
    );
    // the paragraph you are in sits on its own panel, between the page and the card
    await page.tap('#next');
    await page.waitForTimeout(700);
    await page.tap('#next');
    await page.waitForTimeout(700);
    const pp = await page.evaluate(() => {
      const here = document.querySelector('#text p.is-here'),
        other = document.querySelector('#text p:not(.is-here):not(.hint):not(.kicker)');
      const mate = here.querySelector('.chunk:not(.is-current)');
      return {
        panel: getComputedStyle(here, '::before').backgroundColor,
        page: getComputedStyle(document.getElementById('page')).backgroundColor,
        card: getComputedStyle(here.querySelector('.chunk.is-current')).backgroundColor,
        none: getComputedStyle(other, '::before').content,
        mate: mate ? getComputedStyle(mate).color : '',
        far: getComputedStyle(other.querySelector('.chunk')).color,
      };
    });
    check(
      pp.panel !== 'rgba(0, 0, 0, 0)' &&
        pp.panel !== pp.page &&
        pp.panel !== pp.card &&
        pp.none === 'none' &&
        (!pp.mate || pp.mate !== pp.far),
      'in the thread, the paragraph you are in should have its own panel, different from the page and from the card: ' +
        JSON.stringify(pp),
    );
    await shot(page, 'T6-paragraph.png');
    // a few words at a time
    await page.tap('#aa');
    check(
      (await page.evaluate(() =>
        ['parts-fine', 'parts-split', 'parts-whole']
          .map((id) => document.getElementById(id).getAttribute('aria-pressed'))
          .join(),
      )) === 'false,false,true',
      'Each step should show the choice made, among a few words, long sentences in parts and a whole sentence',
    );
    await page.tap('#parts-fine');
    check(
      await page.evaluate(
        () =>
          window.__sr.store.parts === 'fine' &&
          document.getElementById('parts-fine').getAttribute('aria-pressed') === 'true',
      ),
      'A few words should be remembered',
    );
    await page.tap('#aa');
    await page.tap('#stop');
    await page.waitForTimeout(150);
    if ((await viewOf(page)) === 'results')
      await page.evaluate(() => document.getElementById('res-again') && document.getElementById('res-again').click());
    await page.goto(file);
    await page.waitForTimeout(200);
    await page.tap('#open-paste');
    await page.fill('#paste-text', TEXT);
    await page.tap('#paste-start');
    await page.waitForTimeout(300);
    await page.tap('#next');
    await page.waitForTimeout(500);
    await page.tap('#next');
    await page.waitForTimeout(500);
    const fw = await page.evaluate(() => {
      const cs = window.__sr.session.chunks;
      const g = [...document.querySelectorAll('.chunk.grp')];
      return {
        max: Math.max(...cs.filter((c) => c.kind === 'text').map((c) => c.words)),
        n: cs.length,
        parts: g.length,
        lit: g.filter((e) => e.classList.contains('is-current')).length,
        hd: g[0] && g[0].dataset.hd,
      };
    });
    check(
      fw.max <= 6 && fw.parts >= 2 && fw.lit === 1 && /part \d+ of \d+/.test(fw.hd || ''),
      'with A few words, every step should be a phrase of at most six words, shown inside its whole sentence: ' +
        JSON.stringify(fw),
    );
    await page.tap('#aa');
    check(
      (await page.isVisible('#words-set')) &&
        (await page.evaluate(() => document.getElementById('words-now').textContent)) === '6',
      'A few words should show how many, with Fewer and More',
    );
    await page.tap('#words-down');
    await page.tap('#words-down');
    await page.tap('#words-down');
    check(
      await page.evaluate(
        () =>
          window.__sr.store.fewWords === 3 &&
          document.getElementById('words-now').textContent === '3' &&
          document.getElementById('words-down').disabled,
      ),
      'Fewer should stop at three words, and be remembered',
    );
    await page.tap('#aa');
    await shot(page, 'T7-few-words.png');
    await ctx.close();
  }
  // no theme chosen: the device's dark setting decides
  {
    const { ctx, page } = await newPage(browser, {
      plain: false,
      scheme: 'dark',
      init: () => {
        window.__withTitle = true;
        window.__srSkipTitle = false;
      },
    });
    await page.click('#start-sample');
    await page.waitForTimeout(300);
    const d = await page.evaluate(() => ({
      th: document.documentElement.dataset.th || '',
      bg: getComputedStyle(document.body).backgroundColor,
      card: getComputedStyle(document.querySelector('.head h1')).backgroundColor,
    }));
    check(
      d.th === '' && d.bg === 'rgb(18, 20, 24)' && d.card === 'rgb(27, 30, 36)',
      'with no theme chosen, a phone in dark mode should get the dark page: ' + JSON.stringify(d),
    );
    await page.tap('#aa');
    check(
      await page.evaluate(
        () => document.querySelector('#settings [data-th="graphite"]').getAttribute('aria-pressed') === 'true',
      ),
      'and Graphite should show as the theme in use',
    );
    await shot(page, 'T5-dark-default.png');
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ A */
async function scenarioA(browser) {
  console.log('A: phone, no Claude');
  const { ctx, page, cdp } = await newPage(browser, {});
  await noOverflow(page, 'home');
  await shot(page, '01-home.png');
  check(/Nothing yet/.test(await text(page, '#profile')), 'profile should start empty');

  await page.fill('#ask-text', 'Why is the sky blue?');
  await page.click('#ask-start');
  await page.waitForTimeout(200);
  check(
    (await viewOf(page)) === 'home' && /cannot reach Claude/.test(await text(page, '#ask-msg')),
    'ask without Claude should explain and stay on the start page',
  );
  check(!(await page.isVisible('#help')), 'Help should be hidden when Claude is not reachable');

  await page.click('#open-paste');
  await page.fill('#paste-text', 'One sentence only. And a second one here.');
  await page.click('#paste-start');
  check(/needs at least twelve/.test(await text(page, '#paste-msg')), 'paste: no too-short message');
  await page.click('#paste-back');

  await page.click('#start-sample');
  await page.waitForTimeout(250);
  check(
    await page.evaluate(
      () =>
        !document.getElementById('text').classList.contains('stacked') &&
        !!document.querySelector('#text .head h1') &&
        /^Sample text, \d+ sentences$/.test(document.querySelector('#text .kicker').textContent) &&
        document.querySelectorAll('#text p.is-here').length === 1,
    ),
    'the reader should open as set paragraphs under a title block, with the paragraph you are in marked',
  );
  check(
    /an average reader about \d:\d\d/.test(await text(page, '#text .hint')),
    'first session should predict for an average reader: ' + (await text(page, '#text .hint')).slice(0, 70),
  );
  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const med = C.median(loads);
  const rng = C.mulberry32(42);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const mu = Math.log(60 / 260);
  const offSet = new Set([14, 15, 16, 17, 18, 19]);
  const timeFor = (i, attentive) =>
    350 +
    1000 *
      (attentive
        ? Math.exp(mu + Math.log(loads[i]) + 0.2 * gauss())
        : Math.exp(mu + Math.log(med) + Math.log(0.55) + 0.25 * gauss()));

  // marking: tap the sentence you are on, tap again to unmark
  await page.tap('.chunk[data-i="0"]');
  check(
    (await sess(page)).notes === 1 && (await text(page, '#noted-chip')) === '1 note',
    'tapping the current sentence should mark it',
  );
  check(
    await page.evaluate(() => document.querySelector('.chunk[data-i="0"]').classList.contains('is-noted')),
    'a marked sentence should show its mark',
  );
  await page.tap('.chunk[data-i="0"]');
  check((await sess(page)).notes === 0 && !(await page.isVisible('#noted-chip')), 'tapping again should unmark');
  await page.tap('.chunk[data-i="0"]');

  for (const [k, len] of [
    [0, 60],
    [1, 420],
    [2, 90],
    [3, 250],
  ]) {
    await tick(page, timeFor(k, true));
    await swipe(cdp, 195, 560, 560 - len);
    await page.waitForTimeout(60);
    check((await sess(page)).cur === k + 1, `a swipe of ${len}px should move exactly one sentence`);
  }
  await swipe(cdp, 195, 300, 520);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 3, 'swipe down should go back one sentence');
  await swipe(cdp, 195, 520, 400);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 4, 'swipe up should return');
  await swipe(cdp, 195, 500, 490);
  await page.waitForTimeout(60);
  check((await sess(page)).cur === 4, 'a tiny drag should not move the page');
  // a tap straight after a swipe must still register (the browser used to swallow it)
  await page.tap('.chunk[data-i="2"]');
  check(
    (await sess(page)).notes === 2 && (await sess(page)).cur === 4,
    'tapping a sentence already read should mark it without moving',
  );
  await page.waitForTimeout(450);
  await shot(page, '02-reader.png');
  await noOverflow(page, 'reader');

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
  // the two highlight settings: a word at a time at reading pace, and a new colour each step
  // focus, in the page layout: the paragraph you are in stays, the rest fades back; Next still moves one sentence
  await page.tap('#aid-focus');
  await page.tap('#aa');
  await page.waitForTimeout(450);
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

  let wentBack = false,
    shotProbe = false,
    shotRewind = false,
    pressedDrift = false,
    jumped = false,
    away = false,
    guard = 0;
  const log = [];
  while (guard++ < 200) {
    if ((await viewOf(page)) !== 'reader') break;
    const st = await sess(page);
    if (st.cur === 24 && !jumped && st.cur > st.maxSeen) {
      jumped = true;
      await page.tap('.chunk[data-i="26"]');
      await page.waitForTimeout(60);
      check((await sess(page)).cur === 26, 'tapping a sentence further down should jump to it');
      continue;
    }
    if (st.cur === 28 && !pressedDrift) {
      pressedDrift = true;
      await page.click('#drifted');
      log.push('self at 29 -> ' + (await text(page, '#sheet-body')));
      check(!(await page.isVisible('#rw-explain')), 'no Claude: the rewording offer should not appear');
      check(
        (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'rw-back',
        'the question sheet should take keyboard focus',
      );
      await page.click('#rw-stay');
      continue;
    }
    if (st.cur === 31 && !away && st.cur > st.maxSeen) {
      // leaving the page mid-sentence sets that sentence aside
      away = true;
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      });
      await tick(page, 20000);
      await page.click('#next');
      continue;
    }
    const firstPass = st.cur > st.maxSeen;
    const attentive = !(offSet.has(st.cur) && firstPass && !wentBack);
    await tick(page, timeFor(st.cur, attentive));
    await page.click('#next');
    if (await page.isVisible('#sheet')) {
      if (!shotProbe) {
        await page.waitForTimeout(250);
        await shot(page, '04-question.png');
        shotProbe = true;
      }
      const wasOff = offSet.has(st.cur) && !wentBack;
      log.push(`asked after sentence ${st.cur + 1} (${wasOff ? 'drifting' : 'attentive'})`);
      await page.click(wasOff ? '#ans-off' : '#ans-on');
      if (await page.isVisible('#sheet')) {
        log.push('  offer: ' + (await text(page, '#sheet-body')));
        if (!shotRewind) {
          await page.waitForTimeout(250);
          await shot(page, '05-take-me-back.png');
          shotRewind = true;
        }
        if (!wentBack) {
          wentBack = true;
          await page.click('#rw-back');
          log.push('  went back to sentence ' + ((await sess(page)).cur + 1));
        } else await page.click('#rw-stay');
      }
    }
  }
  console.log('  ' + log.join('\n  '));
  await page.waitForTimeout(250);
  const res = await page.evaluate(() => ({
    head: document.getElementById('res-head').textContent,
    sub: document.getElementById('res-sub').textContent,
    runs: window.__sr.result.d.runs,
    state: window.__sr.result.d.state,
    n: window.__sr.result.d.n,
    wpm: window.__sr.result.d.wpm,
    store: JSON.parse(localStorage.getItem('still-reading:v1')),
  }));
  console.log('  ' + res.head + ' ' + res.sub);
  check(
    /^Your pace followed the text for \d+ of \d+ sentences\.$/.test(res.head),
    'results headline unexpected: ' + res.head,
  );
  check(
    res.runs.length === 1 && Math.abs(res.runs[0].from - 14) <= 2,
    'expected one stretch starting near sentence 15: ' + JSON.stringify(res.runs),
  );
  check(wentBack, 'the drift was never asked about');
  check(res.state[24] === 'skip' && res.state[25] === 'skip', 'jumped-over sentences should be marked skipped');
  check(res.state[31] === 'away', 'a sentence read while away should be set aside: ' + res.state[31]);
  check(Math.abs(res.wpm - 260) <= 30, 'pace not recovered: ' + res.wpm);
  check(
    /Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(res.sub),
    'results should compare predicted and actual time: ' + res.sub,
  );
  check(!(await page.isVisible('#res-quiz')), 'no Claude: the memory check should be hidden');
  check(!(await page.isVisible('#follow-form')), 'follow-up form should only show after an asked question');
  // notes without Claude: the marked sentences, as written
  const notes = await page.evaluate(() => ({
    items: Array.from(document.querySelectorAll('#res-notes .notes-list li .n')).map((e) => e.textContent),
    write:
      !!document.getElementById('notes-write') &&
      getComputedStyle(document.getElementById('notes-write')).display !== 'none',
    save: getComputedStyle(document.getElementById('notes-save')).display !== 'none',
    line: document.querySelector('#res-notes .note').textContent,
  }));
  check(
    notes.items.length === 2 &&
      notes.items[0] ===
        'You know the moment. Your eyes reach the bottom of the page and you realise that nothing on it went in.',
    'notes should list the two marked sentences as written: ' + JSON.stringify(notes.items),
  );
  check(!notes.write && !notes.save, 'without Claude and file saving, those buttons should be hidden');
  check(/in this browser only/.test(notes.line), 'storage line should say browser only: ' + notes.line);
  await page.click('#notes-copy');
  await page.waitForTimeout(150);
  check(
    /Copied\.|blocked here/.test(await text(page, '#notes-msg')),
    'copy should report what happened: ' + (await text(page, '#notes-msg')),
  );
  check(
    res.store.notes.length === 2 &&
      res.store.history.length === 1 &&
      res.store.history[0].notes === 2 &&
      res.store.history[0].passed.length === 6,
    'session should be saved with its notes: ' + JSON.stringify(res.store.history),
  );
  await noOverflow(page, 'results');

  await page.waitForTimeout(1300);
  const mid = await page.evaluate(() => ({
    now: document.querySelectorAll('#mini .m.now').length,
    clock: document.getElementById('replay-clock').textContent,
  }));
  check(mid.now === 1 && /speed/.test(mid.clock), 'replay should be running: ' + JSON.stringify(mid));
  await page.evaluate(() => {
    document.getElementById('res-replay').scrollIntoView();
  });
  await shot(page, '06-replay.png');
  await page.waitForTimeout(15500);
  const end = await page.evaluate(() => ({
    now: document.querySelectorAll('#mini .m.now').length,
    off: document.querySelectorAll('#mini .m.off').length,
    on: document.querySelectorAll('#mini .m.on').length,
    clock: document.getElementById('replay-clock').textContent,
  }));
  check(
    end.now === 0 && end.off === 3 && end.on > 25 && /^\d+:\d\d$/.test(end.clock),
    'replay should finish with the page coloured: ' + JSON.stringify(end),
  );
  await page.evaluate(() => {
    document.getElementById('res-fig').scrollIntoView();
  });
  await page.waitForTimeout(100);
  await shot(page, '07-pace.png');
  await page.click('#res-trace .hit[data-i="3"]');
  check(/Sentence 4 of/.test(await text(page, '#res-detail')), 'tapping a bar did not show its sentence');
  await page.click('#res-all summary');
  check(
    (await page.evaluate(() => document.querySelectorAll('#res-table tbody tr').length)) === res.n,
    'list row count is off',
  );
  await noOverflow(page, 'results with list open');

  // back on the start page the profile has the session; a second text is predicted at this reader's own pace
  await page.evaluate(() => {
    document.getElementById('results').scrollTop = 99999;
  });
  await page.click('#res-home');
  const prof = await text(page, '#profile');
  check(
    /1 text read here, \d+ timed sentences\./.test(prof) &&
      /You read at about 2[5-9]\d words a minute\./.test(prof) &&
      /2 sentences marked so far\./.test(prof),
    'profile should show what was recorded: ' + prof.slice(0, 200),
  );
  check(/You have 2 notes\. From 8 on/.test(prof), 'profile should say how many notes are still needed');
  await page.click('#start-sample');
  await page.waitForTimeout(200);
  check(
    /take you about \d:\d\d/.test(await text(page, '#text .hint')),
    "second session should predict at the reader's own pace",
  );
  for (let i = 0; i < 3; i++) {
    await tick(page, 3000);
    await page.click('#next');
  }
  await page.click('#stop');
  check((await viewOf(page)) === 'home', 'stopping after three sentences should return to the start page');
  await ctx.close();
}

/* ------------------------------------------------------------------ B */
async function scenarioB(browser) {
  console.log('B: phone, Claude + database + downloads mocked');
  const { ctx, page, cdp } = await newPage(browser, { platform: true });
  check(
    await page.evaluate(
      () =>
        document.documentElement.classList.contains('has-claude') &&
        document.documentElement.classList.contains('has-downloads'),
    ),
    'page did not notice Claude and file saving',
  );
  check(
    (await page.evaluate(() => window.__sr.sync)) === 'account',
    'page should use the account storage when it is there',
  );

  await page.evaluate(() => {
    window.__mode = 'rate';
  });
  await page.fill('#ask-text', 'Why does bread go stale faster in the fridge?');
  await page.click('#ask-start');
  await page.waitForTimeout(250);
  check(
    (await viewOf(page)) === 'home' && /busy right now/.test(await text(page, '#ask-msg')),
    'a busy Claude should be reported on the start page',
  );
  await page.evaluate(() => {
    window.__mode = 'ok';
  });

  // "I have 1 min"
  await page.tap('#ask-form .seg[data-seconds="60"]');
  check(
    (await page.evaluate(() =>
      Array.from(document.querySelectorAll('.time-row .seg[aria-pressed="true"]'))
        .map((b) => b.dataset.seconds)
        .join(','),
    )) === '60,60',
    'the time choice should show in both forms',
  );
  await shot(page, '10-ask.png');
  await page.click('#ask-start');
  await page.waitForTimeout(30);
  check((await viewOf(page)) === 'writing', 'asking should show the writing view');
  await page.waitForTimeout(400);
  check((await viewOf(page)) === 'reader', 'the answer should open in the reader');
  const first = await page.evaluate(() => window.__calls[window.__calls.length - 1]);
  check(
    Array.isArray(first) &&
      first.length === 1 &&
      /one sentence at a time/.test(first[0].content) &&
      /bread go stale/.test(first[0].content),
    'first question should carry the reading brief and the question',
  );
  check(
    /has 60 seconds and reads about 240 words a minute\. Write close to 220 words/.test(first[0].content),
    'the time budget should be in the brief: ' + first[0].content.slice(-260, -40),
  );
  const dom = await page.evaluate(() => ({
    heads: document.querySelectorAll('#text h2.sub').length,
    items: document.querySelectorAll('#text p.li').length,
    markers: Array.from(document.querySelectorAll('#text .marker'))
      .map((m) => m.textContent)
      .join(''),
    pre: document.querySelectorAll('#text pre.chunk').length,
    img: document.querySelectorAll('#text img, #text script').length,
    xss: window.__xss,
  }));
  check(
    dom.heads === 2 && dom.items === 3 && dom.pre === 1 && dom.markers === '123',
    'Markdown answer not laid out as headings, list and code: ' + JSON.stringify(dom),
  );
  check(dom.img === 0 && dom.xss === undefined, 'HTML inside an answer must be shown as text, never run');
  await page.waitForTimeout(350);
  await shot(page, '11-answer.png');
  await noOverflow(page, 'answer in reader');

  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const kinds = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.kind));
  let simplerDone = false,
    guard = 0,
    marked = 0;
  while (guard++ < 120) {
    if ((await viewOf(page)) !== 'reader') break;
    const st = await sess(page);
    if (st.cur === 2 && !simplerDone) {
      simplerDone = true;
      await tick(page, 2500);
      await page.tap('#help');
      check(
        (await page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))) ===
          'simpler,explain,rewrite,fig,shorter,help-close',
        'Help should offer simpler, explain, rewrite, draw and shorten: ' +
          (await page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))),
      );
      await shot(page, '18-help.png');
      await noOverflow(page, 'help menu');
      // Simpler opens with the request and the model shown; nothing is sent until Send
      const callsH = await page.evaluate(() => window.__calls.length);
      await page.tap('#simpler');
      const ask = () =>
        page.evaluate(() => ({
          title: document.getElementById('sheet-title').textContent,
          scope: Array.from(document.querySelectorAll('#sheet-opts [data-scope]'))
            .map((b) => b.textContent + ':' + b.getAttribute('aria-pressed'))
            .join(','),
          kind: (document.querySelector('#sheet-opts [data-ask][aria-pressed="true"]') || {}).textContent,
          tier: (document.querySelector('#model-line b') || {}).textContent,
          prompt: document.getElementById('sheet-prompt').hidden ? null : document.getElementById('ask-prompt').value,
          body: document.getElementById('sheet-body').hidden ? '' : document.getElementById('sheet-body').textContent,
          model: (document.getElementById('ask-model') || {}).textContent || '',
          note: (document.querySelector('#sheet-opts .opt-note') || {}).textContent || '',
        }));
      let a1 = await ask();
      check(
        a1.title === 'Simpler: this paragraph' &&
          a1.scope === 'The paragraph:true,This sentence:false' &&
          a1.kind === 'Simpler' &&
          a1.tier === 'fast' &&
          /^Goes to Claude's fast model\. Change$/.test(a1.note) &&
          (await page.evaluate(() => window.__calls.length)) === callsH,
        'Simpler should open on the paragraph with the model class shown, and send nothing yet: ' +
          JSON.stringify(a1).slice(0, 260),
      );
      check(
        /^A reader lost the thread/.test(a1.prompt) &&
          /Passage to reword:\nFresh bread holds water inside soft starch\. As it cools[^\n]*That change runs fastest[^\n]*$/.test(
            a1.prompt,
          ) &&
          /At most \d sentences/.test(a1.prompt),
        'the request for the whole paragraph should be shown: ' + a1.prompt.slice(-200),
      );
      await shot(page, '12a-ask-composer.png');
      await noOverflow(page, 'ask composer');
      // one sentence alone
      await page.tap('#sheet-opts [data-scope="sentence"]');
      a1 = await ask();
      check(
        a1.title === 'Simpler: this sentence' &&
          /At most two sentences\./.test(a1.prompt) &&
          /Passage to reword:\nAs it cools, the starch slowly packs back into firm crystals and pushes the water out\.$/.test(
            a1.prompt,
          ),
        'This sentence should rewrite the request for the one sentence: ' + a1.prompt.slice(-140),
      );
      await page.tap('#model-line [data-tier]');
      await page.tap('#model-line [data-tier]');
      a1 = await ask();
      check(
        a1.tier === 'most capable' &&
          (await page.$$eval('#sheet-opts [data-tier]', (b) => b.length)) === 1 &&
          /Passage to reword:\nAs it cools/.test(a1.prompt),
        'choosing a model class should leave the request as it is',
      );
      await page.tap('#ask-send');
      await page.waitForTimeout(200);
      a1 = await ask();
      check(
        /Cold makes the starch/.test(a1.body) &&
          a1.model === 'Answered by claude-stand-in-complex.' &&
          (await page.evaluate(() => window.__tiers[window.__tiers.length - 1])) === 'complex' &&
          /pushes the water out\.$/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1])),
        'Send should send that request to that class of model and say who answered: ' +
          JSON.stringify(a1).slice(0, 200),
      );
      await shot(page, '12-simpler.png');
      // rewrite, edited by hand
      await page.tap('#ask-edit');
      await page.tap('#sheet-opts [data-ask="rewrite"]');
      a1 = await ask();
      check(
        a1.title === 'Rewrite: this sentence' &&
          a1.tier === 'fast' &&
          /^Rewrite the passage below so that it reads clearly/.test(a1.prompt) &&
          /Passage to rewrite:\nAs it cools/.test(a1.prompt),
        'Rewrite should have its own request and its own model class: ' + a1.title + ' ' + a1.tier,
      );
      await page.fill('#ask-prompt', a1.prompt + '\nKeep it under fifteen words.');
      await page.evaluate(() => {
        window.__noModel = true;
      });
      await page.tap('#ask-send');
      await page.waitForTimeout(200);
      a1 = await ask();
      check(
        /Keep it under fifteen words\.$/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1])) &&
          a1.title === 'Rewritten' &&
          /Sent to Claude's fast model\. This view did not report its name\./.test(a1.model),
        'an edited request should go as edited, and the page should say so when the model is not named: ' + a1.model,
      );
      await page.evaluate(() => {
        window.__noModel = false;
      });
      await page.tap('#ask-edit');
      await page.tap('#ask-reset');
      check(!/fifteen words/.test((await ask()).prompt), 'Reset should put the written request back');
      await page.tap('#ex-close');
      await page.tap('#help');
      await page.tap('#simpler');
      check(
        (await ask()).scope === 'The paragraph:false,This sentence:true',
        'the choice of sentence or paragraph should be remembered',
      );
      await page.tap('#sheet-opts [data-scope="paragraph"]');
      await page.tap('#model-line [data-tier]');
      await page.tap('#ex-close');
      await page.tap('#help');
      check(
        (await text(page, '#simpler span')) === 'Say this paragraph more simply' &&
          (await text(page, '#simpler b')) === 'Simpler' &&
          (await text(page, '#explain span')) === 'Explain this paragraph' &&
          (await text(page, '#rewrite span')) === 'Rewrite this paragraph clearly' &&
          (await text(page, '#fig span')) === 'Draw this paragraph' &&
          (await page.evaluate(
            () => getComputedStyle(document.querySelector('#sheet .sheet-card')).backgroundColor,
          )) === 'rgb(18, 20, 24)',
        'Help should speak of the paragraph',
      );
      await page.tap('#explain');
      await page.tap('#ask-send');
      await page.waitForTimeout(200);
      check(
        (await text(page, '#sheet-title')) === 'What this is saying' &&
          /Starch is the main stuff in flour/.test(await text(page, '#sheet-body')) &&
          /Passage to explain:\nFresh bread holds water/.test(
            await page.evaluate(() => window.__calls[window.__calls.length - 1]),
          ) &&
          (await page.evaluate(() => window.__tiers[window.__tiers.length - 1])) === 'default',
        'Explain should explain the whole paragraph, on the Standard class',
      );
      await shot(page, '12b-explain.png');
      await tick(page, 9000);
      await page.tap('#ex-close');
      continue;
    }
    if (st.cur > st.maxSeen && kinds[st.cur] === 'text' && marked < 8 && st.cur !== 2) {
      // mark eight sentences as they are read
      await page.tap(`.chunk[data-i="${st.cur}"]`);
      marked++;
      if (marked === 3) {
        await page.waitForTimeout(300);
        await shot(page, '13-marking.png');
      }
    }
    await tick(page, 350 + 1000 * 0.24 * loads[st.cur]);
    if (st.cur === st.n - 1) await page.tap('#next');
    else await swipe(cdp, 195, 560, 430);
    await page.waitForTimeout(40);
    if (await page.isVisible('#sheet')) await page.tap('#ans-on');
  }
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({
    view: !document.getElementById('results').hidden,
    state: window.__sr.result.d.state,
    follow: !document.getElementById('follow-form').hidden,
    sub: document.getElementById('res-sub').textContent,
    notes: Array.from(document.querySelectorAll('#res-notes .notes-list li')).map((li) => ({
      n: li.querySelector('.n').textContent,
      src: li.querySelector('.src').textContent,
    })),
    line: document.querySelector('#res-notes .note').textContent,
    db: window.__db,
    last: window.__calls[window.__calls.length - 1],
  }));
  check(r.view && r.follow, 'after an asked answer the results should offer a follow-up');
  check(
    r.state[2] === 'aside' && r.state.filter((s) => s === 'aside').length === 2,
    'code block and reworded sentence should both be untimed: ' + r.state,
  );
  check(
    r.state.every((s) => s !== 'off'),
    'a steady reader should not be flagged',
  );
  check(
    /You asked for 1:00\./.test(r.sub) && /Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(r.sub),
    'results should show the time asked for, predicted and taken: ' + r.sub,
  );
  check(
    r.notes.length === 8 &&
      r.notes.every(
        (n, k) =>
          n.n === `Note ${k + 1}: starch hardens fastest just above freezing.` && /^From sentence \d+: /.test(n.src),
      ),
    'marks should have been turned into notes without another tap: ' + JSON.stringify(r.notes.slice(0, 2)),
  );
  check(
    typeof r.last === 'string' &&
      (r.last.match(/^\d+\. before:/gm) || []).length === 8 &&
      /marked: Bread goes stale faster/.test(r.last),
    'the notes request should carry each marked sentence with its context',
  );
  check(/kept with your account/.test(r.line), 'storage line should say account: ' + r.line);
  await page.waitForTimeout(200);
  const dbNow = await page.evaluate(() => window.__db);
  const saved = dbNow['data/users/u_test/notes'];
  check(
    saved &&
      saved.items.length === 8 &&
      saved.items.every((n) => /^Note \d: /.test(n.note)) &&
      dbNow['data/users/u_test/state'].history.length === 1 &&
      !('notes' in dbNow['data/users/u_test/state']),
    "notes and state should be saved to the reader's private space: " + JSON.stringify(Object.keys(dbNow)),
  );
  await shot(page, '14-notes.png');

  await page.tap('#notes-save');
  await page.waitForTimeout(100);
  const file1 = await page.evaluate(() => window.__saved[0]);
  check(
    file1 &&
      /^notes-\d{4}-\d\d-\d\d-why-does-bread-go-stale-faster-in-the-fr\.md$/.test(file1.filename) &&
      file1.data.startsWith('# Notes: Why does bread go stale faster in the fridge?\n\n') &&
      (file1.data.match(/^- Note \d/gm) || []).length === 8 &&
      (file1.data.match(/^  > /gm) || []).length === 8,
    'the notes file should be Markdown with each note and its sentence: ' + JSON.stringify(file1).slice(0, 200),
  );
  check((await text(page, '#notes-msg')) === 'Saved.', 'saving should be confirmed');

  // memory check
  await page.evaluate(() => {
    document.getElementById('res-quiz').scrollIntoView();
  });
  await page.tap('#quiz-start');
  await page.waitForTimeout(300);
  check(/Question 1 of 3/.test(await text(page, '#res-quiz')), 'questions did not appear');
  for (let q = 0; q < 3; q++) {
    await page.tap(`#res-quiz .opt:has-text("${q === 1 ? 'A wrong thing' : 'The right thing'}")`);
    await page.waitForTimeout(60);
    const fb = await text(page, '#res-quiz .quiz-fb');
    check(q === 1 ? /Not this time/.test(fb) : /Right\./.test(fb), `question ${q + 1}: wrong feedback`);
    if (q === 1) await shot(page, '15-check.png');
    await page.tap('#quiz-next');
    await page.waitForTimeout(60);
  }
  check(
    /Sentences you followed: 2 of 3 right\./.test(await text(page, '#res-quiz')),
    'memory check summary unexpected',
  );

  // follow-up: carries the conversation, the time, what was marked and what did not land
  await page.evaluate(() => {
    document.getElementById('results').scrollTop = 0;
  });
  await page.tap('#follow-form .seg[data-seconds="30"]');
  await page.fill('#follow-text', 'And for rye bread?');
  await page.tap('#follow-start');
  await page.waitForTimeout(450);
  const fu = await page.evaluate(() => {
    const c = window.__calls[window.__calls.length - 1];
    return {
      view: !document.getElementById('reader').hidden,
      roles: c.map((m) => m.role).join(','),
      last: c[c.length - 1].content,
      chat: window.__sr.chat.length,
    };
  });
  check(
    fu.view && fu.roles === 'user,assistant,user' && fu.chat === 4 && fu.last.startsWith('And for rye bread?'),
    'follow-up should send the conversation so far',
  );
  check(/has 30 seconds: write close to 110 words/.test(fu.last), 'follow-up should carry the new time budget');
  check(
    /marked these sentences as the ones that mattered: "Bread goes stale faster/.test(fu.last) &&
      /asked for simpler wording of: "As it cools/.test(fu.last) &&
      /got a check question wrong about: "/.test(fu.last) &&
      /Build on what they marked\./.test(fu.last),
    'follow-up should tell Claude what was marked and what did not land: ' + fu.last.slice(0, 300),
  );
  await page.tap('#stop'); // nothing read yet: straight back to the start page
  await page.waitForTimeout(150);
  check((await viewOf(page)) === 'home', 'stopping before reading anything should return to the start page');

  // profile: eight notes are enough for Claude to describe what the reader marks
  await page.evaluate(() => {
    document.getElementById('profile').scrollIntoView();
  });
  check(
    await page.isVisible('#profile-write'),
    'with eight notes the profile button should appear: ' + (await text(page, '#profile')).slice(0, 160),
  );
  await page.tap('#profile-write');
  await page.waitForTimeout(300);
  const prof = await page.evaluate(() => ({
    text: (document.querySelector('.profile-text') || {}).textContent || '',
    all: document.getElementById('profile').textContent,
    call: window.__calls[window.__calls.length - 1],
    stored: window.__db['data/users/u_test/state'].profile,
  }));
  check(
    /marks concrete instructions and numbers/.test(prof.text) &&
      /Written by Claude from 8 of your notes/.test(prof.all),
    'profile text should appear with its source: ' + prof.all.slice(0, 200),
  );
  const markedPart = typeof prof.call === 'string' ? prof.call.split('MARKED:\n')[1].split('\n\nPASSED:')[0] : '';
  check(
    markedPart.split('\n').length === 8 &&
      markedPart.startsWith('- Bread goes stale faster') &&
      /PASSED:\n- /.test(prof.call),
    'profile request should contrast the eight marked sentences with passed ones',
  );
  check(prof.stored && prof.stored.count === 8, 'profile should be saved');
  await page.evaluate(() => {
    document.getElementById('profile').scrollIntoView();
  });
  await shot(page, '16-profile.png');
  await page.tap('#notes-all-save');
  await page.waitForTimeout(100);
  const file2 = await page.evaluate(() => window.__saved[window.__saved.length - 1]);
  check(
    file2 &&
      /^reading-notes-\d{4}-\d\d-\d\d\.md$/.test(file2.filename) &&
      file2.data.startsWith('# All reading notes\n\n## Why does bread go stale'),
    'all notes should save as one file',
  );

  // the profile now shapes a new question; unticking the box removes it
  await page.evaluate(() => {
    document.getElementById('home').scrollTop = 0;
  });
  await page.tap('#ask-form .seg[data-seconds="0"]');
  await page.fill('#ask-text', 'How do I keep basil alive?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  const withP = await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content);
  check(
    /About this reader, written from their own reading notes\. Write to fit it:\nThis reader marks concrete instructions/.test(
      withP,
    ) && !/has \d+ seconds/.test(withP),
    'a new question should carry the profile and no time limit',
  );
  await page.tap('#stop');
  await page.waitForTimeout(100);
  check((await viewOf(page)) === 'home', 'stop should return to the start page');
  await page.evaluate(() => {
    document.getElementById('use-profile').scrollIntoView();
  });
  await page.tap('#use-profile');
  await page.evaluate(() => {
    document.getElementById('home').scrollTop = 0;
  });
  await page.fill('#ask-text', 'And mint?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  check(
    !/About this reader/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content)),
    'with the box unticked the profile should stay out',
  );
  const seed = await page.evaluate(() => window.__db);
  await ctx.close();

  // a second device: empty browser storage, same account -> everything comes back
  const second = await newPage(browser, { platform: true, seed });
  await second.page.waitForTimeout(200);
  const back = await second.page.evaluate(() => ({
    sync: window.__sr.sync,
    notes: (window.__sr.store.notes || []).length,
    hist: (window.__sr.store.history || []).length,
    prof: document.getElementById('profile').textContent,
  }));
  check(
    back.sync === 'account' && back.notes === 8 && back.hist >= 1 && /marks concrete instructions/.test(back.prof),
    'a second device should get notes and profile from the account: ' + JSON.stringify(back).slice(0, 200),
  );
  // the bridge: an answer sent from a chat arrives live, is read here, and the reading goes back for the chat to see
  check(
    /Nothing waiting/.test(await text(second.page, '#inbox')),
    'with an account and an empty inbox the page should say how to send something',
  );
  await second.page.evaluate(
    (t) =>
      window.__dbSet('data/users/u_test/inbox', {
        items: [{ id: 'm1', t: Date.now(), title: 'Why bread goes stale', text: t }],
      }),
    ANSWER,
  );
  await second.page.waitForTimeout(100);
  check(
    /Why bread goes stale/.test(await text(second.page, '#inbox')) &&
      /About \d:\d\d to read/.test(await text(second.page, '#inbox')),
    'an answer sent from the chat should appear without a reload: ' + (await text(second.page, '#inbox')).slice(0, 120),
  );
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await shot(second.page, '17-from-chat.png');
  await second.page.tap('[data-inbox-read="m1"]');
  await second.page.waitForTimeout(250);
  check(
    (await viewOf(second.page)) === 'reader' && (await text(second.page, '#text h1')) === 'Why bread goes stale',
    'Read should open the chat answer in the reader',
  );
  await second.page.tap('.chunk[data-i="0"]');
  // figures: a sentence, a paragraph, a refusal, and a reply that cannot be drawn
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-side', (e) => e.length)) === 2 &&
      (await text(second.page, '#sheet-title')) === 'Fridge against counter' &&
      /Claude's reading of this sentence/.test(await text(second.page, '#sheet-fig')),
    'a sentence should come back as a drawn comparison: ' + (await text(second.page, '#sheet')).slice(0, 160),
  );
  await shot(second.page, '19-figure-compare.png');
  await noOverflow(second.page, 'figure, comparison');
  await second.page.tap('#fig-close');
  for (let k = 0; k < 2; k++) {
    await tick(second.page, 3200);
    await second.page.tap('#next');
  }
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-flow li', (e) => e.length)) === 3 &&
      /paragraph/.test(await text(second.page, '#sheet-fig')),
    'a paragraph should come back as a drawn sequence',
  );
  await shot(second.page, '20-figure-flow.png');
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig =
      '{"kind":"parts","title":"What a loaf is","whole":"A loaf","items":[{"label":"Crust","note":"dry and browned"},{"label":"Crumb","note":"soft and holds the water"},{"label":"<img src=x onerror=window.__pwned=1>"}]}';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await second.page.$$eval('#sheet-fig .fig-parts li', (e) => e.length)) === 3 &&
      (await second.page.$$eval('#sheet-fig img', (e) => e.length)) === 0 &&
      !(await second.page.evaluate(() => window.__pwned)),
    'markup inside a figure label must be shown as text, never run',
  );
  await shot(second.page, '21-figure-parts.png');
  await second.page.tap('#fig-close');
  // Draw opens on the whole paragraph with the request shown; nothing is sent until Send. Kinds and the sentence alone can be chosen.
  await second.page.evaluate(() => {
    window.__fig = (p) =>
      /asked for this kind of figure: Table/.test(p)
        ? JSON.stringify({
            kind: 'table',
            title: 'As a table',
            columns: ['Step', 'What happens'],
            rows: [
              ['1', 'Bread cools'],
              ['2', 'Starch sets'],
            ],
          })
        : /asked for this kind of figure: Bar chart/.test(p)
          ? '{"kind":"none","why":"There are no numbers in it."}'
          : /MY OWN WORDS/.test(p)
            ? JSON.stringify({ kind: 'flow', title: 'Edited', items: [{ label: 'One' }, { label: 'Two' }] })
            : JSON.stringify({
                kind: 'flow',
                title: /Passage:\n[^\n]*\. [A-Z]/.test(p) ? 'The paragraph' : 'One sentence',
                items: [{ label: 'Bread cools' }, { label: 'Starch sets' }],
              });
  });
  const callsA = await second.page.evaluate(() => window.__calls.length);
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.waitForTimeout(150);
  const opts = () =>
    second.page.evaluate(() => ({
      title: document.getElementById('sheet-title').textContent,
      scope: Array.from(document.querySelectorAll('#sheet-opts [data-scope]'))
        .map((b) => b.textContent + ':' + b.getAttribute('aria-pressed'))
        .join(','),
      kinds: Array.from(document.querySelectorAll('#sheet-opts [data-kind]'))
        .map((b) => b.textContent)
        .join(','),
      on: (document.querySelector('#sheet-opts [data-kind][aria-pressed="true"]') || {}).textContent,
      more: (document.querySelector('#sheet-opts [data-more]') || {}).textContent,
      prompt: document.getElementById('sheet-prompt').hidden ? null : document.getElementById('fig-prompt').value,
      msg: (document.getElementById('fig-msg') || {}).textContent || '',
      fig: !document.getElementById('sheet-fig').hidden,
      cap: document.getElementById('sheet-fig').textContent,
    }));
  let o1 = await opts();
  check(
    (await second.page.$$eval('#sheet-opts [data-tier]', (b) => b.length)) === 1 &&
      (await text(second.page, '#model-line')) === "Goes to Claude's standard model. Change",
    'Draw should say in one line which model it will go to',
  );
  check(
    o1.title === 'Draw this paragraph' &&
      o1.scope === 'The paragraph:true,This sentence:false' &&
      o1.kinds === 'Best fit,Sequence,Class,Flowchart,States,Table,Bar chart' &&
      o1.on === 'Best fit' &&
      /More kinds \(20\)/.test(o1.more),
    'Draw should open on the whole paragraph and Best fit, with the common kinds and more behind a button: ' +
      JSON.stringify(o1).slice(0, 300),
  );
  check(
    o1.prompt &&
      /^Turn the passage below into one small figure/.test(o1.prompt) &&
      /Passage:\nFresh bread holds water inside soft starch\. As it cools/.test(o1.prompt) &&
      /sequenceDiagram \(who sends/.test(o1.prompt) &&
      !o1.fig &&
      (await second.page.evaluate(() => window.__calls.length)) === callsA,
    'the request should be shown in full, and nothing sent yet',
  );
  await shot(second.page, '27-figure-options.png');
  await noOverflow(second.page, 'figure composer');
  await second.page.tap('#sheet-opts [data-more]');
  o1 = await opts();
  check(
    o1.kinds.split(',').length === 27 &&
      /Gantt/.test(o1.kinds) &&
      /Line chart/.test(o1.kinds) &&
      /Architecture/.test(o1.kinds) &&
      /Two sides/.test(o1.kinds) &&
      o1.more === 'Fewer kinds',
    'More kinds should list them all: ' + o1.kinds,
  );
  await shot(second.page, '28-figure-more-kinds.png');
  await noOverflow(second.page, 'figure composer, all kinds');
  await second.page.tap('#sheet-opts [data-kind="gantt"]');
  o1 = await opts();
  check(
    o1.on === 'Gantt' &&
      /asked for this kind of figure: Gantt, for tasks with start dates and lengths/.test(o1.prompt) &&
      /starts with gantt\. An example of the syntax:\n    gantt\n      title Study plan/.test(o1.prompt) &&
      !/sequenceDiagram/.test(o1.prompt),
    'choosing a kind should rewrite the request for that kind alone, with an example of its syntax',
  );
  await second.page.tap('#sheet-opts [data-more]');
  check(
    /Gantt/.test((await opts()).kinds) && (await opts()).kinds.split(',').length === 8,
    'with the list folded, the chosen kind should stay in view',
  );
  await second.page.tap('#sheet-opts [data-kind="auto"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  o1 = await opts();
  check(
    /Answered by claude-stand-in-default\./.test(o1.cap),
    'a figure should say which model answered: ' + o1.cap.slice(-80),
  );
  check(
    o1.fig &&
      o1.title === 'The paragraph' &&
      o1.prompt === null &&
      /of this paragraph/.test(o1.cap) &&
      (await second.page.evaluate(() => window.__calls.length)) === callsA + 1,
    'Send should send it and show the figure: ' + JSON.stringify(o1).slice(0, 200),
  );
  // edit the request
  await second.page.tap('#fig-edit');
  o1 = await opts();
  check(o1.prompt && /^Turn the passage/.test(o1.prompt) && !o1.fig, 'Edit the prompt should bring the request back');
  await second.page.fill('#fig-prompt', o1.prompt + '\nMY OWN WORDS: use two boxes only.');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  check(
    (await opts()).title === 'Edited' &&
      /MY OWN WORDS: use two boxes only\.$/.test(
        await second.page.evaluate(() => window.__calls[window.__calls.length - 1]),
      ),
    'an edited request should be sent as edited',
  );
  await second.page.tap('#fig-edit');
  await second.page.tap('#fig-reset');
  check(!/MY OWN WORDS/.test((await opts()).prompt), 'Reset should put the written request back');
  await second.page.fill('#fig-prompt', '   ');
  await second.page.tap('#fig-send');
  check(/nothing to send/.test((await opts()).msg), 'an empty request should not be sent');
  await second.page.tap('#fig-reset');
  // a kind, the sentence alone, a kind that does not fit, and no second asking for the same request
  await second.page.tap('#sheet-opts [data-kind="table"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  check(
    (await opts()).title === 'As a table' &&
      (await second.page.$$eval('#sheet-fig table tbody tr', (r) => r.length)) === 2,
    'choosing Table should ask for a table and draw it',
  );
  await second.page.tap('#fig-edit');
  await second.page.tap('#sheet-opts [data-scope="sentence"]');
  o1 = await opts();
  check(
    o1.title === 'Draw this sentence' &&
      o1.on === 'Table' &&
      /Passage:\nAs it cools, the starch slowly packs back into firm crystals and pushes the water out\.$/.test(
        o1.prompt,
      ),
    'This sentence should rewrite the request for the one sentence, keeping the kind: ' + o1.prompt.slice(-120),
  );
  await second.page.tap('#sheet-opts [data-kind="bars"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  o1 = await opts();
  check(
    /Claude could not show this as: Bar chart\. There are no numbers in it\./.test(o1.msg) && o1.prompt && !o1.fig,
    'a kind that does not suit should be refused in words, with the request still there to change: ' + o1.msg,
  );
  const callsB = await second.page.evaluate(() => window.__calls.length);
  await second.page.tap('#sheet-opts [data-scope="paragraph"]');
  await second.page.tap('#sheet-opts [data-kind="table"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await opts()).title === 'As a table' && (await second.page.evaluate(() => window.__calls.length)) === callsB,
    'the same request should not be sent twice in one sheet',
  );
  // pinch to zoom, drag to move, and the buttons
  const zb = () =>
    second.page.evaluate(() => {
      const b = document.getElementById('fig-zoombox');
      const r = b.getBoundingClientRect();
      return {
        s: Number(b.dataset.scale),
        x: Number(b.dataset.x),
        y: Number(b.dataset.y),
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
      };
    });
  let z = await zb();
  check(z.s === 1, 'a figure should start at its normal size');
  const cdp2 = await second.page.context().newCDPSession(second.page);
  const touch = (type, pts) =>
    cdp2.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
  await touch('touchStart', [
    [z.cx - 20, z.cy],
    [z.cx + 20, z.cy],
  ]);
  for (const d of [30, 45, 60])
    await touch('touchMove', [
      [z.cx - d, z.cy],
      [z.cx + d, z.cy],
    ]);
  await touch('touchEnd', []);
  let z2 = await zb();
  check(z2.s > 2.5 && z2.s <= 3.1, 'spreading two fingers should zoom in: ' + JSON.stringify(z2));
  await shot(second.page, '29-figure-zoomed.png');
  await noOverflow(second.page, 'figure, zoomed in');
  await touch('touchStart', [[z.cx, z.cy]]);
  for (const d of [20, 40, 60]) await touch('touchMove', [[z.cx + d, z.cy]]);
  await touch('touchEnd', []);
  const z3 = await zb();
  check(
    z3.x > z2.x + 30 && z3.s === z2.s,
    'one finger should move the figure when it is zoomed in: ' + z2.x + ' -> ' + z3.x,
  );
  await touch('touchStart', [
    [z.cx - 60, z.cy],
    [z.cx + 60, z.cy],
  ]);
  for (const d of [40, 20, 8])
    await touch('touchMove', [
      [z.cx - d, z.cy],
      [z.cx + d, z.cy],
    ]);
  await touch('touchEnd', []);
  check(
    (await zb()).s < 0.7 && (await zb()).s >= 0.5,
    'pinching should zoom out, and not below half size: ' + (await zb()).s,
  );
  await second.page.tap('#z-reset');
  check((await zb()).s === 1 && (await zb()).y === 0, 'Reset should put it back');
  await second.page.tap('#z-in');
  await second.page.tap('#z-in');
  check(Math.abs((await zb()).s - 1.96) < 0.02, 'the + button should zoom in');
  await second.page.tap('#z-out');
  check(Math.abs((await zb()).s - 1.4) < 0.02, 'the − button should zoom out');
  await second.page.tap('#fig-close');
  // software diagrams, tables and charts
  const fig = async (spec) => {
    await second.page.evaluate(
      (s) => {
        window.__fig = s;
      },
      typeof spec === 'string' ? spec : JSON.stringify(spec),
    );
    await second.page.tap('#help');
    await second.page.tap('#fig');
    await second.page.tap('#fig-send');
  };
  await fig({
    kind: 'diagram',
    title: 'Who asks whom',
    code: 'sequenceDiagram\n  participant Reader\n  participant Page\n  participant Claude\n  Reader->>Page: tap Help\n  Page->>Claude: send the sentence\n  Claude-->>Page: a figure\n  Page-->>Reader: draw it',
  });
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  let dg = await second.page.evaluate(() => {
    const s = document.querySelector('#sheet-fig svg');
    return s
      ? {
          text: s.textContent,
          w: s.getBoundingClientRect().width,
          box: document.getElementById('sheet-fig').getBoundingClientRect().width,
          title: document.getElementById('sheet-title').textContent,
          scripts: s.querySelectorAll('script, foreignObject a').length,
        }
      : null;
  });
  check(
    dg &&
      /Reader/.test(dg.text) &&
      /send the sentence/.test(dg.text) &&
      dg.w <= dg.box + 1 &&
      dg.title === 'Who asks whom' &&
      dg.scripts === 0,
    'a sequence diagram should be drawn to fit the screen: ' + JSON.stringify(dg).slice(0, 200),
  );
  await shot(second.page, '23-figure-sequence.png');
  await noOverflow(second.page, 'figure, sequence diagram');
  await second.page.tap('#z-in');
  check(
    await second.page.evaluate(
      () =>
        Number(document.getElementById('fig-zoombox').dataset.scale) > 1.3 &&
        document.getElementById('fig-zoombox').getBoundingClientRect().width <=
          document.getElementById('sheet-fig').clientWidth,
    ),
    'a diagram should zoom inside its box without widening the page',
  );
  await noOverflow(second.page, 'figure, enlarged diagram');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'diagram',
    title: 'What a reading holds',
    code: 'classDiagram\n  class Session {\n    +chunks\n    +record()\n  }\n  class Tracker {\n    +flagNow()\n  }\n  Session --> Tracker : uses',
  });
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  check(
    /Session/.test(await text(second.page, '#sheet-fig svg')) &&
      /flagNow/.test(await text(second.page, '#sheet-fig svg')),
    'a class diagram should be drawn',
  );
  await shot(second.page, '24-figure-class.png');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'table',
    title: 'Day and night',
    columns: ['Shift', 'Recall', 'Sleep'],
    rows: [
      ['Day', '91%', '7.1 h'],
      ['Night', '82%', '5.6 h'],
      ['<b>x</b>', '', ''],
    ],
  });
  await second.page.waitForTimeout(200);
  check(
    await second.page.evaluate(() => {
      const t = document.querySelector('#sheet-fig table');
      return (
        !!t &&
        t.querySelectorAll('th').length === 3 &&
        t.querySelectorAll('tbody tr').length === 3 &&
        t.querySelectorAll('b').length === 0 &&
        /<b>x<\/b>/.test(t.textContent)
      );
    }),
    'a table should be drawn, with any markup in it shown as text',
  );
  await shot(second.page, '25-figure-table.png');
  await noOverflow(second.page, 'figure, table');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'bars',
    title: 'Recall after each shift',
    unit: '%',
    items: [
      { label: 'Day shift', value: 91 },
      { label: 'Night shift', value: 82 },
      { label: 'Short sleep', value: 45.5 },
    ],
  });
  await second.page.waitForTimeout(200);
  const bars = await second.page.evaluate(() =>
    Array.from(document.querySelectorAll('#sheet-fig .fig-bars .bar')).map((b) =>
      Math.round((100 * b.getBoundingClientRect().width) / b.parentElement.getBoundingClientRect().width),
    ),
  );
  check(
    bars.length === 3 &&
      bars[0] === 100 &&
      bars[1] === 90 &&
      bars[2] === 50 &&
      /91%/.test(await text(second.page, '#sheet-fig')) &&
      /45\.5%/.test(await text(second.page, '#sheet-fig')),
    'a bar chart should be drawn to scale, with its values: ' + bars.join(','),
  );
  await shot(second.page, '26-figure-bars.png');
  await second.page.tap('#fig-close');
  // a diagram that will not draw is asked for once more; if it still will not, the page says so
  await second.page.evaluate(() => {
    window.__figCalls = 0;
    window.__fig = (p) => {
      window.__figCalls++;
      return JSON.stringify({
        kind: 'diagram',
        title: 'Second try',
        code: /could not be drawn/.test(p)
          ? 'flowchart TD\n  A[Bread cools] --> B[Starch sets]'
          : 'flowchart TD\n  A[[[ --> ???',
      });
    };
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  check(
    (await second.page.evaluate(() => window.__figCalls)) === 2 &&
      /Starch sets/.test(await text(second.page, '#sheet-fig svg')),
    'a diagram with a mistake in it should be asked for again and then drawn',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__figCalls = 0;
    window.__fig = () => {
      window.__figCalls++;
      return JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n  A[[[ --> ???' });
    };
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page
    .waitForFunction(() => /could not be drawn/.test(document.getElementById('sheet-prompt').textContent), null, {
      timeout: 20000,
    })
    .catch(() => {});
  check(
    (await second.page.evaluate(() => window.__figCalls)) === 2 &&
      /could not be drawn/.test(await text(second.page, '#fig-msg')) &&
      !(await second.page.isVisible('#sheet-fig')) &&
      (await second.page.evaluate(() => document.querySelectorAll('body > [id^="dsrfig"], body > svg').length)) === 0,
    'after two failures it should stop and say so, leaving nothing behind on the page',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = '{"kind":"none","why":"It states one plain fact."}';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    /nothing here that a figure would make clearer\. It states one plain fact\./.test(
      await text(second.page, '#fig-msg'),
    ) && !(await second.page.isVisible('#sheet-fig')),
    'when a picture would not help, the page should say so',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = 'I would draw a circle.';
  });
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    /could be drawn/.test(await text(second.page, '#fig-msg')),
    'a reply that is not a figure should be refused in plain words',
  );
  await second.page.tap('#fig-close');
  await second.page.evaluate(() => {
    window.__fig = null;
  });
  for (let i = 0; i < 40 && (await viewOf(second.page)) === 'reader'; i++) {
    await tick(second.page, 3200);
    await second.page.tap('#next');
    if (await second.page.isVisible('#sheet')) await second.page.tap('#ans-on');
  }
  await second.page.waitForTimeout(300);
  const br = await second.page.evaluate(() => ({
    hint: !document.getElementById('chat-hint').hidden,
    follow: !document.getElementById('follow-form').hidden,
    last: window.__db['data/users/u_test/last'],
  }));
  check(br.hint && !br.follow, 'a chat answer should point the follow-up back to the chat');
  check(
    br.last &&
      br.last.title === 'Why bread goes stale' &&
      br.last.source === 'chat' &&
      br.last.marked.length === 1 &&
      /^Bread goes stale faster/.test(br.last.marked[0].sentence) &&
      br.last.sentences === 12 &&
      Array.isArray(br.last.rushed),
    'the reading should be written where the chat can see it: ' + JSON.stringify(br.last).slice(0, 200),
  );
  check(
    br.last.drawn.length === 2 && /^Bread goes stale faster/.test(br.last.drawn[0]) && br.last.shortened === false,
    'the record should say what was drawn: ' + JSON.stringify(br.last.drawn),
  );
  await second.page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await second.page.tap('#res-home');
  check(/already read/.test(await text(second.page, '#inbox')), 'a read item should say so');
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await second.page.tap('[data-inbox-drop="m1"]');
  await second.page.waitForTimeout(100);
  check(
    (await second.page.evaluate(() => window.__db['data/users/u_test/inbox'].items.length)) === 0 &&
      /Nothing waiting/.test(await text(second.page, '#inbox')),
    'Remove should clear the item',
  );
  // shorten the whole text, then bring the full text back
  await second.page.evaluate(
    (t) =>
      window.__dbSet('data/users/u_test/inbox', {
        items: [{ id: 'm2', t: Date.now(), title: 'Why bread goes stale', text: '# Why bread goes stale\n\n' + t }],
      }),
    ANSWER,
  );
  await second.page.waitForTimeout(100);
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await second.page.tap('[data-inbox-read="m2"]');
  await second.page.waitForTimeout(250);
  check(
    (await second.page.$$eval(
      '#text h2.sub',
      (e) => e.filter((x) => x.textContent === 'Why bread goes stale').length,
    )) === 0 && (await sess(second.page)).n === 12,
    'a heading that repeats the title should not be shown twice',
  );
  await second.page.tap('#next');
  await second.page.tap('#help');
  await second.page.evaluate(() => {
    window.__short = Array.from(
      { length: 14 },
      (_, k) => 'Bread goes stale for reason number ' + (k + 1) + ', which is a long and separate reason.',
    ).join(' ');
  });
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  check(
    /did not come back with a shorter version/.test(await text(second.page, '#sheet-body')) &&
      (await sess(second.page)).n === 12,
    'a version that is not shorter must be refused and the full text kept',
  );
  await second.page.tap('#sh-cancel');
  check((await sess(second.page)).cur === 1, 'keeping the full text should leave you where you were');
  await second.page.evaluate(() => {
    window.__short = null;
  });
  await second.page.tap('#help');
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  const sh = await sess(second.page);
  check(
    sh.n === 4 &&
      sh.cur === 0 &&
      !(await second.page.isVisible('#sheet')) &&
      /Claude shortened this from 12 sentences to 4\./.test(await text(second.page, '#text .hint')),
    'the shorter version should replace the text and say so: ' +
      JSON.stringify(sh) +
      (await text(second.page, '#text .hint')).slice(-140),
  );
  await shot(second.page, '22-shortened.png');
  await second.page.tap('#help');
  check(
    (await second.page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))).includes('full-text') &&
      !(await second.page.$('#shorter')),
    'a shortened text should offer the full text, not another shortening',
  );
  await second.page.tap('#full-text');
  await second.page.waitForTimeout(150);
  check(
    (await sess(second.page)).n === 12 &&
      !(await second.page.isVisible('#sheet')) &&
      !/shortened/.test(await text(second.page, '#text .hint')),
    'the full text should come back',
  );
  await second.page.tap('#help');
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  for (let i = 0; i < 12 && (await viewOf(second.page)) === 'reader'; i++) {
    await tick(second.page, 3000);
    await second.page.tap('#next');
    if (await second.page.isVisible('#sheet')) await second.page.tap('#ans-on');
  }
  await second.page.waitForTimeout(300);
  check(
    (await viewOf(second.page)) === 'results' &&
      (await second.page.evaluate(() => window.__db['data/users/u_test/last'].shortened)) === true,
    'a shortened text should finish like any other and be recorded as shortened',
  );
  await second.page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await second.page.tap('#res-home');
  await second.page.evaluate(() => window.__dbSet('data/users/u_test/inbox', { items: [] }));
  // deleting is a two-step act and clears the account copy too
  await second.page.evaluate(() => {
    document.getElementById('wipe-ask').scrollIntoView();
  });
  await second.page.tap('#wipe-ask');
  check(/cannot be undone/.test(await text(second.page, '#wipe')), 'deleting should ask first');
  await second.page.tap('#wipe-no');
  check(
    /marks concrete instructions/.test(await text(second.page, '#profile')),
    'choosing to keep should change nothing',
  );
  await second.page.evaluate(() => {
    document.getElementById('wipe-ask').scrollIntoView();
  });
  await second.page.tap('#wipe-ask');
  await second.page.tap('#wipe-yes');
  await second.page.waitForTimeout(200);
  const gone = await second.page.evaluate(() => ({
    prof: document.getElementById('profile').textContent,
    db: window.__db,
    local: JSON.parse(localStorage.getItem('still-reading:v1')),
  }));
  check(
    /Nothing yet/.test(gone.prof) &&
      gone.db['data/users/u_test/notes'].items.length === 0 &&
      !gone.db['data/users/u_test/state'].history &&
      !gone.db['data/users/u_test/state'].profile &&
      !gone.local.notes,
    'deleting should clear the browser and the account copy: ' + JSON.stringify(gone.db).slice(0, 200),
  );
  await second.ctx.close();
}

/* ------------------------------------------------------------------ C */
const proseOf = (n) =>
  Array.from(
    { length: n },
    (_, i) =>
      `Sentence number ${i + 1} carries a small but distinct amount of meaning for the reader${i % 3 === 0 ? ', and it runs on a little longer than its neighbours do' : ''}.`,
  ).join(' ');

async function scenarioC(browser) {
  console.log('C: robustness');
  // smallest phone: nothing overflows, every control is on screen
  {
    const { ctx, page } = await newPage(browser, { width: 320, height: 568, platform: true });
    await noOverflow(page, '320px home');
    await page.click('#start-sample');
    await page.waitForTimeout(300);
    await noOverflow(page, '320px reader');
    const bar = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#reader .tab, #reader .navbtn'))
        .filter((b) => !b.hidden && getComputedStyle(b).display !== 'none')
        .map((b) => {
          const r = b.getBoundingClientRect();
          return {
            id: b.id,
            l: Math.round(r.left),
            r: Math.round(r.right),
            t: Math.round(r.top),
            b: Math.round(r.bottom),
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        }),
    );
    const clash = bar.some((x, i) => bar.some((y, j) => j > i && x.t < y.b && y.t < x.b && x.l < y.r && y.l < x.r));
    const nav = bar.filter((b) => b.id === 'next' || b.id === 'back');
    check(
      bar.length >= 6 &&
        !clash &&
        bar.every((b) => b.l >= 0 && b.r <= 320 && b.t >= 0 && b.b <= 568 && b.h >= 44 && b.w >= 36) &&
        nav.length === 2 &&
        nav.every((b) => b.t > 568 - 70 && b.h <= 48) &&
        (await page.evaluate(() => !document.querySelector('.topbar') && !document.querySelector('.bottombar'))),
      '320px: every control should be on screen, big enough to tap and clear of the others, with Next and Back small at the bottom: ' +
        JSON.stringify(bar),
    );
    await shot(page, '20-small-reader.png');
    for (let i = 0; i < 10; i++) {
      await tick(page, 3000 + 150 * i);
      await page.click('#next');
      if (await page.isVisible('#sheet')) await page.click('#ans-on');
    }
    await page.click('#stop');
    await page.waitForTimeout(600);
    check((await viewOf(page)) === 'results', 'stopping after ten sentences should show results');
    await noOverflow(page, '320px results');
    await shot(page, '21-small-results.png');
    await ctx.close();
  }
  // desktop: keyboard and wheel, no touch
  {
    const { ctx, page } = await newPage(browser, { width: 1280, height: 800, touch: false });
    await noOverflow(page, 'desktop home');
    await page.click('#start-sample');
    await page.waitForTimeout(250);
    const cur = () => page.evaluate(() => window.__sr.session.cur);
    await page.keyboard.press('Space');
    check((await cur()) === 1, 'Space should move on');
    await page.keyboard.press('ArrowRight');
    check((await cur()) === 2, 'Right arrow should move on');
    await page.keyboard.press('ArrowLeft');
    check((await cur()) === 1, 'Left arrow should go back');
    await page.keyboard.press('ArrowDown');
    check((await cur()) === 2, 'Down arrow should move on');
    await page.keyboard.press('n');
    check((await sess(page)).notes === 1, 'N should mark the sentence');
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40); // same gesture: still one step
    check((await cur()) === 3, 'a wheel gesture should move exactly one sentence, got ' + (await cur()));
    await page.waitForTimeout(260);
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(260);
    check((await cur()) === 2, 'wheel up should go back one sentence');
    await page.click('.chunk[data-i="0"]');
    check((await sess(page)).notes === 2 && (await cur()) === 2, 'clicking a read sentence should mark it');
    await page.keyboard.press('d');
    check(await page.isVisible('#sheet'), 'D should open the drift sheet');
    await page.keyboard.press('Enter');
    check(!(await page.isVisible('#sheet')), 'Enter on the focused sheet button should close it');
    await page.waitForTimeout(300);
    await shot(page, '22-desktop-reader.png');
    await ctx.close();
  }
  // reduced motion: the replay waits to be asked
  {
    const { ctx, page } = await newPage(browser, { reduced: true });
    await page.click('#start-sample');
    for (let i = 0; i < 9; i++) {
      await tick(page, 3500);
      await page.click('#next');
      if (await page.isVisible('#sheet')) await page.click('#ans-on');
    }
    await page.click('#stop');
    await page.waitForTimeout(1500);
    check(
      (await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 0,
      'with reduced motion the replay should not start by itself',
    );
    await page.click('#replay-btn');
    await page.waitForTimeout(300);
    check(
      (await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 1,
      'the Replay button should still work',
    );
    await ctx.close();
  }
  // storage that throws: the page still works
  {
    const { ctx, page } = await newPage(browser, {
      init: () => {
        const boom = () => {
          throw new Error('storage disabled');
        };
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get: () => ({ getItem: boom, setItem: boom, removeItem: boom }),
        });
      },
    });
    await page.click('#start-sample');
    for (let i = 0; i < 9; i++) {
      await tick(page, 3500);
      await page.click('#next');
      if (await page.isVisible('#sheet')) await page.click('#ans-on');
    }
    await page.click('#stop');
    await page.waitForTimeout(300);
    check(
      (await viewOf(page)) === 'results' && /sentences/.test(await text(page, '#res-sub')),
      'with storage disabled a session should still finish',
    );
    await ctx.close();
  }
  // odd and hostile pasted text
  {
    const { ctx, page } = await newPage(browser, {});
    const paste = async (t) => {
      if ((await viewOf(page)) !== 'paste') await page.click('#open-paste');
      await page.fill('#paste-text', t);
      await page.click('#paste-start');
      await page.waitForTimeout(200);
      return viewOf(page);
    };
    const leave = async () => {
      await page.click('#stop');
      await page.waitForTimeout(100);
      if ((await viewOf(page)) === 'results') {
        await page.evaluate(() => {
          const r = document.getElementById('results');
          r.scrollTop = r.scrollHeight;
        });
        await page.click('#res-home');
      }
    };

    check(
      (await paste('これは日本語の文章です。スペースがありません。文は短いです。')) === 'paste' &&
        /needs at least twelve/.test(await text(page, '#paste-msg')),
      'text without spaces should be declined with a reason, not crash',
    );

    const hostile =
      proseOf(12) +
      ' <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> <b>bold?</b> &amp; "quotes" \'single\' ' +
      proseOf(3);
    check((await paste(hostile)) === 'reader', 'hostile text should still open');
    const h = await page.evaluate(() => ({
      els: document.querySelectorAll('#text img, #text script, #text b').length,
      xss: window.__xss,
      shown: document.getElementById('text').textContent.includes('<img src=x onerror='),
    }));
    check(
      h.els === 0 && h.xss === undefined && h.shown,
      'pasted HTML must be shown as text, never run: ' + JSON.stringify(h),
    );
    for (let i = 0; i < 16; i++) {
      await tick(page, 3000);
      await page.click('#next');
      if (await page.isVisible('#sheet')) await page.click('#ans-on');
      if ((await viewOf(page)) !== 'reader') break;
    }
    await page.waitForTimeout(200);
    if ((await viewOf(page)) === 'reader') await page.click('#stop');
    await page.waitForTimeout(200);
    const h2 = await page.evaluate(() => ({
      els: document.querySelectorAll('#results img, #results script, #results b').length,
      xss: window.__xss,
    }));
    check(h2.els === 0 && h2.xss === undefined, 'hostile text must stay inert in the results too');
    await page.evaluate(() => {
      const r = document.getElementById('results');
      r.scrollTop = r.scrollHeight;
    });
    await page.click('#res-home');

    const mixed =
      'Dr. Müller paid €3.5 million on 12.03.2024 — e.g. for “Projekt Ä”. 😀 Emoji end a sentence here! Visit https://example.org/a.b?c=d for more. ' +
      proseOf(11) +
      '\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\n' +
      Array.from({ length: 300 }, (_, i) => 'word' + i).join(' ') +
      '.';
    check((await paste(mixed)) === 'reader', 'mixed text should open');
    const m = await page.evaluate(() => {
      const c = window.__sr.session.chunks;
      return {
        first: c[0].text,
        n: c.length,
        table: c.filter((x) => x.kind === 'block').length,
        longest: Math.max(...c.map((x) => x.words)),
      };
    });
    check(
      /^Dr\. Müller paid €3\.5 million on 12\.03\.2024/.test(m.first) && m.table === 1 && m.longest === 300,
      'abbreviations, dates, a table and a 300-word sentence should each be one step: ' + JSON.stringify(m),
    );
    await noOverflow(page, 'mixed text in reader');
    await leave();

    // a long text stays quick
    check((await paste(proseOf(1500))) === 'reader', 'a 1,500-sentence text should open');
    const perf = await page.evaluate(() => {
      const next = document.getElementById('next');
      const t0 = performance.now();
      let asked = 0;
      const hues = new Set();
      for (let i = 0; i < 400; i++) {
        window.__t += 2500 + (i % 7) * 300;
        next.click();
        if (i < 8) {
          const c = document.querySelector('.chunk.is-current');
          hues.add(getComputedStyle(c).getPropertyValue('--hue').trim());
          window.__hues = hues.size;
          window.__strays = document.querySelectorAll('.chunk[style*="--hue"]').length;
        }
        const s = document.getElementById('ans-on');
        if (s && !document.getElementById('sheet').hidden) {
          s.click();
          asked++;
        }
      }
      return { ms: (performance.now() - t0) / 400, cur: window.__sr.session.cur, asked };
    });
    check(
      await page.evaluate(
        () => window.__hues === 5 && window.__strays === 1 && document.querySelectorAll('.chunk.sweep').length === 0,
      ),
      'the highlight should take a new colour at each step, five in turn, carried by the lit sentence alone: ' +
        JSON.stringify(
          await page.evaluate(() => [
            window.__hues,
            window.__strays,
            document.querySelectorAll('.chunk.sweep').length,
            window.__sr.store.sweep2,
            window.__sr.store.colours,
          ]),
        ),
    );
    check(perf.cur >= 395 && perf.ms < 25, 'long text: each step should stay under 25 ms: ' + JSON.stringify(perf));
    console.log(`  long text: ${perf.ms.toFixed(1)} ms per sentence over 400 sentences, ${perf.asked} questions`);
    await page.click('#stop');
    await page.waitForTimeout(400);
    check(
      (await viewOf(page)) === 'results' &&
        (await page.evaluate(
          () =>
            document.querySelector('#res-trace .trace-scroll').scrollWidth >
            document.querySelector('#res-trace .trace-scroll').clientWidth,
        )),
      'a long session should give a chart that scrolls sideways inside its own box',
    );
    await noOverflow(page, 'long results');
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ D */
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

async function scenarioD(browser) {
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

  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'styles', 'style.css'), 'utf8');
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
}

// E: reading aloud, with Claude's voice, with the device's own voice, and with no voice at all
async function scenarioE(browser) {
  console.log('E: reading aloud');
  const TEXT =
    'Bread goes stale faster in the fridge than on the counter. Cold makes the starch set sooner. That is the whole reason.\n\n## What to do\n\nFreeze what you will not eat in two days. Toast it straight from the freezer. It comes back almost fresh.';
  const open = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
      window.__srSkipTitle = !window.__withTitle;
      window.__srPlain = true;
    });
    await page.addInitScript(init);
    await page.goto(file);
    await page.waitForTimeout(150);
    await page.tap('#open-paste');
    await page.fill(
      '#paste-text',
      TEXT +
        '\n\n' +
        Array.from(
          { length: 8 },
          (_, i) => `Closing sentence number ${i + 1} is here to make the text long enough to start.`,
        ).join(' '),
    );
    await page.tap('#paste-start');
    await page.waitForTimeout(200);
    return { ctx, page, errors };
  };
  const st = (page) =>
    page.evaluate(() => ({
      cur: window.__sr.session ? window.__sr.session.cur : -1,
      maxSeen: window.__sr.session ? window.__sr.session.maxSeen : -1,
      label: document.getElementById('listen').textContent,
      hidden: document.getElementById('listen').hidden,
      pressed: document.getElementById('listen').getAttribute('aria-pressed'),
    }));

  // Claude's voice: a paragraph at a time, the highlight following each sentence
  let { ctx, page, errors } = await open(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    window.__tts = { calls: [], stops: 0, line: null, hold: false };
    const tts = {
      onLine: (fn) => {
        window.__tts.line = fn;
      },
      onState: () => {},
      stop: () => {
        window.__tts.stops++;
        window.__tts.gen = (window.__tts.gen || 0) + 1;
      },
      speak: (lines, o) =>
        new Promise((done, fail) => {
          const gen = (window.__tts.gen = (window.__tts.gen || 0) + 1);
          window.__tts.calls.push({
            lines: lines.map((l) => l.text),
            ids: lines.map((l) => l.id),
            voice: lines[0].voice,
            rate: o && o.rate,
          });
          let k = 0;
          const step = () => {
            if (gen !== window.__tts.gen) return fail({ code: 'stopped' });
            if (window.__tts.hold) return setTimeout(step, 30);
            if (k >= lines.length) return done();
            if (window.__tts.line) window.__tts.line({ line: k, id: lines[k].id });
            k++;
            setTimeout(step, 60);
          };
          setTimeout(step, 20);
        }),
    };
    window.claude = { use: (name) => new Promise((r) => setTimeout(() => r(name === 'tts' ? tts : null), 20)) };
  });
  let s = await st(page);
  check(
    !s.hidden && s.label === 'Listen' && s.pressed === 'false',
    'with a voice on hand the reader should offer Listen: ' + JSON.stringify(s),
  );
  await noOverflow(page, 'reader with Listen');
  await page.evaluate(() => {
    window.__tts.hold = true;
  });
  await page.tap('#listen');
  await page.waitForTimeout(120);
  s = await st(page);
  let calls = await page.evaluate(() => window.__tts.calls);
  check(
    s.label === 'Pause' &&
      s.pressed === 'true' &&
      calls.length === 1 &&
      calls[0].lines.length === 2 &&
      calls[0].ids.join() === '0,1' &&
      calls[0].lines[0] === 'Bread goes stale faster in the fridge than on the counter.' &&
      calls[0].voice === 'buttery' &&
      calls[0].rate === 1,
    'Listen should hand the paragraph to the voice, one line per sentence: ' + JSON.stringify(calls[0]),
  );
  await shot(page, '60-listening.png');
  await page.evaluate(() => {
    window.__tts.hold = false;
  });
  await page.waitForTimeout(330);
  s = await st(page);
  calls = await page.evaluate(() => window.__tts.calls);
  check(
    s.cur >= 2 &&
      calls.length >= 2 &&
      calls[1].lines[0] === 'What to do' &&
      calls[1].ids[0] === 'lead0' &&
      calls[1].lines[1] === 'Freeze what you will not eat in two days.' &&
      !(await page.isVisible('#sheet')),
    'the highlight should follow the voice into the next paragraph, with no question asked: ' + JSON.stringify(s),
  );
  await page.tap('#listen');
  const paused = await st(page);
  await page.waitForTimeout(300);
  check(
    paused.label === 'Listen' &&
      (await st(page)).cur === paused.cur &&
      (await page.evaluate(() => window.__tts.stops)) >= 1,
    'Pause should stop the voice where it is',
  );
  const kinds = await page.evaluate(() => window.__sr.session.tracker.obs.filter(Boolean).map((o) => o.kind));
  check(
    kinds.length >= 3 && kinds.every((k) => k === 'aside'),
    'sentences that were listened to should not be timed: ' + kinds.join(','),
  );
  // voice and speed
  await page.tap('#aa');
  check(
    (await page.$$eval('#voice option', (o) => o.map((x) => x.textContent).join('|'))) ===
      'Claude, buttery|Claude, airy|Claude, glassy|Claude, rounded' &&
      (await page.evaluate(() => document.getElementById('voice-none').hidden)),
    'the settings should list the voices',
  );
  await shot(page, '61-voice-settings.png');
  await noOverflow(page, 'voice settings');
  await page.selectOption('#voice', 'c:glassy');
  await page.tap('#rate-up');
  await page.tap('#rate-up');
  check(
    (await page.evaluate(() => document.getElementById('rate-now').textContent)) === '1.2×',
    'Faster should raise the speed',
  );
  await page.tap('#aa');
  await page.evaluate(() => {
    window.__tts.hold = true;
  });
  await page.tap('#listen');
  await page.waitForTimeout(150);
  calls = await page.evaluate(() => window.__tts.calls);
  check(
    calls[calls.length - 1].voice === 'glassy' && calls[calls.length - 1].rate === 1.2,
    'the chosen voice and speed should be used: ' + JSON.stringify(calls[calls.length - 1]).slice(0, 120),
  );
  // touching a sentence moves the voice there; Help stops it
  await page.evaluate(() => {
    window.__tts.hold = true;
  });
  const target = (await st(page)).cur + 1;
  const want = await page.evaluate((k) => window.__sr.session.chunks[k].text, target);
  await page.tap(`.chunk[data-i="${target}"]`);
  await page.waitForTimeout(120);
  calls = await page.evaluate(() => window.__tts.calls);
  check(
    calls[calls.length - 1].lines[0] === want && (await st(page)).label === 'Pause' && (await st(page)).cur === target,
    'tapping a sentence while listening should read from there: ' + calls[calls.length - 1].lines[0],
  );
  await page.tap('#stop');
  check(
    (await st(page)).label === 'Listen' || (await viewOf(page)) !== 'reader',
    'leaving the reader should stop the voice',
  );
  check(errors.length === 0, 'page errors (Claude voice): ' + errors.join(' | '));
  await ctx.close();

  // the device's own voice, one sentence at a time, to the end of the text
  ({ ctx, page, errors } = await open(() => {
    window.__said = [];
    window.__srUtterance = function (text) {
      this.text = text;
      this.rate = 1;
    };
    window.__srSpeech = {
      getVoices: () => [
        { name: 'Anna', lang: 'en-GB' },
        { name: 'Hans', lang: 'de-DE' },
      ],
      cancel: () => {
        window.__srSpeech.live = null;
      },
      speak: (u) => {
        window.__said.push(u.text + '@' + u.rate + (u.voice ? '/' + u.voice.name : ''));
        window.__srSpeech.live = u;
        setTimeout(() => {
          if (window.__srSpeech.live === u && u.onend) u.onend();
        }, 25);
      },
    };
  }));
  await page.tap('#aa');
  check(
    /This device, its usual voice\|Anna/.test(
      await page.$$eval('#voice option', (o) => o.map((x) => x.textContent).join('|')),
    ),
    "without Claude's voice the device's voices should be offered",
  );
  await page.selectOption('#voice', 'd:Anna');
  await page.tap('#aa');
  await page.tap('#listen');
  await page
    .waitForFunction(() => !document.getElementById('results').hidden, null, { timeout: 15000 })
    .catch(() => {});
  const said = await page.evaluate(() => window.__said);
  const nSent = await page.evaluate(() => (window.__sr.result ? window.__sr.result.chunks.length : -1));
  check(
    (await viewOf(page)) === 'results' &&
      said.length === nSent + 1 &&
      said.some((x) => x.startsWith('What to do@')) &&
      said[0] === 'Bread goes stale faster in the fridge than on the counter.@1/Anna' &&
      /Closing sentence number 8/.test(said[said.length - 1]),
    "the device's voice should read every sentence to the end, and then the reading is finished: " + said.length,
  );
  check(
    /not timed/.test(await text(page, '#res-sub')),
    'a text that was listened to should be reported as not timed: ' + (await text(page, '#res-sub')).slice(0, 160),
  );
  check(errors.length === 0, 'page errors (device voice): ' + errors.join(' | '));
  await ctx.close();

  // the title is the first thing read: highlighted first, spoken first
  ({ ctx, page, errors } = await open(() => {
    window.__srSkipTitle = false;
    window.__said = [];
    window.__srUtterance = function (text) {
      this.text = text;
      this.rate = 1;
    };
    window.__srSpeech = {
      hold: true,
      getVoices: () => [],
      cancel: () => {
        window.__srSpeech.live = null;
      },
      speak: (u) => {
        window.__said.push(u.text);
        window.__srSpeech.live = u;
        const end = () => {
          if (window.__srSpeech.live !== u) return;
          if (window.__srSpeech.hold) return setTimeout(end, 30);
          if (u.onend) u.onend();
        };
        setTimeout(end, 25);
      },
    };
  }));
  await page.tap('#stop');
  await page.click('#start-sample');
  await page.waitForTimeout(250);
  const ti = () =>
    page.evaluate(() => ({
      h1: document.querySelector('#text h1').classList.contains('is-current'),
      cur: document.querySelectorAll('#text .chunk.is-current').length,
      here: document.querySelectorAll('#text .is-here').length,
      count: document.getElementById('count').textContent + ', ' + document.getElementById('where-sec').textContent,
      back: document.getElementById('back').disabled,
      maxSeen: window.__sr.session.maxSeen,
      first: (document.querySelector('#text .chunk.is-current') || {}).textContent || '',
    }));
  let t1 = await ti();
  check(
    t1.h1 && t1.cur === 0 && t1.here === 0 && /^Title, then \d+ sentences$/.test(t1.count) && t1.back,
    'a text with a title should open with the title highlighted, before any sentence: ' + JSON.stringify(t1),
  );
  await shot(page, '62-title-first.png');
  await page.tap('#next');
  t1 = await ti();
  check(
    !t1.h1 && t1.cur === 1 && /^1 of \d+, /.test(t1.count) && t1.maxSeen === -1 && !t1.back,
    'Next should move from the title to the first sentence, with nothing recorded yet: ' + JSON.stringify(t1),
  );
  await page.tap('#back');
  t1 = await ti();
  check(t1.h1 && t1.cur === 0, 'Back from the first sentence should return to the title');
  await page.tap('#listen');
  await page.waitForTimeout(150);
  check(
    (await page.evaluate(() => window.__said[0])) === 'The page you read without reading' && (await ti()).h1,
    'Listen should say the title first, while it is highlighted: ' + (await page.evaluate(() => window.__said[0])),
  );
  await page.evaluate(() => {
    window.__srSpeech.hold = false;
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.__srSpeech.hold = true;
  });
  t1 = await ti();
  check(
    !t1.h1 && t1.cur === 1 && (await page.evaluate(() => window.__said.length)) >= 2,
    'and then go on into the text',
  );
  await page.tap('#listen');
  check(errors.length === 0, 'page errors (title): ' + errors.join(' | '));
  await ctx.close();

  // no voice in this view: no button, and the settings say what the phone itself can do
  ({ ctx, page, errors } = await open(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
  }));
  check((await st(page)).hidden, 'without any voice there should be no Listen button');
  await page.tap('#aa');
  check(
    await page.evaluate(
      () =>
        !document.getElementById('voice-none').hidden &&
        document.getElementById('voice-set').hidden &&
        /Select to Speak/.test(document.getElementById('voice-none').textContent),
    ),
    "the settings should say that this view has no voice, and point to the phone's own",
  );
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const only = process.argv[2];
  for (const [k, fn] of [
    ['A', scenarioA],
    ['B', scenarioB],
    ['C', scenarioC],
    ['D', scenarioD],
    ['E', scenarioE],
    ['T', scenarioT],
  ])
    if (!only || only.includes(k)) await fn(browser);
  await browser.close();
  console.log(`\n${checks} checks, ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
