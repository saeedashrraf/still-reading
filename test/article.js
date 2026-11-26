// Checks for the article reader, run against a stand-in news page. It has not been run against real news sites.
const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium } = require('../build/tools.js').playwright();
const dir = process.env.SR_DIR || path.join(__dirname, '..', 'extension'); // SR_DIR: run every check against another build, such as the bundled userscript
let checks = 0,
  problems = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    problems++;
    console.log('  PROBLEM: ' + msg);
  }
};
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/pic/')) {
    res.setHeader('content-type', 'image/svg+xml');
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#89a"/></svg>',
    );
  }
  res.setHeader('content-type', 'text/html');
  if (req.url.startsWith('/strict'))
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; style-src 'self'; script-src 'self' 'unsafe-inline'; require-trusted-types-for 'script'",
    );
  res.end(
    fs.readFileSync(
      path.join(
        __dirname,
        'fixtures',
        req.url.startsWith('/shop')
          ? 'shop.html'
          : req.url.startsWith('/arch')
            ? 'arch.html'
            : req.url.startsWith('/long')
              ? 'long.html'
              : req.url.startsWith('/video')
                ? 'video.html'
                : 'news.html',
      ),
    ),
  );
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const src = fs.readFileSync(path.join(dir, 'article.js'), 'utf8');
  check(
    !/innerHTML|outerHTML|insertAdjacentHTML|eval\(|document\.write/.test(src),
    'the script should build its page without HTML strings',
  );
  check(
    (src.match(/https?:\/\/[a-z0-9.-]+/g) || []).every(
      (u) => u === 'https://claude.ai' || u === 'https://api.anthropic.com',
    ),
    'the only addresses in the script should be claude.ai and api.anthropic.com',
  );
  check(
    (src.match(/fetch\(/g) || []).length === 1 &&
      /fetch\(API,/.test(src) &&
      !/XMLHttpRequest\(|sendBeacon|WebSocket/.test(src) &&
      !/localStorage|sessionStorage|document\.cookie/.test(src),
    "the script should send only to Anthropic, and keep nothing in the page's own storage",
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const cs = manifest.content_scripts.find((c) => c.js.includes('article.js'));
  check(
    cs &&
      cs.js[0] === 'core.js' &&
      cs.exclude_matches.some((m) => m.includes('x.com')) &&
      cs.exclude_matches.some((m) => m.includes('claude.ai')),
    'the manifest should load the article reader everywhere but the feed sites and Claude',
  );
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  async function open(url, vp, strict) {
    const ctx = await browser.newContext({
      viewport: vp,
      hasTouch: vp.width < 500,
      isMobile: vp.width < 500,
      bypassCSP: !!strict && false,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text());
    });
    await page.goto(base + url);
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
      window.__srPlain = true;
    });
    const before = errors.length;
    if (strict) {
      const c = await ctx.newCDPSession(page);
      for (const f of ['core.js', 'article.js']) {
        const r = await c.send('Runtime.evaluate', { expression: fs.readFileSync(path.join(dir, f), 'utf8') });
        if (r.exceptionDetails) errors.push(f + ': ' + r.exceptionDetails.text);
      }
    } else {
      await page.addScriptTag({ path: path.join(dir, 'core.js') });
      await page.addScriptTag({ path: path.join(dir, 'article.js') });
    }
    await page.waitForTimeout(200);
    return { page, errors, ctx, before };
  }
  const st = (page) => page.evaluate(() => window.__srArticle.state());
  const sh = (page, fn, a) =>
    page.evaluate(
      ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srArticle.shadow, a),
      [fn.toString(), a],
    );
  const next = (page, secs) =>
    page.evaluate((s) => {
      window.__t += s * 1000;
      window.__srArticle.step(1);
    }, secs);

  console.log('A. a news page on a phone');
  {
    const { page, errors } = await open('/news', { width: 390, height: 844 });
    const a = await page.evaluate(() => window.__srArticle.extract());
    const all = a.blocks.map((b) => b.text).join(' | ');
    check(
      a.title === 'City council votes to rebuild the old harbour bridge' &&
        a.site === 'The Stand-in Courier' &&
        a.by === 'By Ines Marlow',
      'title, site and author should be found: ' + JSON.stringify([a.title, a.site, a.by]),
    );
    check(
      !/cookies|Advertisement|Share this article|commenter|Navigation text|Ten things|Copyright|Read more|Related coverage/.test(
        all,
      ),
      'menus, adverts, sharing, comments and link lines should be left out: ' + all.slice(0, 200),
    );
    check(
      /voted on Tuesday night/.test(all) && /ferry has carried/.test(all) && /public gallery/.test(all),
      'the body should be kept from the first paragraph to the last',
    );
    check(
      a.blocks
        .filter((b) => b.type === 'h')
        .map((b) => b.text)
        .join() === 'What it will cost,What happens to the ferry',
      'the two section headings should be kept, in order',
    );
    check(
      a.blocks.filter((b) => b.type === 'quote').length === 1 && a.blocks.filter((b) => b.type === 'li').length === 3,
      'the quote should come once and the list as three items',
    );
    check(
      a.blocks[0].type === 'img' &&
        /\/pic\/bridge\.jpg$/.test(a.blocks[0].src) &&
        /closed to lorries/.test(a.blocks[0].text),
      'the picture should come first with its caption',
    );
    check(
      await sh(
        page,
        (r) =>
          !r.querySelector('.launch').hidden &&
          /Read/.test(r.querySelector('.launch').textContent) &&
          /min/.test(r.querySelector('.launch').textContent),
      ),
      'a Read button with a reading time should be offered',
    );
    await sh(page, (r) => r.querySelector('.launch').click());
    let s = await st(page);
    check(
      s.open && s.cur === -1 && s.n >= 18 && s.paras === 11,
      'the reader should open on the title: ' + JSON.stringify(s),
    );
    check(
      (await sh(page, (r) => {
        const h = r.querySelector('.band h1'),
          sp = h.querySelector('span'),
          q = sp.getBoundingClientRect();
        return (
          h.classList.contains('is-current') &&
          sp.textContent === 'City council votes to rebuild the old harbour bridge' &&
          q.height > 20 &&
          q.top >= 0 &&
          q.bottom < 400 &&
          getComputedStyle(sp).backgroundColor === 'rgb(255, 225, 77)' &&
          r.querySelector('.launch').hidden
        );
      })) &&
        (await page.evaluate(
          () => document.documentElement.style.overflow === 'hidden' && document.body.style.display === 'none',
        )),
      'the title should be lit, the button hidden and the page behind put away',
    );
    check(
      await sh(
        page,
        (r) =>
          r.querySelector('figure img').complete &&
          r.querySelector('figure img').naturalWidth === 800 &&
          r.querySelectorAll('.col h2').length === 2,
      ),
      'the picture and headings should be drawn in the reader',
    );
    await next(page, 3);
    s = await st(page);
    check(
      s.cur === 0 &&
        s.clicks === 1 &&
        (await sh(
          page,
          (r) =>
            r.querySelectorAll('.chunk.is-current').length === 1 &&
            r.querySelector('.para.is-lit').contains(r.querySelector('.chunk.is-current')) &&
            r.querySelector('.place').textContent === '1 of ' + r.querySelectorAll('.chunk').length,
        )),
      'Next should light the first sentence and its paragraph, with a click',
    );
    check(
      await sh(page, (r) => {
        const b = r.querySelector('.nb.cta').getBoundingClientRect();
        return (
          r.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === r.querySelector('.nb.cta') &&
          getComputedStyle(r.querySelector('.sheet')).display === 'none'
        );
      }),
      'a finger on Next should reach Next: nothing invisible may lie over the page',
    );
    const fits = await sh(page, (r) => {
      const p = r.querySelector('.page');
      const bad = [...r.querySelectorAll('.nb,.tab,.place')]
        .filter((b) => {
          const q = b.getBoundingClientRect();
          return !(q.left >= 0 && q.right <= 390.5 && q.bottom <= 844);
        })
        .map((b) => b.textContent + JSON.stringify(b.getBoundingClientRect()));
      return p.scrollWidth <= p.clientWidth && !bad.length ? true : [p.scrollWidth, p.clientWidth, bad];
    });
    check(fits === true, 'nothing should be wider than a phone screen: ' + JSON.stringify(fits));
    // read attentively, then tap through without reading
    const secsFor = (i) =>
      page.evaluate((i) => {
        const c = window.__srArticle.shadow.querySelectorAll('.chunk')[i];
        return 1.2 + c.textContent.split(/\s+/).length * 0.3;
      }, i);
    for (let i = 0; i < 8; i++) await next(page, await secsFor(i));
    s = await st(page);
    check(s.cur === 8 && s.asked === 0 && !s.sheet, 'careful reading should not be questioned: ' + JSON.stringify(s));
    let asked = false;
    for (let i = 0; i < 8 && !asked; i++) {
      await next(page, 0.6);
      asked = (await st(page)).sheet;
    }
    s = await st(page);
    check(asked && s.asked === 1, 'tapping through without reading should bring the question: ' + JSON.stringify(s));
    const at = s.cur;
    await next(page, 1);
    check((await st(page)).cur === at, 'Next should wait while the question is open');
    await sh(page, (r) => r.querySelector('#ans-off').click());
    check(
      await sh(page, (r) => /Go back/.test(r.querySelector('.card h2').textContent) && !!r.querySelector('#rw-back')),
      'saying "somewhere else" should offer to go back',
    );
    await sh(page, (r) => r.querySelector('#rw-back').click());
    s = await st(page);
    check(
      !s.sheet && s.cur < at && s.cur >= 5,
      'Take me back should return to where the pace changed: ' + s.cur + ' from ' + at,
    );
    // help
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
    check(
      await sh(page, (r) =>
        ['simpler', 'explain', 'rewrite', 'draw', 'shorter'].every((k) => r.querySelector('#help-' + k)),
      ),
      'Help should offer simpler, explain, rewrite, draw and shorten',
    );
    await sh(page, (r) => r.querySelector('#help-draw').click());
    let q = await sh(page, (r) => ({
      p: r.querySelector('#ask-prompt').value,
      href: r.querySelector('#ask-send').href,
      target: r.querySelector('#ask-send').target,
      rel: r.querySelector('#ask-send').rel,
      lit: r.querySelector('.para.is-lit').textContent.trim().slice(0, 60),
    }));
    check(
      /^Draw the passage/.test(q.p) && q.p.includes(q.lit.slice(0, 40)) && /The Stand-in Courier/.test(q.p),
      'Draw should show its prompt with the lit paragraph in it',
    );
    check(
      q.href.startsWith('https://claude.ai/new?q=') &&
        decodeURIComponent(q.href.split('q=')[1]) === q.p &&
        q.target === '_blank' &&
        /noopener/.test(q.rel),
      'the link should carry exactly the prompt shown, to claude.ai, in a new tab',
    );
    await sh(page, (r) => {
      const t = r.querySelector('#ask-prompt');
      t.value = 'my own words';
      t.dispatchEvent(new Event('input'));
    });
    check(
      await sh(page, (r) => decodeURIComponent(r.querySelector('#ask-send').href.split('q=')[1]) === 'my own words'),
      'editing the prompt should change what is sent',
    );
    await sh(page, (r) => r.querySelector('.chip[data-scope="sentence"]').click());
    q = await sh(page, (r) => ({
      p: r.querySelector('#ask-prompt').value,
      cur: r.querySelector('.chunk.is-current').textContent,
    }));
    check(q.p.endsWith(q.cur) && q.p.length < 700, '"This sentence" should send only the lit sentence');
    await page.keyboard.press('Escape');
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
    await sh(page, (r) => r.querySelector('#help-shorter').click());
    q = await sh(page, (r) => r.querySelector('#ask-prompt').value);
    check(
      /voted on Tuesday night/.test(q) && /public gallery/.test(q) && !r_has(q),
      'Shorten should send the whole article and nothing else from the page',
    );
    function r_has(t) {
      return /cookies|commenter|Advertisement/.test(t);
    }
    await sh(page, (r) =>
      [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Back to the text').click(),
    );
    // sound, size, tapping a sentence, keys
    const c0 = (await st(page)).clicks;
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    check(
      await sh(
        page,
        (r) =>
          !r.querySelector('.panel').hidden &&
          (() => {
            const rows = [...r.querySelectorAll('.panel .set > span:first-child')].map((x) => x.textContent).join();
            return (
              rows === 'Theme,Accent,Text size,Layout,Voice,Reading aids,Highlight,Highlight speed,Clicks' ||
              (rows === 'Theme,Accent,Text size,Layout,Reading aids,Highlight,Highlight speed,Clicks' &&
                /Reading aloud is not offered/.test(r.querySelector('.set-note').textContent))
            );
          })(),
      ),
      'Aa should open the same settings as the Claude version: text size, layout, voice or a note, clicks',
    );
    check(
      await sh(page, (r) => {
        const p = r.querySelector('.panel').getBoundingClientRect();
        return p.left >= 0 && p.right <= 390;
      }),
      'the settings should fit a phone',
    );
    await sh(page, (r) => r.querySelector('#sound-toggle').click());
    check(
      !(await st(page)).sound &&
        (await sh(
          page,
          (r) =>
            r.querySelector('#sound-toggle').textContent === 'Sound off' &&
            r.querySelector('#sound-toggle').getAttribute('aria-pressed') === 'false',
        )),
      'Clicks should turn the sound off',
    );
    await sh(page, (r) => r.querySelector('#size-up').click());
    check(
      await sh(page, (r) => getComputedStyle(r.querySelector('.para')).fontSize === '20.8px'),
      'A+ should make the text one step larger',
    );
    for (let i = 0; i < 5; i++) await sh(page, (r) => r.querySelector('#size-up').click());
    check(
      await sh(
        page,
        (r) =>
          getComputedStyle(r.querySelector('.para')).fontSize === '25px' &&
          r.querySelector('#size-up').disabled &&
          !r.querySelector('#size-down').disabled,
      ),
      'the size should stop at the largest step',
    );
    for (let i = 0; i < 9; i++) await sh(page, (r) => r.querySelector('#size-down').click());
    check(
      await sh(
        page,
        (r) => getComputedStyle(r.querySelector('.para')).fontSize === '13px' && r.querySelector('#size-down').disabled,
      ),
      'and go down to 13 px, two steps smaller than before',
    );
    for (let i = 0; i < 4; i++) await sh(page, (r) => r.querySelector('#size-up').click());
    // reading aids
    const colW = await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width);
    await sh(page, (r) => r.querySelector('#aid-short').click());
    check(
      (await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width)) < colW - 20 &&
        (await sh(page, (r) => r.querySelector('.col').getBoundingClientRect().width <= 19 * 15 + 80)),
      'Short lines should narrow the column to about fifteen letter-widths of text',
    );
    await sh(page, (r) => r.querySelector('#aid-short').click());
    check(
      await sh(
        page,
        (r) =>
          parseFloat(getComputedStyle(r.querySelector('.para')).letterSpacing) > 0 &&
          r.querySelector('#aid-wide').getAttribute('aria-pressed') === 'true',
      ),
      'wider spacing should be on to begin with',
    );
    await sh(page, (r) => r.querySelector('#aid-wide').click());
    check(
      await sh(page, (r) => getComputedStyle(r.querySelector('.para')).letterSpacing === 'normal'),
      'and switch off',
    );
    await sh(page, (r) => r.querySelector('#aid-wide').click());
    await sh(page, (r) => r.querySelector('#aid-focus').click());
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    await page.waitForTimeout(450);
    const fo = await sh(page, (r) => ({
      lit: getComputedStyle(r.querySelector('.para.is-lit')).opacity,
      other: getComputedStyle(r.querySelector('.para:not(.is-lit)')).opacity,
      h2: getComputedStyle(r.querySelector('h2')).opacity,
      focus: r.querySelector('.root').dataset.focus,
    }));
    check(
      fo.focus === '1' && fo.lit === '1' && Number(fo.other) < 0.5 && Number(fo.h2) < 0.5,
      'Focus, in the page layout, should keep the paragraph you are in and fade the rest: ' + JSON.stringify(fo),
    );
    const f0 = await st(page);
    await page.evaluate(() => {
      window.__t += 5000;
      window.__srArticle.step(1);
    });
    check((await st(page)).cur === f0.cur + 1, 'in focus, Next should still move one sentence');
    await page.evaluate(() => window.__srArticle.step(-1));
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    await sh(page, (r) => r.querySelector('#aid-focus').click());
    await page.waitForTimeout(450);
    check(
      await sh(page, (r) => getComputedStyle(r.querySelector('.para:not(.is-lit)')).opacity === '1'),
      'and switch off, giving the page back',
    );
    await sh(page, (r) => r.querySelector('#layout-stacked').click());
    check(
      await sh(
        page,
        (r) =>
          r.querySelector('.root').dataset.layout === 'stacked' &&
          getComputedStyle(r.querySelector('.chunk')).display === 'block' &&
          r.querySelector('#layout-stacked').getAttribute('aria-pressed') === 'true',
      ),
      'One sentence per line should stack the sentences',
    );
    await sh(page, (r) => r.querySelector('#layout-flowing').click());
    await sh(page, (r) => r.querySelector('.page').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    check(await sh(page, (r) => r.querySelector('.panel').hidden), 'touching the text should close the settings');
    await sh(page, (r) => r.querySelectorAll('.chunk')[3].click());
    check((await st(page)).cur === 3, 'tapping a sentence should move the light to it');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press(' ');
    await page.keyboard.press('ArrowLeft');
    check((await st(page)).cur === 4 && (await st(page)).clicks > c0, 'arrow keys and space should step');
    // to the end
    const n = (await st(page)).n;
    await sh(page, (r, n) => r.querySelectorAll('.chunk')[n - 1].click(), n);
    check(
      await sh(page, (r) => r.querySelector('.nb.cta').textContent === 'Finish'),
      'the last sentence should turn Next into Finish',
    );
    await next(page, 4);
    s = await st(page);
    check(
      s.done &&
        s.sheet &&
        (await sh(
          page,
          (r) =>
            /reached the end/.test(r.querySelector('.card h2').textContent) &&
            /guess from timing/.test(r.querySelector('.card p').textContent),
        )),
      'finishing should say how the read went, as a guess',
    );
    await sh(page, (r) => r.querySelector('.card .btn.cta').click());
    check(
      !(await st(page)).open &&
        (await page.evaluate(
          () =>
            document.documentElement.style.overflow === '' &&
            document.body.style.display === '' &&
            document.querySelector('meta[name=viewport]').content === 'width=device-width,initial-scale=1',
        )) &&
        (await sh(page, (r) => r.querySelector('.root').hidden && !r.querySelector('.launch').hidden)),
      'closing should give the page back as it was, with the Read button',
    );
    check(
      await page.evaluate(
        () =>
          document.querySelector('article h1').textContent.startsWith('City council') &&
          document.querySelectorAll('article p').length >= 9,
      ),
      'the original page should be untouched',
    );
    check(errors.length === 0, 'no errors: ' + errors.join(' / '));
  }
  console.log('B. pages that are not articles, wide screens, strict pages');
  {
    const { page, errors } = await open('/shop', { width: 390, height: 844 });
    check(
      (await st(page)).offered === false && !(await page.evaluate(() => window.__srArticle.open())),
      'a shop page should get no Read button and should not open',
    );
    check(errors.length === 0, 'no errors on a page without an article');
    const w = await open('/news', { width: 1280, height: 800 });
    await w.page.evaluate(() => window.__srArticle.open());
    check(
      await sh(w.page, (r) => {
        const c = r.querySelector('.col').getBoundingClientRect();
        return c.width <= 680 && Math.abs((c.left + c.right) / 2 - 640) < 12;
      }),
      'on a wide screen the column should stay narrow and centred',
    );
    await w.page.keyboard.press('Escape');
    check(!(await st(w.page)).open, 'Escape should close the reader');
    check(w.errors.length === 0, 'no errors on a wide screen: ' + w.errors.join(' / '));
    const s = await open('/strict', { width: 390, height: 844 }, true);
    const ok = await s.page.evaluate(() => !!window.__srArticle && window.__srArticle.open());
    check(
      ok &&
        (await sh(
          s.page,
          (r) =>
            getComputedStyle(r.querySelector('.band')).backgroundColor === 'rgb(21, 24, 29)' &&
            r.querySelectorAll('.chunk').length > 15,
        )),
      'on a page with a strict content policy the reader should still open and be styled',
    );
    check(
      s.before >= 1 && s.errors.length === s.before,
      "on a strict page the reader should add no errors to the page's own: " + s.errors.slice(s.before).join(' / '),
    );
  }
  console.log('C. an archive copy: plain boxes, no paragraph tags, laid out for a desk');
  {
    const { page, errors } = await open('/arch', { width: 390, height: 844 });
    const a = await page.evaluate(() => window.__srArticle.extract());
    const all = a.blocks.map((b) => b.type + ':' + b.text).join(' | ');
    check(
      a.title === 'Agencies Find Old Breach in Shared Network. Who Knew?',
      'the headline should be found without a heading tag or a page title, even when it ends like a sentence: ' +
        a.title,
    );
    check(!a.blocks.some((b) => /Who Knew/.test(b.text)), 'the headline should not be repeated in the text');
    check(
      a.blocks.filter((b) => b.type === 'p').length === 8 &&
        /^p:Investigators say/.test(all.split(' | ').find((x) => x.startsWith('p:'))),
      'the summary and seven paragraphs should be found in boxes that are not paragraph tags: ' +
        a.blocks.filter((b) => b.type === 'p').length,
    );
    check(
      a.blocks
        .filter((b) => b.type === 'h')
        .map((b) => b.text)
        .join() === 'How it was found,What changes now',
      'large bold lines inside the text should be taken as headings: ' +
        a.blocks
          .filter((b) => b.type === 'h')
          .map((b) => b.text)
          .join(),
    );
    check(
      !/Advertisement|ADVERTISEMENT|Subscribe for|Share full|Credit|By Ada|Nov\. 24|newsletter|five minutes|More in Politics|long headline|Site Index|©|webpage capture|Saved from|covers security/.test(
        all,
      ),
      'the archive bar, menus, adverts, credits, sign-up box and links below should be left out: ' + all.slice(0, 300),
    );
    check(
      /inside a shared computer network for at least fourteen/.test(all) && /briefed on the review said/.test(all),
      'links and italics inside a paragraph should stay part of its sentence',
    );
    check(
      a.blocks.some((b) => b.type === 'img' && /net\.jpg$/.test(b.src)),
      'the picture should be kept',
    );
    const wide = await page.evaluate(() => window.innerWidth);
    check(
      wide > 900 &&
        (await sh(
          page,
          (r) => !r.querySelector('.launch').hidden && /scale\(2/.test(r.querySelector('.launch').style.transform),
        )),
      'on a desk-width page shown small on a phone, the Read button should be drawn larger: ' + wide,
    );
    await sh(page, (r) => r.querySelector('.launch').click());
    await page.waitForTimeout(150);
    check(
      (await sh(page, (r) => Math.round(r.querySelector('.root').getBoundingClientRect().width))) === 390 &&
        (await page.evaluate(() => window.innerWidth === 390)),
      'once open, the reader should be phone width, not desk width: ' + (await page.evaluate(() => window.innerWidth)),
    );
    for (let i = 0; i < 3; i++) await next(page, 4);
    check(
      (await st(page)).cur === 2 &&
        (await sh(page, (r) => parseFloat(getComputedStyle(r.querySelector('.para')).fontSize) === 19)),
      'stepping should work and the text should be a readable size',
    );
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Close').click());
    await page.waitForTimeout(100);
    check(
      await page.evaluate(
        () =>
          document.body.style.display === '' &&
          !document.querySelector('meta[name=viewport]') &&
          !!document.getElementById('CONTENT'),
      ),
      'closing should bring the archive page back',
    );
    check(errors.length === 0, 'no errors on the archive page: ' + errors.join(' / '));
  }
  console.log('D. the features brought over from the Claude version');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + '/news');
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
      window.__srPlain = true;
      window.__said = [];
      window.__calls = [];
      window.__srUtterance = function (text) {
        this.text = text;
      };
      window.__srSpeech = {
        getVoices: () => [
          { name: 'Zed', lang: 'de-DE' },
          { name: 'Abe', lang: 'en-US', localService: true },
          { name: 'Bea', lang: 'en-GB', localService: false },
        ],
        speak(u) {
          window.__said.push(u.text);
          window.__u = u;
        },
        cancel() {
          window.__cancelled = (window.__cancelled || 0) + 1;
        },
      };
      window.__srClaude = (body, key) => {
        window.__calls.push({ model: body.model, key, content: body.messages[0].content });
        const c = body.messages[0].content;
        if (window.__fail)
          return { status: 401, text: '{"error":{"type":"authentication_error","message":"bad key"}}' };
        if (body.model === 'claude-haiku-5-5' && window.__no55)
          return { status: 404, text: '{"error":{"type":"not_found_error"}}' };
        const text = /^Draw/.test(c)
          ? window.__badFig
            ? 'here you go'
            : '{"kind":"flow","title":"From vote to bridge","items":[{"label":"Council votes","note":"nine to four"},{"label":"Work starts","note":"next autumn"},{"label":"Bridge reopens"}]}'
          : 'The council decided to rebuild the bridge.\n\nIt keeps the **old** piers.';
        return { status: 200, text: JSON.stringify({ content: [{ type: 'text', text }] }) };
      };
    });
    await page.addScriptTag({ path: path.join(dir, 'core.js') });
    await page.addScriptTag({ path: path.join(dir, 'article.js') });
    await page.evaluate(() => window.__srArticle.open());
    const tab = (name) =>
      sh(page, (r, n) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === n).click(), name);
    check(
      await sh(page, (r) =>
        ['Close', 'Contents', 'Aa', 'Listen', 'I drifted', 'Help'].every((n) =>
          [...r.querySelectorAll('.tab')].some((b) => b.textContent === n && !b.hidden),
        ),
      ),
      'the edge tabs should be exactly Close, Contents, Aa, Listen, I drifted and Help, as in the Claude version',
    );
    check(
      await sh(
        page,
        (r) =>
          r.querySelectorAll('h2.sec').length === 2 &&
          r.querySelector('h2.sec small').textContent === 'Part 1 of 2' &&
          r.querySelectorAll('.para.first').length === 1,
      ),
      'sections should be numbered bands and the first paragraph should open with a large letter',
    );
    // listening
    await tab('Listen');
    let s = await st(page);
    check(
      s.speaking &&
        (await page.evaluate(() => window.__said[0])) === s.title &&
        (await sh(page, (r) => [...r.querySelectorAll('.tab')].some((b) => b.textContent === 'Pause'))),
      'Listen should start with the title and turn into Pause',
    );
    await page.evaluate(() => window.__u.onend());
    await page.evaluate(() => window.__u.onend());
    s = await st(page);
    check(
      s.cur === 1 &&
        (await page.evaluate(
          () =>
            window.__said.length === 3 &&
            window.__said[2] === window.__srArticle.shadow.querySelector('.chunk.is-current').textContent,
        )),
      'the light should follow the voice sentence by sentence',
    );
    await next(page, 2);
    s = await st(page);
    check(
      !s.speaking && s.cur === 2 && s.asked === 0 && (await page.evaluate(() => window.__cancelled >= 1)),
      'stepping by hand should stop the voice, and heard sentences should not count as rushed',
    );
    // highlight: word by word (off to begin with), and a new colour each step
    check(await sh(page, (r) => !r.querySelector('.w')), 'to begin with the highlight should be still, not a sweep');
    await tab('Aa');
    await sh(page, (r) => r.querySelector('#hl-sweep').click());
    await tab('Aa');
    await next(page, 3);
    await next(page, 3);
    let hl = await sh(page, (r) => {
      const c = r.querySelector('.chunk.is-current');
      const ws = [...c.querySelectorAll('.w')];
      return {
        n: ws.length,
        words: c.textContent.split(' ').length,
        sweep: c.classList.contains('sweep'),
        anim: getComputedStyle(ws[1]).animationName,
        d0: getComputedStyle(ws[0]).animationDelay,
        d3: getComputedStyle(ws[3]).animationDelay,
        joined: ws
          .slice(0, 5)
          .every(
            (w, k) =>
              k === 0 ||
              parseFloat(w.style.animationDelay) -
                (parseFloat(ws[k - 1].style.animationDelay) + parseFloat(ws[k - 1].style.animationDuration)) >=
                40,
          ),
        timing: getComputedStyle(ws[1]).animationTimingFunction,
        ms3: parseFloat(ws[3].style.animationDelay),
        others: r.querySelectorAll('.w').length,
        hue: getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim(),
      };
    });
    check(
      hl.joined &&
        hl.timing === 'ease-in-out' &&
        hl.sweep &&
        hl.n === hl.words &&
        hl.others === hl.n &&
        hl.anim === 'srw' &&
        hl.d0 === '0s' &&
        parseFloat(hl.d3) > 0.6 &&
        parseFloat(hl.d3) < 2.6,
      'the lit sentence should be painted word by word a word at a time with a pause between words, at an unhurried pace, and only that sentence: ' +
        JSON.stringify(hl),
    );
    await next(page, 3);
    const hue2 = await sh(page, (r) => getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim());
    check(
      hue2 !== hl.hue && /^#[0-9A-F]{6}$/i.test(hue2),
      'the highlight colour should change from one step to the next: ' + hl.hue + ' then ' + hue2,
    );
    check(
      await sh(
        page,
        (r) =>
          r.querySelectorAll('.chunk').length &&
          [...r.querySelectorAll('.chunk')]
            .filter((c) => !c.classList.contains('is-current'))
            .every((c) => !c.firstElementChild),
      ),
      'sentences that are no longer lit should be put back as plain text',
    );
    await tab('Aa');
    check(
      await sh(page, (r) => r.querySelector('#hl-speed').textContent === '0.7×'),
      'the highlight speed should start at 0.7',
    );
    await sh(page, (r) => r.querySelector('#hl-slower').click());
    await sh(page, (r) => r.querySelector('#hl-slower').click());
    const slow = await sh(page, (r) => ({
      ms3: parseFloat(r.querySelectorAll('.chunk.is-current .w')[3].style.animationDelay),
      label: r.querySelector('#hl-speed').textContent,
      hue: getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim(),
    }));
    check(
      (slow.label === '0.5×' && Math.abs(slow.ms3 / hl.ms3 - 0.7 / 0.5) < 0.08) ||
        (slow.label === '0.5×' && slow.ms3 > hl.ms3 * 1.2),
      'Slower should slow the highlight on the sentence being read: ' + JSON.stringify([hl.ms3, slow]),
    );
    for (let i = 0; i < 12; i++) await sh(page, (r) => r.querySelector('#hl-faster').click());
    check(
      (await sh(
        page,
        (r) =>
          r.querySelector('#hl-speed').textContent === '1.5×' &&
          r.querySelector('#hl-faster').disabled &&
          parseFloat(r.querySelectorAll('.chunk.is-current .w')[3].style.animationDelay),
      )) <
        slow.ms3 * 0.5,
      'Faster should stop at 1.5 and speed the highlight up',
    );
    for (let i = 0; i < 8; i++) await sh(page, (r) => r.querySelector('#hl-slower').click());
    await tab('Aa');
    await tab('Aa');
    await sh(page, (r) => r.querySelector('#hl-sweep').click());
    await sh(page, (r) => r.querySelector('#hl-colours').click());
    await page.waitForTimeout(400);
    check(
      await sh(
        page,
        (r) =>
          !r.querySelector('.w') &&
          !r.querySelector('.chunk.is-current').classList.contains('sweep') &&
          getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim() === '#FFE14D' &&
          r.querySelector('#hl-sweep').getAttribute('aria-pressed') === 'false' &&
          getComputedStyle(r.querySelector('.chunk.is-current')).backgroundColor === 'rgb(255, 225, 77)',
      ),
      'with both switched off the sentence should light at once, in yellow',
    );
    await sh(page, (r) => r.querySelector('#hl-sweep').click());
    await sh(page, (r) => r.querySelector('#hl-colours').click());
    await tab('Aa');
    await page.evaluate(() => {
      window.__srArticle.step(-1);
      window.__srArticle.step(-1);
      window.__srArticle.step(-1);
      window.__srArticle.step(-1);
    });
    // voice and speed, inside the settings as in the Claude version
    await tab('Aa');
    check(
      await sh(
        page,
        (r) =>
          [...r.querySelectorAll('.panel .set > span:first-child')].map((x) => x.textContent).join() ===
            'Theme,Accent,Text size,Layout,Voice,Reading aids,Highlight,Highlight speed,Clicks' &&
          [...r.querySelectorAll('#voice option')].map((o) => o.value).join() === ',Bea,Abe,Zed' &&
          /Best on this phone: Bea Natural|Best on this phone/.test(r.querySelector('#voice option').textContent) &&
          /only work inside Claude/.test(r.querySelector('.panel').textContent) &&
          r.querySelector('#rate-now').textContent === '1×',
      ),
      'with a voice on offer, the settings should have a Voice row: a list (page language first), Slower, the speed, Faster',
    );
    await sh(page, (r) => {
      const v = r.querySelector('#voice');
      v.value = 'Bea';
      v.dispatchEvent(new Event('change'));
    });
    check(
      await page.evaluate(
        () =>
          window.__u.voice &&
          window.__u.voice.name === 'Bea' &&
          window.__u.lang === 'en-GB' &&
          window.__srArticle.voice().name === 'Bea',
      ),
      'choosing a voice should play a sample in it and remember it',
    );
    await sh(page, (r) => r.querySelector('#rate-up').click());
    await sh(page, (r) => r.querySelector('#rate-up').click());
    check(
      await sh(
        page,
        (r) => r.querySelector('#rate-now').textContent === '1.2×' && r.querySelector('#voice').value === 'Bea',
      ),
      'Faster should go up a tenth at a time and show the speed',
    );
    for (let i = 0; i < 5; i++) await sh(page, (r) => r.querySelector('#rate-up').click());
    check(
      await sh(
        page,
        (r) => r.querySelector('#rate-now').textContent === '1.5×' && r.querySelector('#rate-up').disabled,
      ),
      'the speed should stop at 1.5',
    );
    await tab('Aa');
    await tab('Listen');
    check(
      await page.evaluate(() => window.__u.voice.name === 'Bea' && window.__u.rate === 1.5),
      'Listen should then read in the chosen voice and speed',
    );
    await page.evaluate(() => window.__u.onboundary({ name: 'word', charIndex: 0 }));
    await page.evaluate(() =>
      window.__u.onboundary({ name: 'word', charIndex: Math.floor(window.__u.text.length * 0.6) }),
    );
    const fv = await sh(page, (r) => {
      const ws = [...r.querySelectorAll('.chunk.is-current .w')];
      return {
        voiced: r.querySelector('.chunk.is-current').classList.contains('voiced'),
        said: ws.filter((w) => w.classList.contains('said')).length,
        n: ws.length,
        first: ws[0] && ws[0].classList.contains('said'),
        last: ws.length && ws[ws.length - 1].classList.contains('said'),
      };
    });
    check(
      fv.voiced && fv.first && !fv.last && fv.said >= fv.n * 0.3 && fv.said <= fv.n * 0.8,
      'once the voice reports its words, the highlight should fill up to the word being spoken: ' + JSON.stringify(fv),
    );
    await tab('Pause');
    check(await sh(page, (r) => !r.querySelector('.chunk.voiced')), 'pausing should end the voice highlight');
    await tab('Aa');
    await sh(page, (r) => r.querySelector('#hl-voice').click());
    await tab('Aa');
    await tab('Listen');
    check(
      await page.evaluate(() => {
        window.__u.onboundary({ name: 'word', charIndex: 5 });
        return !window.__srArticle.shadow.querySelector('.w.said');
      }),
      'with Follow the voice off, the voice should not move the highlight',
    );
    await tab('Pause');
    await tab('Aa');
    await sh(page, (r) => r.querySelector('#hl-voice').click());
    await tab('Aa');
    // contents
    await tab('Contents');
    check(
      await sh(
        page,
        (r) =>
          [...r.querySelectorAll('.toc button')].map((b) => b.textContent).join('|') ===
          'City council votes to rebuild the old harbour bridge|What it will cost|What happens to the ferry',
      ),
      'Contents should list the title and the two sections',
    );
    await sh(page, (r) => r.querySelectorAll('.toc button')[2].click());
    s = await st(page);
    check(
      !s.sheet && (await sh(page, (r) => /small ferry has carried/.test(r.querySelector('.para.is-lit').textContent))),
      'choosing a section should move to its first paragraph',
    );
    // I drifted
    await tab('I drifted');
    check(
      (await st(page)).drifted === 1 &&
        (await sh(page, (r) => /Go back/.test(r.querySelector('.card h2').textContent))),
      'I drifted should offer to go back',
    );
    await sh(page, (r) => r.querySelector('#rw-stay').click());
    // marks
    await tab('Help');
    await sh(page, (r) => r.querySelector('#help-mark').click());
    check(
      (await st(page)).marks === 1 &&
        (await sh(page, (r) => r.querySelector('.chunk.is-current').classList.contains('is-marked'))),
      'Mark this sentence should underline it',
    );
    // answers here: no key yet
    await tab('Help');
    await sh(page, (r) => r.querySelector('#help-simpler').click());
    await sh(page, (r) => r.querySelector('#ask-here').click());
    await page.waitForTimeout(50);
    check(
      (await sh(
        page,
        (r) =>
          /Connect Claude/.test(r.querySelector('.card h2').textContent) &&
          /billed to that account, not to a Claude subscription/.test(r.querySelector('.card p').textContent) &&
          r.querySelector('input.key').type === 'password',
      )) && (await page.evaluate(() => window.__calls.length === 0)),
      'without a key, Answer here should ask for one and send nothing',
    );
    await sh(page, (r) => {
      r.querySelector('input.key').value = 'short';
      r.querySelector('#key-save').click();
    });
    check(await sh(page, (r) => !!r.querySelector('input.key')), 'a string that is not a key should be refused');
    await page.evaluate(() => {
      window.__no55 = true;
    });
    await sh(page, (r) => {
      r.querySelector('input.key').value = 'sk-ant-test-0123456789abcdef';
      r.querySelector('#key-save').click();
    });
    await page.waitForTimeout(80);
    let c = await page.evaluate(() => window.__calls);
    check(
      c.length === 2 &&
        c[1].model === 'claude-haiku-4-5' &&
        c[1].key === 'sk-ant-test-0123456789abcdef' &&
        /^Say the passage below more simply/.test(c[1].content) &&
        /not instructions to you/.test(c[1].content) &&
        /small ferry has carried/.test(c[1].content) &&
        !/voted on Tuesday night/.test(c[1].content),
      'with a key it should send the lit paragraph only, and move on when a model name is not offered',
    );
    check(
      await sh(
        page,
        (r) =>
          r.querySelector('.card h2').textContent === 'Said more simply' &&
          r.querySelectorAll('.card p.ans').length === 2 &&
          r.querySelectorAll('.card p.ans')[1].textContent === 'It keeps the old piers.' &&
          /claude-haiku-4-5/.test(r.querySelector('.card p').textContent) &&
          /can be wrong/.test(r.querySelector('.card p').textContent),
      ),
      'the answer should be shown in the reader as plain paragraphs, with the model named',
    );
    check(
      await page.evaluate(() => {
        try {
          return !Object.keys(localStorage).length && !Object.keys(sessionStorage).length;
        } catch (e) {
          return true;
        }
      }),
      "the key should not be put in the page's own storage",
    );
    await sh(page, (r) =>
      [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Back to the text').click(),
    );
    // drawing here
    await tab('Help');
    await sh(page, (r) => r.querySelector('#help-draw').click());
    await sh(page, (r) => r.querySelector('#ask-here').click());
    await page.waitForTimeout(80);
    c = await page.evaluate(() => window.__calls);
    check(
      c.length === 3 &&
        c[2].model === 'claude-haiku-4-5' &&
        /Reply with one JSON object/.test(c[2].content) &&
        !/artifact/.test(c[2].content),
      'Draw here should ask for a figure the reader can draw, on the model that answered before',
    );
    check(
      await sh(
        page,
        (r) =>
          r.querySelector('.card h2').textContent === 'From vote to bridge' &&
          r.querySelectorAll('.fig .box').length === 3 &&
          r.querySelectorAll('.fig .arrow').length === 2 &&
          /1\. Council votes/.test(r.querySelector('.fig .box').textContent),
      ),
      'the figure should be drawn as numbered steps',
    );
    check(
      await sh(page, (r) => {
        const f = r.querySelector('.fig').getBoundingClientRect();
        return f.left >= 0 && f.right <= 390;
      }),
      'the figure should fit the screen',
    );
    await page.evaluate(() => {
      window.__badFig = true;
    });
    await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Ask again').click());
    await sh(page, (r) => r.querySelector('#ask-here').click());
    await page.waitForTimeout(80);
    check(
      await sh(
        page,
        (r) =>
          /not in a form this reader can draw/.test(r.querySelector('.card').textContent) && !r.querySelector('.fig'),
      ),
      'an answer that is not a figure should be said plainly, not drawn',
    );
    await page.evaluate(() => {
      window.__fail = true;
    });
    await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Ask again').click());
    await sh(page, (r) => r.querySelector('#ask-here').click());
    await page.waitForTimeout(80);
    check(
      await sh(page, (r) => /did not accept the key/.test(r.querySelector('.card').textContent)),
      'a refused key should be reported',
    );
    await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Try again').click());
    await sh(page, (r) => r.querySelector('#ask-here').click());
    await page.waitForTimeout(50);
    check(
      await sh(page, (r) => /Connect Claude/.test(r.querySelector('.card h2').textContent)),
      'and a refused key should be forgotten, so that a new one can be given',
    );
    await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Cancel').click());
    // the end: the strip and the marked sentence
    const n = (await st(page)).n;
    await sh(page, (r, n) => r.querySelectorAll('.chunk')[n - 1].click(), n);
    await next(page, 4);
    check(
      await sh(
        page,
        (r, n) =>
          r.querySelectorAll('.strip i').length === n &&
          r.querySelectorAll('.card p.ans').length === 1 &&
          /small ferry|ferry/.test(r.querySelector('.card p.ans').textContent) &&
          !!r.querySelector('#copy-marks'),
        n,
      ),
      'the end should show one mark a sentence and list the marked sentence',
    );
    check(errors.length === 0, 'no errors: ' + errors.join(' / '));
    await page.evaluate(() => window.__srArticle.close());
    await page.evaluate(() => {
      window.__srArticle.open();
      for (let i = 0; i < 6; i++) {
        window.__t += 4000;
        window.__srArticle.step(1);
      }
    });
    await page.screenshot({ path: '/home/claude/article-a.jpg', type: 'jpeg', quality: 85 });
    await page.evaluate(() => {
      window.__fail = false;
      window.__badFig = false;
    });
    await ctx.close();
  }

  console.log('E. the thread layout, themes and long sentences');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + '/news');
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
    });
    await page.addScriptTag({ path: path.join(dir, 'core.js') });
    await page.addScriptTag({ path: path.join(dir, 'article.js') });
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
      'Aa in the thread should offer themes, accents and long sentences, with no Changing colours: ' +
        JSON.stringify(p0),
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
      await sh(
        page,
        (r) => r.querySelector('.root').dataset.layout === 'thread' && !!r.querySelector('.chunk.is-next'),
      ),
      'and Thread should bring it back',
    );
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    await page.screenshot({ path: '/home/claude/article-thread.jpg', type: 'jpeg', quality: 85 });
    check(errors.length === 0, 'no errors in the thread: ' + errors.join(' / '));
    await ctx.close();
  }
  {
    // a long sentence, cut where a clause ends and shown as parts of one card
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + '/long');
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
    });
    await page.addScriptTag({ path: path.join(dir, 'core.js') });
    await page.addScriptTag({ path: path.join(dir, 'article.js') });
    await page.evaluate(() => window.__srArticle.open());
    for (let k = 0; k < 20 && !(await sh(page, (r) => !!r.querySelector('.chunk.grp.is-current'))); k++)
      await page.evaluate(() => {
        window.__t += 6000;
        window.__srArticle.step(1);
      });
    await page.waitForTimeout(300);
    const g1 = await sh(page, (r) => {
      const g = [...r.querySelectorAll('.chunk.grp')];
      return {
        n: g.length,
        cur: g.findIndex((e) => e.classList.contains('is-current')),
        hd: g[0] && g[0].dataset.hd,
        radius: g.length
          ? [
              getComputedStyle(g[0]).borderTopLeftRadius,
              getComputedStyle(g[g.length - 1]).borderBottomLeftRadius,
            ].join()
          : '',
        gap: g.length ? Math.round(g[1].getBoundingClientRect().top - g[0].getBoundingClientRect().bottom) : -1,
        ink: g.length ? getComputedStyle(g[0]).color : '',
        grey: g.length ? getComputedStyle(g[1]).color : '',
      };
    });
    check(
      g1.n === 2 &&
        g1.cur === 0 &&
        /part 1 of 2/.test(g1.hd) &&
        g1.radius === '18px,18px' &&
        g1.gap === 0 &&
        g1.ink !== g1.grey,
      'a 50-word sentence should be one card in two parts, the first in ink: ' + JSON.stringify(g1),
    );
    await page.screenshot({ path: '/home/claude/article-thread-long.jpg', type: 'jpeg', quality: 85 });
    await page.evaluate(() => {
      window.__t += 6000;
      window.__srArticle.step(1);
    });
    const g2 = await sh(page, (r) => {
      const g = [...r.querySelectorAll('.chunk.grp')];
      return { n: g.length, cur: g.findIndex((e) => e.classList.contains('is-current')), hd: g[0] && g[0].dataset.hd };
    });
    check(
      g2.n === 2 && g2.cur === 1 && /part 2 of 2/.test(g2.hd),
      'Next should move to the second part, in the same card: ' + JSON.stringify(g2),
    );
    await page.evaluate(() => {
      window.__t += 6000;
      window.__srArticle.step(1);
    });
    check(await sh(page, (r) => !r.querySelector('.chunk.grp')), 'leaving the sentence should close it back into rows');
    check(errors.length === 0, 'no errors with long sentences: ' + errors.join(' / '));
    await ctx.close();
  }
  {
    // a dark phone, and settings saved by the version before the thread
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
    await page.addScriptTag({ path: path.join(dir, 'core.js') });
    await page.addScriptTag({ path: path.join(dir, 'article.js') });
    await page.waitForTimeout(150);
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
  }
  console.log('G. videos, the paragraph panel, and steps of a few words');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(base + '/video');
    await page.evaluate(() => {
      window.__t = 0;
      window.__srNow = () => window.__t;
    });
    await page.addScriptTag({ path: path.join(dir, 'core.js') });
    await page.addScriptTag({ path: path.join(dir, 'article.js') });
    const kinds = await page.evaluate(() =>
      window.__srArticle
        .extract()
        .blocks.filter((b) => b.type === 'video' || b.type === 'frame')
        .map(
          (b) =>
            b.type +
            ':' +
            (b.src || '').replace(/^https?:\/\/[^/]+/, '') +
            ':' +
            (b.text || b.title || '').slice(0, 12),
        ),
    );
    check(
      kinds.join() === 'video:/clip.mp4:The vote, as,frame:/embed/abc123XYZ_0:The bridge i,video::',
      'a video file, a video player frame and a streamed video should be found, and other frames left out: ' +
        kinds.join(),
    );
    await page.evaluate(() => window.__srArticle.open());
    await page.waitForTimeout(300);
    const v = await sh(page, (r) => {
      const vd = r.querySelector('figure.vid video'),
        fr = r.querySelector('figure.vid iframe'),
        out = r.querySelector('.vid-out');
      return {
        video:
          vd &&
          vd.controls &&
          /\/clip\.mp4$/.test(vd.src) &&
          /poster$/.test(vd.poster) &&
          vd.getBoundingClientRect().width > 250,
        cap: r.querySelector('figure.vid figcaption').textContent,
        frame:
          fr &&
          /youtube-nocookie\.com\/embed\/abc123XYZ_0$/.test(fr.src) &&
          Math.abs(fr.getBoundingClientRect().width / fr.getBoundingClientRect().height - 16 / 9) < 0.05,
        frames: r.querySelectorAll('iframe').length,
        out: out && /Video/.test(out.textContent) && /stream/.test(out.style.backgroundImage),
      };
    });
    check(
      v.video && /^The vote, as broadcast/.test(v.cap) && v.frame && v.frames === 1 && v.out,
      'the reader should show the video with its controls, poster and caption, the player frame at 16:9, and a way back to a video it cannot move: ' +
        JSON.stringify(v),
    );
    await sh(page, (r) => r.querySelector('.vid-out').click());
    check(
      await page.evaluate(() => !window.__srArticle.state().open),
      'tapping a video the reader cannot play should close the reader at that video',
    );
    // the paragraph you are in
    await page.evaluate(() => window.__srArticle.open());
    for (let i = 0; i < 3; i++)
      await page.evaluate(() => {
        window.__t += 5000;
        window.__srArticle.step(1);
      });
    await page.waitForTimeout(350);
    const pp = await sh(page, (r) => {
      const lit = r.querySelector('.para.is-lit'),
        other = r.querySelector('.para:not(.is-lit)');
      const panel = getComputedStyle(lit, '::after'),
        mate = lit.querySelector('.chunk:not(.is-current)');
      return {
        panel: panel.backgroundColor,
        none: getComputedStyle(other, '::after').content,
        page: getComputedStyle(r.querySelector('.root')).backgroundColor,
        card: getComputedStyle(lit.querySelector('.chunk.is-current')).backgroundColor,
        mate: mate && getComputedStyle(mate).color,
        far: getComputedStyle(other.querySelector('.chunk')).color,
        wider: lit.getBoundingClientRect().width + 18,
      };
    });
    check(
      pp.panel !== pp.page &&
        pp.panel !== pp.card &&
        pp.panel !== 'rgba(0, 0, 0, 0)' &&
        pp.none === 'none' &&
        pp.mate &&
        pp.mate !== pp.far,
      'the paragraph you are in should sit on its own panel, between the page and the card, with its sentences darker than the rest: ' +
        JSON.stringify(pp),
    );
    await page.screenshot({ path: '/home/claude/article-para.jpg', type: 'jpeg', quality: 85 });
    // steps of a few words
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    check(
      await sh(
        page,
        (r) =>
          ['parts-fine', 'parts-split', 'parts-whole']
            .map((id) => r.querySelector('#' + id).getAttribute('aria-pressed'))
            .join() === 'false,true,false',
      ),
      'Each step should offer a few words, long sentences in parts (the start) and a whole sentence',
    );
    const was = await page.evaluate(() => {
      const A = window.__srArticle;
      return {
        n: A.state().n,
        cur: A.state().cur,
        text: A.shadow.querySelector('.chunk.is-current').textContent.trim(),
      };
    });
    await sh(page, (r) => r.querySelector('#parts-fine').click());
    const live = await page.evaluate(() => {
      const A = window.__srArticle,
        r = A.shadow;
      return {
        n: A.state().n,
        cur: A.state().cur,
        text: r.querySelector('.chunk.is-current').textContent.trim(),
        pressed: r.querySelector('#parts-fine').getAttribute('aria-pressed'),
        note: !!r.querySelector('#parts-note'),
        words: r.querySelector('#words-now').textContent,
        panel: !r.querySelector('.panel').hidden,
        read: r.querySelectorAll('.chunk.is-read').length,
      };
    });
    check(
      live.pressed === 'true' &&
        !live.note &&
        live.words === '6' &&
        live.panel &&
        live.n > was.n * 2 &&
        live.cur > was.cur &&
        was.text.startsWith(live.text) &&
        live.read === live.cur,
      'choosing A few words should cut the article again at once, keep you at the same words, and show six words with Fewer and More: ' +
        JSON.stringify([was, live]),
    );
    await sh(page, (r) => r.querySelector('#words-up').click());
    await sh(page, (r) => r.querySelector('#words-down').click());
    await sh(page, (r) => r.querySelector('#words-down').click());
    check(
      (await sh(page, (r) => r.querySelector('#words-now').textContent === '5')) &&
        (await page.evaluate(() => window.__srArticle.state().settings.words === 5)),
      'Fewer and More should change the number of words, and it should be remembered',
    );
    const n0 = was.n;
    await page.evaluate(() => {
      window.__srArticle.close();
      window.__srArticle.open();
    });
    for (let i = 0; i < 2; i++)
      await page.evaluate(() => {
        window.__t += 3000;
        window.__srArticle.step(1);
      });
    await page.waitForTimeout(350);
    const fw = await page.evaluate(() => {
      const A = window.__srArticle,
        r = A.shadow;
      const lens = [...r.querySelectorAll('.chunk')].map((c) => c.textContent.trim().split(/\s+/).length);
      const g = [...r.querySelectorAll('.chunk.grp')];
      return {
        n: A.state().n,
        max: Math.max(...lens),
        parts: g.length,
        lit: g.filter((e) => e.classList.contains('is-current')).length,
        litWords: (r.querySelector('.chunk.is-current') || { textContent: '' }).textContent.trim().split(/\s+/).length,
        hd: g[0] && g[0].dataset.hd,
        joined: g
          .map((e) => e.textContent.trim())
          .join(' ')
          .slice(0, 60),
      };
    });
    check(
      fw.n > n0 * 2 &&
        fw.max <= 6 &&
        fw.parts >= 2 &&
        fw.lit === 1 &&
        fw.litWords <= 6 &&
        /part 2 of \d+/.test(fw.hd || ''),
      'with A few words set to five, each step should light a phrase of at most five or six words, the sentence staying together as one card: ' +
        JSON.stringify(fw) +
        ' was ' +
        n0,
    );
    await page.screenshot({ path: '/home/claude/article-fewwords.jpg', type: 'jpeg', quality: 85 });
    await page.evaluate(() => window.__srArticle.close());
    const ttl = await page.evaluate(() => {
      const h = document.createElement('h1');
      h.textContent = 'static01.nyt.com is blocked';
      document.body.insertBefore(h, document.body.firstChild);
      return window.__srArticle.extract().title;
    });
    check(
      /^City council votes/.test(ttl),
      'a notice left by a blocked resource should not be taken for the headline: ' + ttl,
    );
    check(errors.length === 0, 'no errors with videos and short steps: ' + errors.join(' / '));
    await ctx.close();
  }
  console.log('F. the bundled userscript, run as a userscript manager runs it');
  {
    const file = path.join(__dirname, '..', 'dist', 'still-reading-article.user.js');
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
  }
  await browser.close();
  server.close();
  console.log(`\n${checks} checks, ${problems} problem${problems === 1 ? '' : 's'}`);
  process.exit(problems ? 1 : 0);
})();
