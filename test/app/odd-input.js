// Odd and hostile pasted text: no spaces, HTML that must stay inert, abbreviations, dates, a table and a 300-word
// sentence; then a 1,500-sentence text that must stay quick to step through. A fresh phone page, nothing mocked.
'use strict';
const { noOverflow, viewOf, tick, text, newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

const proseOf = (n) =>
  Array.from(
    { length: n },
    (_, i) =>
      `Sentence number ${i + 1} carries a small but distinct amount of meaning for the reader${i % 3 === 0 ? ', and it runs on a little longer than its neighbours do' : ''}.`,
  ).join(' ');

module.exports = async ({ browser }) => {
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
  // 400 steps inside the page in one go, the fake clock moved by hand, to time the page and not the test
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
};
