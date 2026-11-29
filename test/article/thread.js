// The thread layout, which a reader gets by default: the title and sentence cards, the dot on the line, the themes
// and accents in Aa, focus in the thread, and switching to Paragraphs and back. A fresh news page with the fake clock
// and no __srPlain, so the default layout is used.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }) => {
  console.log('E. the thread layout, themes and long sentences');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  // the fake clock only; without window.__srPlain the reader opens in the thread layout
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
  });
  await addScripts(page, dir, 'article.js');
  await page.evaluate(() => window.__srArticle.open());
  await page.waitForTimeout(300);
  const a0 = await sh(page, (r) => {
    const R = r.querySelector('.root'),
      h1 = r.querySelector('.band h1'),
      d = r.querySelector('.th-dot'),
      col = r.querySelector('.col');
    return {
      layout: R.dataset.layout,
      focus: R.dataset.focus,
      th: R.dataset.th,
      card: h1.classList.contains('is-current') && getComputedStyle(h1).borderRadius === '18px',
      dot: Math.round(d.getBoundingClientRect().top + 7 - h1.getBoundingClientRect().top),
      dotX: Math.round(d.getBoundingClientRect().left + 7),
      lineX: Math.round(col.getBoundingClientRect().left + parseFloat(getComputedStyle(col, '::before').left) + 1),
      place: r.querySelector('.place').textContent,
      next: r.querySelector('.chunk.is-next') && r.querySelector('.chunk.is-next').textContent.slice(0, 20),
      progress: getComputedStyle(r.querySelector('.thread')).display,
    };
  });
  check(
    a0.layout === 'thread' && a0.focus === '0' && a0.th === 'paper' && a0.card && a0.progress === 'none',
    'the thread should be the layout to begin with, focus off, the title the first card: ' + JSON.stringify(a0),
  );
  check(
    a0.dot > 18 &&
      a0.dot < 40 &&
      Math.abs(a0.dotX - a0.lineX) <= 1 &&
      /^Title · \d+ min read$/.test(a0.place) &&
      /^The city council vot/.test(a0.next || ''),
    'the dot should sit on the line beside the title, the place should read "Title · n min read", the first sentence shown in full: ' +
      JSON.stringify(a0),
  );
  for (let i = 0; i < 3; i++)
    await page.evaluate(() => {
      window.__t += 5000;
      window.__srArticle.step(1);
    });
  await page.waitForTimeout(350);
  const a1 = await sh(page, (r) => {
    const c = r.querySelector('.chunk.is-current'),
      cs = getComputedStyle(c),
      row = r.querySelector('.chunk.is-read'),
      rs = getComputedStyle(row),
      d = r.querySelector('.th-dot');
    return {
      hd: c.dataset.hd,
      card: cs.borderRadius === '18px' && cs.backgroundColor === 'rgb(255, 255, 255)' && cs.whiteSpace === 'normal',
      row: rs.whiteSpace === 'nowrap' && rs.textOverflow === 'ellipsis',
      dot: Math.round(d.getBoundingClientRect().top - c.getBoundingClientRect().top),
      readDot: getComputedStyle(row, '::before').backgroundColor,
      place: r.querySelector('.place').textContent,
      ahead: [...r.querySelectorAll('h2.sec')].map((h) => h.classList.contains('ahead')).join(),
    };
  });
  check(
    /^Sentence 3 /.test(a1.hd) &&
      a1.card &&
      a1.row &&
      a1.dot === 12 &&
      a1.readDot === 'rgb(180, 185, 194)' &&
      /^3 \/ \d+ · \d+ min left$/.test(a1.place) &&
      a1.ahead === 'true,true',
    'the sentence you are on should be a card with its header, read sentences quiet rows with grey dots, sections ahead greyed: ' +
      JSON.stringify(a1),
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  const p0 = await sh(page, (r) => ({
    rows: [...r.querySelectorAll('.panel .set > span:first-child')].map((x) => x.textContent).join(),
    th: [...r.querySelectorAll('.swt[data-th]')]
      .map((b) => b.dataset.th + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))
      .join(),
    acc: [...r.querySelectorAll('.swt[data-acc]')]
      .map((b) => b.dataset.acc + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))
      .join(),
    oneRow: new Set([...r.querySelectorAll('.swt[data-th]')].map((b) => Math.round(b.getBoundingClientRect().top)))
      .size,
    colours: !!r.querySelector('#hl-colours'),
  }));
  check(
    /^Theme,Accent,Text size,Layout,Each step,/.test(p0.rows) &&
      p0.th === 'paper*,cream,sage,mist,graphite,night' &&
      p0.acc === 'ink*,sun,apricot,fern,mint,lilac' &&
      p0.oneRow === 1 &&
      !p0.colours,
    'Aa in the thread should offer themes, accents and long sentences, with no Changing colours: ' + JSON.stringify(p0),
  );
  await sh(page, (r) => r.querySelector('.swt[data-th="night"]').click());
  await sh(page, (r) => r.querySelector('.swt[data-acc="fern"]').click());
  const n0 = await sh(page, (r) => ({
    th: r.querySelector('.root').dataset.th,
    bg: getComputedStyle(r.querySelector('.root')).backgroundColor,
    dot: getComputedStyle(r.querySelector('.th-dot')).backgroundColor,
    next: getComputedStyle(r.querySelector('.nb.cta')).backgroundColor,
    ink: getComputedStyle(r.querySelector('.chunk.is-current')).color,
  }));
  check(
    n0.th === 'night' &&
      n0.bg === 'rgb(5, 5, 6)' &&
      n0.dot === 'rgb(46, 143, 94)' &&
      n0.next === 'rgb(46, 143, 94)' &&
      n0.ink === 'rgb(221, 225, 231)' &&
      (await page.evaluate(() => window.__srArticle.state().settings.theme === 'night')),
    'Night with Fern should darken the reader, colour the dot and Next, and be remembered: ' + JSON.stringify(n0),
  );
  await sh(page, (r) => r.querySelector('.swt[data-th="paper"]').click());
  await sh(page, (r) => r.querySelector('.swt[data-acc="ink"]').click());
  await sh(page, (r) => r.querySelector('#aid-focus').click());
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await page.waitForTimeout(400);
  const fz = await sh(page, (r) => {
    const alpha = (c) => {
      const m = /\/\s*([\d.]+)\s*\)$/.exec(c) || /rgba\([^)]*,\s*([\d.]+)\)/.exec(c);
      return m ? Number(m[1]) : 1;
    };
    const row = r.querySelector('.chunk.is-read');
    return {
      row: alpha(getComputedStyle(row).color),
      dot: alpha(getComputedStyle(row, '::before').backgroundColor) * Number(getComputedStyle(row).opacity),
      line: getComputedStyle(r.querySelector('.th-dot')).opacity,
      card: getComputedStyle(r.querySelector('.chunk.is-current')).opacity,
      border: getComputedStyle(r.querySelector('.chunk.is-current')).borderTopColor,
    };
  });
  await page.evaluate(() => window.__srArticle.shadow.querySelector('.tab.pink').click());
  check(
    await sh(page, (r) => {
      const h = r.querySelector('.card h2');
      return !!h && getComputedStyle(h).opacity === '1' && getComputedStyle(h).color === 'rgb(245, 246, 247)';
    }),
    'focus should not fade the heading of a question sheet',
  );
  await sh(page, (r) => r.querySelector('#rw-stay').click());
  check(
    fz.row < 0.4 && fz.dot === 1 && fz.line === '1' && fz.card === '1' && fz.border === 'rgb(21, 24, 29)',
    'focus in the thread should fade the text of everything but the card, keep the line and its dots, and outline the card in the accent: ' +
      JSON.stringify(fz),
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await sh(page, (r) => r.querySelector('#aid-focus').click());
  await sh(page, (r) => r.querySelector('#layout-flowing').click());
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.root').dataset.layout === 'flowing' &&
        getComputedStyle(r.querySelector('.th-dot')).display === 'none' &&
        !r.querySelector('.chunk.is-next') &&
        / of /.test(r.querySelector('.place').textContent),
    ),
    'Paragraphs should leave the thread entirely',
  );
  await sh(page, (r) => r.querySelector('#layout-thread').click());
  check(
    await sh(page, (r) => r.querySelector('.root').dataset.layout === 'thread' && !!r.querySelector('.chunk.is-next')),
    'and Thread should bring it back',
  );
  await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
  await page.screenshot({ path: '/home/claude/article-thread.jpg', type: 'jpeg', quality: 85 });
  check(errors.length === 0, 'no errors in the thread: ' + errors.join(' / '));
  await ctx.close();
};
