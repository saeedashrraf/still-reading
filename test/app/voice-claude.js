// Reading aloud with Claude's voice: a paragraph at a time with the highlight following each line, Pause, the
// voices and speed in the settings, and a tap moving the voice. The page's own speech is removed and window.claude
// gives only a stand-in `tts` that reports each line after a short timer (or waits while window.__tts.hold is set).
'use strict';
const { shot, noOverflow, viewOf } = require('../helpers/app.js');
const { opener, st } = require('../helpers/app-voice.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const open = opener(browser);
  console.log('E: reading aloud');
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
    window.__tts.hold = true; // keep the voice on its first line while the button is checked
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
  await page.waitForTimeout(330); // the stand-in reads a line every 60 ms: time to finish the first paragraph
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
};
