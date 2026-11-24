// Checks for the article reader, run against a stand-in news page. It has not been run against real news sites.
const path = require('path'); const fs = require('fs'); const http = require('http');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const dir = path.join(__dirname, '..', 'extension');
let checks = 0, problems = 0;
const check = (ok, msg) => { checks++; if (!ok) { problems++; console.log('  PROBLEM: ' + msg); } };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/pic/')) { res.setHeader('content-type', 'image/svg+xml'); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#89a"/></svg>'); }
  res.setHeader('content-type', 'text/html');
  if (req.url.startsWith('/strict')) res.setHeader('content-security-policy', "default-src 'self'; style-src 'self'; script-src 'self' 'unsafe-inline'; require-trusted-types-for 'script'");
  res.end(fs.readFileSync(path.join(__dirname, 'fixtures', req.url.startsWith('/shop') ? 'shop.html' : 'news.html')));
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const src = fs.readFileSync(path.join(dir, 'article.js'), 'utf8');
  check(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|document\.write/.test(src), 'the script should build its page without HTML strings');
  check((src.match(/https?:\/\/[a-z0-9.-]+/g) || []).every((u) => u === 'https://claude.ai'), 'the only address in the script should be claude.ai');
  check(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(src), 'the script should not send anything itself');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const cs = manifest.content_scripts.find((c) => c.js.includes('article.js'));
  check(cs && cs.js[0] === 'core.js' && cs.exclude_matches.some((m) => m.includes('x.com')) && cs.exclude_matches.some((m) => m.includes('claude.ai')), 'the manifest should load the article reader everywhere but the feed sites and Claude');
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  async function open(url, vp, strict) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 500, isMobile: vp.width < 500, bypassCSP: !!strict && false });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    await page.goto(base + url);
    await page.evaluate(() => { window.__t = 0; window.__srNow = () => window.__t; });
    const before = errors.length;
    if (strict) { const c = await ctx.newCDPSession(page); for (const f of ['core.js', 'article.js']) { const r = await c.send('Runtime.evaluate', { expression: fs.readFileSync(path.join(dir, f), 'utf8') }); if (r.exceptionDetails) errors.push(f + ': ' + r.exceptionDetails.text); } }
    else { await page.addScriptTag({ path: path.join(dir, 'core.js') }); await page.addScriptTag({ path: path.join(dir, 'article.js') }); }
    await page.waitForTimeout(200);
    return { page, errors, ctx, before };
  }
  const st = (page) => page.evaluate(() => window.__srArticle.state());
  const sh = (page, fn, a) => page.evaluate(([f, a]) => (new Function('root', 'a', 'return (' + f + ')(root, a)'))(window.__srArticle.shadow, a), [fn.toString(), a]);
  const next = (page, secs) => page.evaluate((s) => { window.__t += s * 1000; window.__srArticle.step(1); }, secs);

  console.log('A. a news page on a phone');
  {
    const { page, errors } = await open('/news', { width: 390, height: 844 });
    const a = await page.evaluate(() => window.__srArticle.extract());
    const all = a.blocks.map((b) => b.text).join(' | ');
    check(a.title === 'City council votes to rebuild the old harbour bridge' && a.site === 'The Stand-in Courier' && a.by === 'By Ines Marlow', 'title, site and author should be found: ' + JSON.stringify([a.title, a.site, a.by]));
    check(!/cookies|Advertisement|Share this article|commenter|Navigation text|Ten things|Copyright|Read more|Related coverage/.test(all), 'menus, adverts, sharing, comments and link lines should be left out: ' + all.slice(0, 200));
    check(/voted on Tuesday night/.test(all) && /ferry has carried/.test(all) && /public gallery/.test(all), 'the body should be kept from the first paragraph to the last');
    check(a.blocks.filter((b) => b.type === 'h').map((b) => b.text).join() === 'What it will cost,What happens to the ferry', 'the two section headings should be kept, in order');
    check(a.blocks.filter((b) => b.type === 'quote').length === 1 && a.blocks.filter((b) => b.type === 'li').length === 3, 'the quote should come once and the list as three items');
    check(a.blocks[0].type === 'img' && /\/pic\/bridge\.jpg$/.test(a.blocks[0].src) && /closed to lorries/.test(a.blocks[0].text), 'the picture should come first with its caption');
    check(await sh(page, (r) => !r.querySelector('.launch').hidden && /Read/.test(r.querySelector('.launch').textContent) && /min/.test(r.querySelector('.launch').textContent)), 'a Read button with a reading time should be offered');
    await sh(page, (r) => r.querySelector('.launch').click());
    let s = await st(page);
    check(s.open && s.cur === -1 && s.n >= 18 && s.paras === 11, 'the reader should open on the title: ' + JSON.stringify(s));
    check(await sh(page, (r) => r.querySelector('.band h1').classList.contains('is-current') && r.querySelector('.launch').hidden) && await page.evaluate(() => document.documentElement.style.overflow === 'hidden'), 'the title should be lit, the button hidden and the page behind held still');
    check(await sh(page, (r) => r.querySelector('figure img').complete && r.querySelector('figure img').naturalWidth === 800 && r.querySelectorAll('.col h2').length === 2), 'the picture and headings should be drawn in the reader');
    await next(page, 3);
    s = await st(page);
    check(s.cur === 0 && s.clicks === 1 && await sh(page, (r) => r.querySelectorAll('.chunk.is-current').length === 1 && r.querySelector('.para.is-lit').contains(r.querySelector('.chunk.is-current')) && r.querySelector('.place').textContent === '1 of ' + r.querySelectorAll('.chunk').length), 'Next should light the first sentence and its paragraph, with a click');
    check(await sh(page, (r) => { const b = r.querySelector('.nb.cta').getBoundingClientRect(); return r.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === r.querySelector('.nb.cta') && getComputedStyle(r.querySelector('.sheet')).display === 'none'; }), 'a finger on Next should reach Next: nothing invisible may lie over the page');
    const fits = await sh(page, (r) => { const p = r.querySelector('.page'); const bad = [...r.querySelectorAll('.nb,.tab,.place')].filter((b) => { const q = b.getBoundingClientRect(); return !(q.left >= 0 && q.right <= 390.5 && q.bottom <= 844); }).map((b) => b.textContent + JSON.stringify(b.getBoundingClientRect())); return p.scrollWidth <= p.clientWidth && !bad.length ? true : [p.scrollWidth, p.clientWidth, bad]; });
    check(fits === true, 'nothing should be wider than a phone screen: ' + JSON.stringify(fits));
    // read attentively, then tap through without reading
    const secsFor = (i) => page.evaluate((i) => { const c = window.__srArticle.shadow.querySelectorAll('.chunk')[i]; return 1.2 + (c.textContent.split(/\s+/).length) * 0.3; }, i);
    for (let i = 0; i < 8; i++) await next(page, await secsFor(i));
    s = await st(page);
    check(s.cur === 8 && s.asked === 0 && !s.sheet, 'careful reading should not be questioned: ' + JSON.stringify(s));
    let asked = false;
    for (let i = 0; i < 8 && !asked; i++) { await next(page, 0.6); asked = (await st(page)).sheet; }
    s = await st(page);
    check(asked && s.asked === 1, 'tapping through without reading should bring the question: ' + JSON.stringify(s));
    const at = s.cur;
    await next(page, 1);
    check((await st(page)).cur === at, 'Next should wait while the question is open');
    await sh(page, (r) => r.querySelector('#ans-off').click());
    check(await sh(page, (r) => /Go back/.test(r.querySelector('.card h2').textContent) && !!r.querySelector('#rw-back')), 'saying "somewhere else" should offer to go back');
    await sh(page, (r) => r.querySelector('#rw-back').click());
    s = await st(page);
    check(!s.sheet && s.cur < at && s.cur >= 5, 'Take me back should return to where the pace changed: ' + s.cur + ' from ' + at);
    // help
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
    check(await sh(page, (r) => ['simpler', 'explain', 'rewrite', 'draw', 'shorter'].every((k) => r.querySelector('#help-' + k))), 'Help should offer simpler, explain, rewrite, draw and shorten');
    await sh(page, (r) => r.querySelector('#help-draw').click());
    let q = await sh(page, (r) => ({ p: r.querySelector('#ask-prompt').value, href: r.querySelector('#ask-send').href, target: r.querySelector('#ask-send').target, rel: r.querySelector('#ask-send').rel, lit: r.querySelector('.para.is-lit').textContent.trim().slice(0, 60) }));
    check(/^Draw the passage/.test(q.p) && q.p.includes(q.lit.slice(0, 40)) && /The Stand-in Courier/.test(q.p), 'Draw should show its prompt with the lit paragraph in it');
    check(q.href.startsWith('https://claude.ai/new?q=') && decodeURIComponent(q.href.split('q=')[1]) === q.p && q.target === '_blank' && /noopener/.test(q.rel), 'the link should carry exactly the prompt shown, to claude.ai, in a new tab');
    await sh(page, (r) => { const t = r.querySelector('#ask-prompt'); t.value = 'my own words'; t.dispatchEvent(new Event('input')); });
    check(await sh(page, (r) => decodeURIComponent(r.querySelector('#ask-send').href.split('q=')[1]) === 'my own words'), 'editing the prompt should change what is sent');
    await sh(page, (r) => r.querySelector('.chip[data-scope="sentence"]').click());
    q = await sh(page, (r) => ({ p: r.querySelector('#ask-prompt').value, cur: r.querySelector('.chunk.is-current').textContent }));
    check(q.p.endsWith(q.cur) && q.p.length < 700, '"This sentence" should send only the lit sentence');
    await page.keyboard.press('Escape');
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Help').click());
    await sh(page, (r) => r.querySelector('#help-shorter').click());
    q = await sh(page, (r) => r.querySelector('#ask-prompt').value);
    check(/voted on Tuesday night/.test(q) && /public gallery/.test(q) && !r_has(q), 'Shorten should send the whole article and nothing else from the page');
    function r_has(t) { return /cookies|commenter|Advertisement/.test(t); }
    await sh(page, (r) => [...r.querySelectorAll('.card .btn')].find((b) => b.textContent === 'Back to the text').click());
    // sound, size, tapping a sentence, keys
    const c0 = (await st(page)).clicks;
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => /Sound/.test(b.textContent)).click());
    check(!(await st(page)).sound && await sh(page, (r) => [...r.querySelectorAll('.tab')].some((b) => b.textContent === 'Sound off')), 'the sound tab should turn the clicks off');
    await sh(page, (r) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === 'Aa').click());
    check(await sh(page, (r) => r.querySelector('.root').dataset.size === '2' && getComputedStyle(r.querySelector('.para')).fontSize === '22px'), 'Aa should make the text larger');
    await sh(page, (r) => r.querySelectorAll('.chunk')[3].click());
    check((await st(page)).cur === 3, 'tapping a sentence should move the light to it');
    await page.keyboard.press('ArrowRight'); await page.keyboard.press(' '); await page.keyboard.press('ArrowLeft');
    check((await st(page)).cur === 4 && (await st(page)).clicks > c0, 'arrow keys and space should step');
    // to the end
    const n = (await st(page)).n;
    await sh(page, (r, n) => r.querySelectorAll('.chunk')[n - 1].click(), n);
    check(await sh(page, (r) => r.querySelector('.nb.cta').textContent === 'Finish'), 'the last sentence should turn Next into Finish');
    await next(page, 4);
    s = await st(page);
    check(s.done && s.sheet && await sh(page, (r) => /reached the end/.test(r.querySelector('.card h2').textContent) && /guess from timing/.test(r.querySelector('.card p').textContent)), 'finishing should say how the read went, as a guess');
    await sh(page, (r) => r.querySelector('.card .btn.cta').click());
    check(!(await st(page)).open && await page.evaluate(() => document.documentElement.style.overflow === '') && await sh(page, (r) => r.querySelector('.root').hidden && !r.querySelector('.launch').hidden), 'closing should give the page back as it was, with the Read button');
    check(await page.evaluate(() => document.querySelector('article h1').textContent.startsWith('City council') && document.querySelectorAll('article p').length >= 9), 'the original page should be untouched');
    check(errors.length === 0, 'no errors: ' + errors.join(' / '));
  }
  console.log('B. pages that are not articles, wide screens, strict pages');
  {
    const { page, errors } = await open('/shop', { width: 390, height: 844 });
    check((await st(page)).offered === false && !(await page.evaluate(() => window.__srArticle.open())), 'a shop page should get no Read button and should not open');
    check(errors.length === 0, 'no errors on a page without an article');
    const w = await open('/news', { width: 1280, height: 800 });
    await w.page.evaluate(() => window.__srArticle.open());
    check(await sh(w.page, (r) => { const c = r.querySelector('.col').getBoundingClientRect(); return c.width <= 680 && Math.abs((c.left + c.right) / 2 - 640) < 12; }), 'on a wide screen the column should stay narrow and centred');
    await w.page.keyboard.press('Escape');
    check(!(await st(w.page)).open, 'Escape should close the reader');
    check(w.errors.length === 0, 'no errors on a wide screen: ' + w.errors.join(' / '));
    const s = await open('/strict', { width: 390, height: 844 }, true);
    const ok = await s.page.evaluate(() => !!window.__srArticle && window.__srArticle.open());
    check(ok && await sh(s.page, (r) => getComputedStyle(r.querySelector('.band')).backgroundColor === 'rgb(21, 24, 29)' && r.querySelectorAll('.chunk').length > 15), 'on a page with a strict content policy the reader should still open and be styled');
    check(s.before >= 1 && s.errors.length === s.before, 'on a strict page the reader should add no errors to the page\'s own: ' + s.errors.slice(s.before).join(' / '));
  }
  await browser.close(); server.close();
  console.log(`\n${checks} checks, ${problems} problem${problems === 1 ? '' : 's'}`);
  process.exit(problems ? 1 : 0);
})();
