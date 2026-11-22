/* node test/browser.js — full walk-through of the built page in headless Chrome.
 *  A  phone, no Claude: swipes, taps, marks, detection, results, replay, notes as written, profile
 *  B  phone, Claude + database + downloads mocked: ask with a time budget, notes, file, check, follow-up, profile, sync
 *  C  robustness: tiny phone, desktop keyboard and wheel, reduced motion, storage failure, odd and hostile input, long text
 *  D  page hygiene: duplicate ids, unlabelled controls, contrast of the colour tokens
 * Screenshots go to shots/. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const C = require('../src/core.js');
const Sample = require('../src/sample.js');
const file = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
const shots = path.join(__dirname, '..', 'shots');
fs.mkdirSync(shots, { recursive: true });
const problems = [];
let checks = 0;
const note = (m) => { problems.push(m); console.log('  PROBLEM: ' + m); };
const check = (cond, m) => { checks++; if (!cond) note(m); };
const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });

async function noOverflow(page, label) {
  const o = await page.evaluate(() => {
    const out = [];
    for (const v of document.querySelectorAll('.view:not([hidden])')) if (v.scrollWidth > v.clientWidth + 1) out.push(v.id + ' ' + v.scrollWidth + '>' + v.clientWidth);
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('document');
    return out;
  });
  check(o.length === 0, label + ': sideways overflow ' + o.join(', '));
}
const viewOf = (page) => page.evaluate(() => ['home', 'paste', 'writing', 'reader', 'results'].find((v) => !document.getElementById(v).hidden));
const sess = (page) => page.evaluate(() => ({ cur: window.__sr.session.cur, maxSeen: window.__sr.session.maxSeen, n: window.__sr.session.chunks.length, notes: window.__sr.session.notes.size }));
const tick = (page, ms) => page.evaluate((m) => { window.__t += m; }, ms);
const text = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);

async function swipe(cdp, x, y1, y2) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y1 }] });
  for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y1 + ((y2 - y1) * k) / 4 }] });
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
      return JSON.stringify(Array.from({ length: n }, (_, k) => 'Note ' + (k + 1) + ': starch hardens fastest just above freezing.'));
    }
    if (textIn.includes('Reply with JSON only')) {
      const n = Number((textIn.match(/followed by (\d+) numbered/) || [0, 3])[1]);
      return 'Here you go:\n' + JSON.stringify(Array.from({ length: n }, (_, k) => ({ target: k + 1, question: 'What does target ' + (k + 1) + ' say?', options: ['The right thing', 'A wrong thing', 'Another wrong thing'], answer: 0 })));
    }
    if (textIn.includes('Say it another way')) return 'Cold makes the starch in bread stiffen sooner. That is all this part says.';
    if (textIn.includes('Write a short profile')) return 'This reader marks concrete instructions and numbers, and passes over background. The pattern is fairly clear.\n- Lead with what to do.\n- Give the number.\n- Keep background to one sentence.';
    return opts.answer;
  };
  const sample = async (input, o) => {
    o = o || {};
    window.__calls.push(input);
    if (window.__mode === 'rate') throw { code: 'rate_limited', message: 'slow down' };
    const textIn = typeof input === 'string' ? input : input[input.length - 1].content;
    const out = reply(textIn);
    if (o.onText) o.onText({ text: out.slice(0, 30), delta: out.slice(0, 30) });
    await new Promise((r) => setTimeout(r, 40));
    if (o.onText) o.onText({ text: out, delta: '' });
    return { text: out, truncated: false };
  };
  const doc = (p) => ({
    id: p.split('/').pop(), path: p,
    get: async () => ({ id: p.split('/').pop(), exists: p in window.__db, data: () => (p in window.__db ? Object.freeze(JSON.parse(JSON.stringify(window.__db[p]))) : undefined), metadata: { fromCache: false, hasPendingWrites: false } }),
    set: async (d) => { await new Promise((r) => setTimeout(r, 15)); window.__db[p] = JSON.parse(JSON.stringify(d)); },
  });
  const caps = {
    sample,
    db: { doc },
    user: { id: async () => 'u_test' },
    downloads: { save: async (req) => { window.__saved.push({ filename: req.filename, data: req.data }); return { status: 'saved' }; } },
  };
  window.claude = { use: (name) => new Promise((r) => setTimeout(() => r(caps[name] || null), 20)) };
}

async function newPage(browser, o) {
  o = Object.assign({ width: 390, height: 780, touch: true, platform: false, scheme: 'light', seed: null, reduced: false, answer: ANSWER }, o);
  const ctx = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: 2, hasTouch: o.touch, isMobile: o.touch, colorScheme: o.scheme, reducedMotion: o.reduced ? 'reduce' : 'no-preference' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) note('console: ' + m.text()); });
  page.on('pageerror', (e) => note('pageerror: ' + e.message));
  await page.addInitScript(() => { window.__t = 1000; window.__srNow = () => window.__t; });
  if (o.init) await page.addInitScript(o.init);
  if (o.platform) await page.addInitScript(installPlatform, { seed: o.seed, answer: o.answer });
  await page.goto(file);
  await page.waitForTimeout(300);
  return { ctx, page, cdp: await ctx.newCDPSession(page) };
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
  check((await viewOf(page)) === 'home' && /cannot reach Claude/.test(await text(page, '#ask-msg')), 'ask without Claude should explain and stay on the start page');
  check(!(await page.isVisible('#simpler')), 'Simpler should be hidden when Claude is not reachable');

  await page.click('#open-paste');
  await page.fill('#paste-text', 'One sentence only. And a second one here.');
  await page.click('#paste-start');
  check(/needs at least twelve/.test(await text(page, '#paste-msg')), 'paste: no too-short message');
  await page.click('#paste-back');

  await page.click('#start-sample');
  await page.waitForTimeout(250);
  check(await page.evaluate(() => document.getElementById('text').classList.contains('stacked')), 'default layout should be one sentence per line');
  check(/an average reader about \d:\d\d/.test(await text(page, '#text .hint')), 'first session should predict for an average reader: ' + (await text(page, '#text .hint')).slice(0, 70));
  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const med = C.median(loads);
  const rng = C.mulberry32(42);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const mu = Math.log(60 / 260);
  const offSet = new Set([14, 15, 16, 17, 18, 19]);
  const timeFor = (i, attentive) => 350 + 1000 * (attentive ? Math.exp(mu + Math.log(loads[i]) + 0.2 * gauss()) : Math.exp(mu + Math.log(med) + Math.log(0.55) + 0.25 * gauss()));

  // marking: tap the sentence you are on, tap again to unmark
  await page.tap('.chunk[data-i="0"]');
  check((await sess(page)).notes === 1 && (await text(page, '#noted-chip')) === '1 note', 'tapping the current sentence should mark it');
  check(await page.evaluate(() => document.querySelector('.chunk[data-i="0"]').classList.contains('is-noted')), 'a marked sentence should show its mark');
  await page.tap('.chunk[data-i="0"]');
  check((await sess(page)).notes === 0 && !(await page.isVisible('#noted-chip')), 'tapping again should unmark');
  await page.tap('.chunk[data-i="0"]');

  for (const [k, len] of [[0, 60], [1, 420], [2, 90], [3, 250]]) {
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
  check((await sess(page)).notes === 2 && (await sess(page)).cur === 4, 'tapping a sentence already read should mark it without moving');
  await page.waitForTimeout(450);
  await shot(page, '02-reader.png');
  await noOverflow(page, 'reader');

  await page.evaluate(() => { document.getElementById('page').scrollTop = 0; });
  await page.tap('.seg[data-layout="flowing"]');
  check(!(await page.evaluate(() => document.getElementById('text').classList.contains('stacked'))), 'layout switch to paragraphs failed');
  await page.waitForTimeout(350);
  await shot(page, '03-reader-paragraphs.png');
  await page.evaluate(() => { document.getElementById('page').scrollTop = 0; });
  await page.tap('.seg[data-layout="stacked"]');
  await page.waitForTimeout(350);

  let wentBack = false, shotProbe = false, shotRewind = false, pressedDrift = false, jumped = false, away = false, guard = 0;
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
      check((await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'rw-back', 'the question sheet should take keyboard focus');
      await page.click('#rw-stay');
      continue;
    }
    if (st.cur === 31 && !away && st.cur > st.maxSeen) { // leaving the page mid-sentence sets that sentence aside
      away = true;
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); });
      await tick(page, 20000);
      await page.click('#next');
      continue;
    }
    const firstPass = st.cur > st.maxSeen;
    const attentive = !(offSet.has(st.cur) && firstPass && !wentBack);
    await tick(page, timeFor(st.cur, attentive));
    await page.click('#next');
    if (await page.isVisible('#sheet')) {
      if (!shotProbe) { await page.waitForTimeout(250); await shot(page, '04-question.png'); shotProbe = true; }
      const wasOff = offSet.has(st.cur) && !wentBack;
      log.push(`asked after sentence ${st.cur + 1} (${wasOff ? 'drifting' : 'attentive'})`);
      await page.click(wasOff ? '#ans-off' : '#ans-on');
      if (await page.isVisible('#sheet')) {
        log.push('  offer: ' + (await text(page, '#sheet-body')));
        if (!shotRewind) { await page.waitForTimeout(250); await shot(page, '05-take-me-back.png'); shotRewind = true; }
        if (!wentBack) { wentBack = true; await page.click('#rw-back'); log.push('  went back to sentence ' + ((await sess(page)).cur + 1)); } else await page.click('#rw-stay');
      }
    }
  }
  console.log('  ' + log.join('\n  '));
  await page.waitForTimeout(250);
  const res = await page.evaluate(() => ({ head: document.getElementById('res-head').textContent, sub: document.getElementById('res-sub').textContent, runs: window.__sr.result.d.runs, state: window.__sr.result.d.state, n: window.__sr.result.d.n, wpm: window.__sr.result.d.wpm, store: JSON.parse(localStorage.getItem('still-reading:v1')) }));
  console.log('  ' + res.head + ' ' + res.sub);
  check(/^Your pace followed the text for \d+ of \d+ sentences\.$/.test(res.head), 'results headline unexpected: ' + res.head);
  check(res.runs.length === 1 && Math.abs(res.runs[0].from - 14) <= 2, 'expected one stretch starting near sentence 15: ' + JSON.stringify(res.runs));
  check(wentBack, 'the drift was never asked about');
  check(res.state[24] === 'skip' && res.state[25] === 'skip', 'jumped-over sentences should be marked skipped');
  check(res.state[31] === 'away', 'a sentence read while away should be set aside: ' + res.state[31]);
  check(Math.abs(res.wpm - 260) <= 30, 'pace not recovered: ' + res.wpm);
  check(/Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(res.sub), 'results should compare predicted and actual time: ' + res.sub);
  check(!(await page.isVisible('#res-quiz')), 'no Claude: the memory check should be hidden');
  check(!(await page.isVisible('#follow-form')), 'follow-up form should only show after an asked question');
  // notes without Claude: the marked sentences, as written
  const notes = await page.evaluate(() => ({ items: Array.from(document.querySelectorAll('#res-notes .notes-list li .n')).map((e) => e.textContent), write: !!document.getElementById('notes-write') && getComputedStyle(document.getElementById('notes-write')).display !== 'none', save: getComputedStyle(document.getElementById('notes-save')).display !== 'none', line: document.querySelector('#res-notes .note').textContent }));
  check(notes.items.length === 2 && notes.items[0] === 'You know the moment. Your eyes reach the bottom of the page and you realise that nothing on it went in.', 'notes should list the two marked sentences as written: ' + JSON.stringify(notes.items));
  check(!notes.write && !notes.save, 'without Claude and file saving, those buttons should be hidden');
  check(/in this browser only/.test(notes.line), 'storage line should say browser only: ' + notes.line);
  await page.click('#notes-copy');
  await page.waitForTimeout(150);
  check(/Copied\.|blocked here/.test(await text(page, '#notes-msg')), 'copy should report what happened: ' + (await text(page, '#notes-msg')));
  check(res.store.notes.length === 2 && res.store.history.length === 1 && res.store.history[0].notes === 2 && res.store.history[0].passed.length === 6, 'session should be saved with its notes: ' + JSON.stringify(res.store.history));
  await noOverflow(page, 'results');

  await page.waitForTimeout(1300);
  const mid = await page.evaluate(() => ({ now: document.querySelectorAll('#mini .m.now').length, clock: document.getElementById('replay-clock').textContent }));
  check(mid.now === 1 && /speed/.test(mid.clock), 'replay should be running: ' + JSON.stringify(mid));
  await page.evaluate(() => { document.getElementById('res-replay').scrollIntoView(); });
  await shot(page, '06-replay.png');
  await page.waitForTimeout(15500);
  const end = await page.evaluate(() => ({ now: document.querySelectorAll('#mini .m.now').length, off: document.querySelectorAll('#mini .m.off').length, on: document.querySelectorAll('#mini .m.on').length, clock: document.getElementById('replay-clock').textContent }));
  check(end.now === 0 && end.off === 3 && end.on > 25 && /^\d+:\d\d$/.test(end.clock), 'replay should finish with the page coloured: ' + JSON.stringify(end));
  await page.evaluate(() => { document.getElementById('res-fig').scrollIntoView(); });
  await page.waitForTimeout(100);
  await shot(page, '07-pace.png');
  await page.click('#res-trace .hit[data-i="3"]');
  check(/Sentence 4 of/.test(await text(page, '#res-detail')), 'tapping a bar did not show its sentence');
  await page.click('#res-all summary');
  check((await page.evaluate(() => document.querySelectorAll('#res-table tbody tr').length)) === res.n, 'list row count is off');
  await noOverflow(page, 'results with list open');

  // back on the start page the profile has the session; a second text is predicted at this reader's own pace
  await page.evaluate(() => { document.getElementById('results').scrollTop = 99999; });
  await page.click('#res-home');
  const prof = await text(page, '#profile');
  check(/1 text read here, \d+ timed sentences\./.test(prof) && /You read at about 2[5-9]\d words a minute\./.test(prof) && /2 sentences marked so far\./.test(prof), 'profile should show what was recorded: ' + prof.slice(0, 200));
  check(/You have 2 notes\. From 8 on/.test(prof), 'profile should say how many notes are still needed');
  await page.click('#start-sample');
  await page.waitForTimeout(200);
  check(/take you about \d:\d\d/.test(await text(page, '#text .hint')), 'second session should predict at the reader\'s own pace');
  for (let i = 0; i < 3; i++) { await tick(page, 3000); await page.click('#next'); }
  await page.click('#stop');
  check((await viewOf(page)) === 'home', 'stopping after three sentences should return to the start page');
  await ctx.close();
}

/* ------------------------------------------------------------------ B */
async function scenarioB(browser) {
  console.log('B: phone, Claude + database + downloads mocked');
  const { ctx, page, cdp } = await newPage(browser, { platform: true });
  check(await page.evaluate(() => document.documentElement.classList.contains('has-claude') && document.documentElement.classList.contains('has-downloads')), 'page did not notice Claude and file saving');
  check((await page.evaluate(() => window.__sr.sync)) === 'account', 'page should use the account storage when it is there');

  await page.evaluate(() => { window.__mode = 'rate'; });
  await page.fill('#ask-text', 'Why does bread go stale faster in the fridge?');
  await page.click('#ask-start');
  await page.waitForTimeout(250);
  check((await viewOf(page)) === 'home' && /busy right now/.test(await text(page, '#ask-msg')), 'a busy Claude should be reported on the start page');
  await page.evaluate(() => { window.__mode = 'ok'; });

  // "I have 1 min"
  await page.tap('#ask-form .seg[data-seconds="60"]');
  check((await page.evaluate(() => Array.from(document.querySelectorAll('.time-row .seg[aria-pressed="true"]')).map((b) => b.dataset.seconds).join(','))) === '60,60', 'the time choice should show in both forms');
  await shot(page, '10-ask.png');
  await page.click('#ask-start');
  await page.waitForTimeout(30);
  check((await viewOf(page)) === 'writing', 'asking should show the writing view');
  await page.waitForTimeout(400);
  check((await viewOf(page)) === 'reader', 'the answer should open in the reader');
  const first = await page.evaluate(() => window.__calls[window.__calls.length - 1]);
  check(Array.isArray(first) && first.length === 1 && /one sentence at a time/.test(first[0].content) && /bread go stale/.test(first[0].content), 'first question should carry the reading brief and the question');
  check(/has 60 seconds and reads about 240 words a minute\. Write close to 220 words/.test(first[0].content), 'the time budget should be in the brief: ' + first[0].content.slice(-260, -40));
  const dom = await page.evaluate(() => ({
    heads: document.querySelectorAll('#text h2.sub').length, items: document.querySelectorAll('#text p.li').length, markers: Array.from(document.querySelectorAll('#text .marker')).map((m) => m.textContent).join(''),
    pre: document.querySelectorAll('#text pre.chunk').length, img: document.querySelectorAll('#text img, #text script').length, xss: window.__xss,
  }));
  check(dom.heads === 2 && dom.items === 3 && dom.pre === 1 && dom.markers === '1.2.3.', 'Markdown answer not laid out as headings, list and code: ' + JSON.stringify(dom));
  check(dom.img === 0 && dom.xss === undefined, 'HTML inside an answer must be shown as text, never run');
  await page.waitForTimeout(350);
  await shot(page, '11-answer.png');
  await noOverflow(page, 'answer in reader');

  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const kinds = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.kind));
  let simplerDone = false, guard = 0, marked = 0;
  while (guard++ < 120) {
    if ((await viewOf(page)) !== 'reader') break;
    const st = await sess(page);
    if (st.cur === 2 && !simplerDone) {
      simplerDone = true;
      await tick(page, 2500);
      await page.tap('#simpler');
      await page.waitForTimeout(200);
      check(/Cold makes the starch/.test(await text(page, '#sheet-body')), 'simpler wording did not arrive');
      await shot(page, '12-simpler.png');
      await tick(page, 9000);
      await page.tap('#ex-close');
      continue;
    }
    if (st.cur > st.maxSeen && kinds[st.cur] === 'text' && marked < 8 && st.cur !== 2) { // mark eight sentences as they are read
      await page.tap(`.chunk[data-i="${st.cur}"]`);
      marked++;
      if (marked === 3) { await page.waitForTimeout(300); await shot(page, '13-marking.png'); }
    }
    await tick(page, 350 + 1000 * 0.24 * loads[st.cur]);
    if (st.cur === st.n - 1) await page.tap('#next'); else await swipe(cdp, 195, 560, 430);
    await page.waitForTimeout(40);
    if (await page.isVisible('#sheet')) await page.tap('#ans-on');
  }
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({
    view: !document.getElementById('results').hidden, state: window.__sr.result.d.state, follow: !document.getElementById('follow-form').hidden, sub: document.getElementById('res-sub').textContent,
    notes: Array.from(document.querySelectorAll('#res-notes .notes-list li')).map((li) => ({ n: li.querySelector('.n').textContent, src: li.querySelector('.src').textContent })),
    line: document.querySelector('#res-notes .note').textContent, db: window.__db,
    last: window.__calls[window.__calls.length - 1],
  }));
  check(r.view && r.follow, 'after an asked answer the results should offer a follow-up');
  check(r.state[2] === 'aside' && r.state.filter((s) => s === 'aside').length === 2, 'code block and reworded sentence should both be untimed: ' + r.state);
  check(r.state.every((s) => s !== 'off'), 'a steady reader should not be flagged');
  check(/You asked for 1:00\./.test(r.sub) && /Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(r.sub), 'results should show the time asked for, predicted and taken: ' + r.sub);
  check(r.notes.length === 8 && r.notes.every((n, k) => n.n === `Note ${k + 1}: starch hardens fastest just above freezing.` && /^From sentence \d+: /.test(n.src)), 'marks should have been turned into notes without another tap: ' + JSON.stringify(r.notes.slice(0, 2)));
  check(typeof r.last === 'string' && (r.last.match(/^\d+\. before:/gm) || []).length === 8 && /marked: Bread goes stale faster/.test(r.last), 'the notes request should carry each marked sentence with its context');
  check(/kept with your account/.test(r.line), 'storage line should say account: ' + r.line);
  await page.waitForTimeout(200);
  const dbNow = await page.evaluate(() => window.__db);
  const saved = dbNow['data/users/u_test/notes'];
  check(saved && saved.items.length === 8 && saved.items.every((n) => /^Note \d: /.test(n.note)) && dbNow['data/users/u_test/state'].history.length === 1 && !('notes' in dbNow['data/users/u_test/state']), 'notes and state should be saved to the reader\'s private space: ' + JSON.stringify(Object.keys(dbNow)));
  await shot(page, '14-notes.png');

  await page.tap('#notes-save');
  await page.waitForTimeout(100);
  const file1 = await page.evaluate(() => window.__saved[0]);
  check(file1 && /^notes-\d{4}-\d\d-\d\d-why-does-bread-go-stale-faster-in-the-fr\.md$/.test(file1.filename) && file1.data.startsWith('# Notes: Why does bread go stale faster in the fridge?\n\n') && (file1.data.match(/^- Note \d/gm) || []).length === 8 && (file1.data.match(/^  > /gm) || []).length === 8, 'the notes file should be Markdown with each note and its sentence: ' + JSON.stringify(file1).slice(0, 200));
  check((await text(page, '#notes-msg')) === 'Saved.', 'saving should be confirmed');

  // memory check
  await page.evaluate(() => { document.getElementById('res-quiz').scrollIntoView(); });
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
  check(/Sentences you followed: 2 of 3 right\./.test(await text(page, '#res-quiz')), 'memory check summary unexpected');

  // follow-up: carries the conversation, the time, what was marked and what did not land
  await page.evaluate(() => { document.getElementById('results').scrollTop = 0; });
  await page.tap('#follow-form .seg[data-seconds="30"]');
  await page.fill('#follow-text', 'And for rye bread?');
  await page.tap('#follow-start');
  await page.waitForTimeout(450);
  const fu = await page.evaluate(() => { const c = window.__calls[window.__calls.length - 1]; return { view: !document.getElementById('reader').hidden, roles: c.map((m) => m.role).join(','), last: c[c.length - 1].content, chat: window.__sr.chat.length }; });
  check(fu.view && fu.roles === 'user,assistant,user' && fu.chat === 4 && fu.last.startsWith('And for rye bread?'), 'follow-up should send the conversation so far');
  check(/has 30 seconds: write close to 110 words/.test(fu.last), 'follow-up should carry the new time budget');
  check(/marked these sentences as the ones that mattered: "Bread goes stale faster/.test(fu.last) && /asked for simpler wording of: "As it cools/.test(fu.last) && /got a check question wrong about: "/.test(fu.last) && /Build on what they marked\./.test(fu.last), 'follow-up should tell Claude what was marked and what did not land: ' + fu.last.slice(0, 300));
  await page.tap('#stop'); // nothing read yet: straight back to the start page
  await page.waitForTimeout(150);
  check((await viewOf(page)) === 'home', 'stopping before reading anything should return to the start page');

  // profile: eight notes are enough for Claude to describe what the reader marks
  await page.evaluate(() => { document.getElementById('profile').scrollIntoView(); });
  check(await page.isVisible('#profile-write'), 'with eight notes the profile button should appear: ' + (await text(page, '#profile')).slice(0, 160));
  await page.tap('#profile-write');
  await page.waitForTimeout(300);
  const prof = await page.evaluate(() => ({ text: (document.querySelector('.profile-text') || {}).textContent || '', all: document.getElementById('profile').textContent, call: window.__calls[window.__calls.length - 1], stored: window.__db['data/users/u_test/state'].profile }));
  check(/marks concrete instructions and numbers/.test(prof.text) && /Written by Claude from 8 of your notes/.test(prof.all), 'profile text should appear with its source: ' + prof.all.slice(0, 200));
  const markedPart = typeof prof.call === 'string' ? prof.call.split('MARKED:\n')[1].split('\n\nPASSED:')[0] : '';
  check(markedPart.split('\n').length === 8 && markedPart.startsWith('- Bread goes stale faster') && /PASSED:\n- /.test(prof.call), 'profile request should contrast the eight marked sentences with passed ones');
  check(prof.stored && prof.stored.count === 8, 'profile should be saved');
  await page.evaluate(() => { document.getElementById('profile').scrollIntoView(); });
  await shot(page, '16-profile.png');
  await page.tap('#notes-all-save');
  await page.waitForTimeout(100);
  const file2 = await page.evaluate(() => window.__saved[window.__saved.length - 1]);
  check(file2 && /^reading-notes-\d{4}-\d\d-\d\d\.md$/.test(file2.filename) && file2.data.startsWith('# All reading notes\n\n## Why does bread go stale'), 'all notes should save as one file');

  // the profile now shapes a new question; unticking the box removes it
  await page.evaluate(() => { document.getElementById('home').scrollTop = 0; });
  await page.tap('#ask-form .seg[data-seconds="0"]');
  await page.fill('#ask-text', 'How do I keep basil alive?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  const withP = await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content);
  check(/About this reader, written from their own reading notes\. Write to fit it:\nThis reader marks concrete instructions/.test(withP) && !/has \d+ seconds/.test(withP), 'a new question should carry the profile and no time limit');
  await page.tap('#stop');
  await page.waitForTimeout(100);
  check((await viewOf(page)) === 'home', 'stop should return to the start page');
  await page.evaluate(() => { document.getElementById('use-profile').scrollIntoView(); });
  await page.tap('#use-profile');
  await page.evaluate(() => { document.getElementById('home').scrollTop = 0; });
  await page.fill('#ask-text', 'And mint?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  check(!/About this reader/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content)), 'with the box unticked the profile should stay out');
  const seed = await page.evaluate(() => window.__db);
  await ctx.close();

  // a second device: empty browser storage, same account -> everything comes back
  const second = await newPage(browser, { platform: true, seed });
  await second.page.waitForTimeout(200);
  const back = await second.page.evaluate(() => ({ sync: window.__sr.sync, notes: (window.__sr.store.notes || []).length, hist: (window.__sr.store.history || []).length, prof: document.getElementById('profile').textContent }));
  check(back.sync === 'account' && back.notes === 8 && back.hist >= 1 && /marks concrete instructions/.test(back.prof), 'a second device should get notes and profile from the account: ' + JSON.stringify(back).slice(0, 200));
  // deleting is a two-step act and clears the account copy too
  await second.page.evaluate(() => { document.getElementById('wipe-ask').scrollIntoView(); });
  await second.page.tap('#wipe-ask');
  check(/cannot be undone/.test(await text(second.page, '#wipe')), 'deleting should ask first');
  await second.page.tap('#wipe-no');
  check(/marks concrete instructions/.test(await text(second.page, '#profile')), 'choosing to keep should change nothing');
  await second.page.evaluate(() => { document.getElementById('wipe-ask').scrollIntoView(); });
  await second.page.tap('#wipe-ask');
  await second.page.tap('#wipe-yes');
  await second.page.waitForTimeout(200);
  const gone = await second.page.evaluate(() => ({ prof: document.getElementById('profile').textContent, db: window.__db, local: JSON.parse(localStorage.getItem('still-reading:v1')) }));
  check(/Nothing yet/.test(gone.prof) && gone.db['data/users/u_test/notes'].items.length === 0 && !gone.db['data/users/u_test/state'].history && !gone.db['data/users/u_test/state'].profile && !gone.local.notes, 'deleting should clear the browser and the account copy: ' + JSON.stringify(gone.db).slice(0, 200));
  await second.ctx.close();
}

/* ------------------------------------------------------------------ C */
const proseOf = (n) => Array.from({ length: n }, (_, i) => `Sentence number ${i + 1} carries a small but distinct amount of meaning for the reader${i % 3 === 0 ? ', and it runs on a little longer than its neighbours do' : ''}.`).join(' ');

async function scenarioC(browser) {
  console.log('C: robustness');
  // smallest phone: nothing overflows, every control is on screen
  {
    const { ctx, page } = await newPage(browser, { width: 320, height: 568, platform: true });
    await noOverflow(page, '320px home');
    await page.click('#start-sample');
    await page.waitForTimeout(300);
    await noOverflow(page, '320px reader');
    const bar = await page.evaluate(() => Array.from(document.querySelectorAll('.bottombar .btn')).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; }));
    check(bar.length === 4 && bar.every((b) => b.l >= 0 && b.r <= 320 && b.h >= 44 && b.w >= 44), '320px: all four reader buttons should fit and be big enough to tap: ' + JSON.stringify(bar));
    await shot(page, '20-small-reader.png');
    for (let i = 0; i < 10; i++) { await tick(page, 3000 + 150 * i); await page.click('#next'); if (await page.isVisible('#sheet')) await page.click('#ans-on'); }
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
    await page.keyboard.press('Space'); check((await cur()) === 1, 'Space should move on');
    await page.keyboard.press('ArrowRight'); check((await cur()) === 2, 'Right arrow should move on');
    await page.keyboard.press('ArrowLeft'); check((await cur()) === 1, 'Left arrow should go back');
    await page.keyboard.press('ArrowDown'); check((await cur()) === 2, 'Down arrow should move on');
    await page.keyboard.press('n'); check((await sess(page)).notes === 1, 'N should mark the sentence');
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 300); await page.waitForTimeout(40);
    await page.mouse.wheel(0, 300); await page.waitForTimeout(40); // same gesture: still one step
    check((await cur()) === 3, 'a wheel gesture should move exactly one sentence, got ' + (await cur()));
    await page.waitForTimeout(260);
    await page.mouse.wheel(0, -200); await page.waitForTimeout(260);
    check((await cur()) === 2, 'wheel up should go back one sentence');
    await page.click('.chunk[data-i="0"]'); check((await sess(page)).notes === 2 && (await cur()) === 2, 'clicking a read sentence should mark it');
    await page.keyboard.press('d'); check(await page.isVisible('#sheet'), 'D should open the drift sheet');
    await page.keyboard.press('Enter'); check(!(await page.isVisible('#sheet')), 'Enter on the focused sheet button should close it');
    await page.waitForTimeout(300);
    await shot(page, '22-desktop-reader.png');
    await ctx.close();
  }
  // reduced motion: the replay waits to be asked
  {
    const { ctx, page } = await newPage(browser, { reduced: true });
    await page.click('#start-sample');
    for (let i = 0; i < 9; i++) { await tick(page, 3500); await page.click('#next'); if (await page.isVisible('#sheet')) await page.click('#ans-on'); }
    await page.click('#stop');
    await page.waitForTimeout(1500);
    check((await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 0, 'with reduced motion the replay should not start by itself');
    await page.click('#replay-btn');
    await page.waitForTimeout(300);
    check((await page.evaluate(() => document.querySelectorAll('#mini .m.now').length)) === 1, 'the Replay button should still work');
    await ctx.close();
  }
  // storage that throws: the page still works
  {
    const { ctx, page } = await newPage(browser, { init: () => { const boom = () => { throw new Error('storage disabled'); }; Object.defineProperty(window, 'localStorage', { configurable: true, get: () => ({ getItem: boom, setItem: boom, removeItem: boom }) }); } });
    await page.click('#start-sample');
    for (let i = 0; i < 9; i++) { await tick(page, 3500); await page.click('#next'); if (await page.isVisible('#sheet')) await page.click('#ans-on'); }
    await page.click('#stop');
    await page.waitForTimeout(300);
    check((await viewOf(page)) === 'results' && /sentences/.test(await text(page, '#res-sub')), 'with storage disabled a session should still finish');
    await ctx.close();
  }
  // odd and hostile pasted text
  {
    const { ctx, page } = await newPage(browser, {});
    const paste = async (t) => { if ((await viewOf(page)) !== 'paste') await page.click('#open-paste'); await page.fill('#paste-text', t); await page.click('#paste-start'); await page.waitForTimeout(200); return viewOf(page); };
    const leave = async () => { await page.click('#stop'); await page.waitForTimeout(100); if ((await viewOf(page)) === 'results') { await page.evaluate(() => { const r = document.getElementById('results'); r.scrollTop = r.scrollHeight; }); await page.click('#res-home'); } };

    check((await paste('これは日本語の文章です。スペースがありません。文は短いです。')) === 'paste' && /needs at least twelve/.test(await text(page, '#paste-msg')), 'text without spaces should be declined with a reason, not crash');

    const hostile = proseOf(12) + ' <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> <b>bold?</b> &amp; "quotes" \'single\' ' + proseOf(3);
    check((await paste(hostile)) === 'reader', 'hostile text should still open');
    const h = await page.evaluate(() => ({ els: document.querySelectorAll('#text img, #text script, #text b').length, xss: window.__xss, shown: document.getElementById('text').textContent.includes('<img src=x onerror=') }));
    check(h.els === 0 && h.xss === undefined && h.shown, 'pasted HTML must be shown as text, never run: ' + JSON.stringify(h));
    for (let i = 0; i < 16; i++) { await tick(page, 3000); await page.click('#next'); if (await page.isVisible('#sheet')) await page.click('#ans-on'); if ((await viewOf(page)) !== 'reader') break; }
    await page.waitForTimeout(200);
    if ((await viewOf(page)) === 'reader') await page.click('#stop');
    await page.waitForTimeout(200);
    const h2 = await page.evaluate(() => ({ els: document.querySelectorAll('#results img, #results script, #results b').length, xss: window.__xss }));
    check(h2.els === 0 && h2.xss === undefined, 'hostile text must stay inert in the results too');
    await page.evaluate(() => { const r = document.getElementById('results'); r.scrollTop = r.scrollHeight; });
    await page.click('#res-home');

    const mixed = 'Dr. Müller paid €3.5 million on 12.03.2024 — e.g. for “Projekt Ä”. 😀 Emoji end a sentence here! Visit https://example.org/a.b?c=d for more. ' + proseOf(11) + '\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\n' + Array.from({ length: 300 }, (_, i) => 'word' + i).join(' ') + '.';
    check((await paste(mixed)) === 'reader', 'mixed text should open');
    const m = await page.evaluate(() => { const c = window.__sr.session.chunks; return { first: c[0].text, n: c.length, table: c.filter((x) => x.kind === 'block').length, longest: Math.max(...c.map((x) => x.words)) }; });
    check(/^Dr\. Müller paid €3\.5 million on 12\.03\.2024/.test(m.first) && m.table === 1 && m.longest === 300, 'abbreviations, dates, a table and a 300-word sentence should each be one step: ' + JSON.stringify(m));
    await noOverflow(page, 'mixed text in reader');
    await leave();

    // a long text stays quick
    check((await paste(proseOf(1500))) === 'reader', 'a 1,500-sentence text should open');
    const perf = await page.evaluate(() => {
      const next = document.getElementById('next');
      const t0 = performance.now();
      let asked = 0;
      for (let i = 0; i < 400; i++) { window.__t += 2500 + (i % 7) * 300; next.click(); const s = document.getElementById('ans-on'); if (s && !document.getElementById('sheet').hidden) { s.click(); asked++; } }
      return { ms: (performance.now() - t0) / 400, cur: window.__sr.session.cur, asked };
    });
    check(perf.cur >= 395 && perf.ms < 25, 'long text: each step should stay under 25 ms: ' + JSON.stringify(perf));
    console.log(`  long text: ${perf.ms.toFixed(1)} ms per sentence over 400 sentences, ${perf.asked} questions`);
    await page.click('#stop');
    await page.waitForTimeout(400);
    check((await viewOf(page)) === 'results' && (await page.evaluate(() => document.querySelector('#res-trace .trace-scroll').scrollWidth > document.querySelector('#res-trace .trace-scroll').clientWidth)), 'a long session should give a chart that scrolls sideways inside its own box');
    await noOverflow(page, 'long results');
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ D */
function contrast(a, b) {
  const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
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
      const unnamed = Array.from(document.querySelectorAll('button, a[href]')).filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label'))).map((b) => b.id || b.outerHTML.slice(0, 40));
      const unlabelled = Array.from(document.querySelectorAll('input, textarea, select')).filter((i) => !(i.id && document.querySelector(`label[for="${i.id}"]`)) && !i.getAttribute('aria-label') && !i.closest('label')).map((i) => i.id || i.outerHTML.slice(0, 40));
      return { dup, unnamed, unlabelled, lang: document.documentElement.lang, title: document.title };
    });
    check(a.dup.length === 0, label + ': duplicate ids ' + a.dup);
    check(a.unnamed.length === 0, label + ': controls without a name ' + a.unnamed);
    check(a.unlabelled.length === 0, label + ': form fields without a label ' + a.unlabelled);
    check(a.lang === 'en' && a.title === 'Still Reading?', label + ': language or title missing');
  };
  await audit('home');
  await page.click('#start-sample');
  for (let i = 0; i < 9; i++) { await tick(page, 3500); await page.click('#next'); if (await page.isVisible('#sheet')) { await audit('reader with sheet'); await page.click('#ans-on'); } }
  await audit('reader');
  await page.click('#stop');
  await page.waitForTimeout(300);
  await audit('results');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(150);
  await shot(page, '23-results-dark.png');
  await ctx.close();

  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'style.css'), 'utf8');
  const block = (re) => { const out = {}; const m = css.match(re); for (const t of m[1].matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) out[t[1]] = t[2]; return out; };
  const light = block(/:root \{([\s\S]*?)\n\}/);
  const dark = block(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/);
  const pairs = [['ink', 'paper', 7], ['ink', 'surface', 7], ['muted', 'paper', 4.5], ['muted', 'surface', 4.5], ['ink-read', 'paper', 4.5], ['off', 'paper', 4.5], ['off', 'surface', 3], ['bar', 'surface', 3], ['cta-ink', 'cta', 7], ['note', 'paper', 3], ['focus', 'paper', 3]];
  for (const [name, tokens] of [['light', light], ['dark', dark]]) {
    for (const [fg, bg, min] of pairs) {
      const r = contrast(tokens[fg], tokens[bg]);
      check(r >= min, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
    }
  }
  console.log(`  contrast, light: text ${contrast(light.ink, light.paper).toFixed(1)}:1, secondary ${contrast(light.muted, light.paper).toFixed(1)}:1; dark: text ${contrast(dark.ink, dark.paper).toFixed(1)}:1, secondary ${contrast(dark.muted, dark.paper).toFixed(1)}:1`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const only = process.argv[2];
  for (const [k, fn] of [['A', scenarioA], ['B', scenarioB], ['C', scenarioC], ['D', scenarioD]]) if (!only || only.includes(k)) await fn(browser);
  await browser.close();
  console.log(`\n${checks} checks, ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
