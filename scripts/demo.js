/* node scripts/demo.js [probe] — films the demo: a simulated reader uses the real page, Claude is a stand-in.
 * Writes JPEG frames and one list per scene to demo/frames; make-demo.sh turns them into an mp4. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../build/tools.js').playwright();
const core = require('../test/helpers/core.js');
const file = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
const out = path.join(__dirname, '..', 'demo', 'frames');
const probe = process.argv[2] === 'probe';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const ANSWER = `Jet lag happens because the clock inside your body is still set to the place you left.

That clock sits in the brain and runs on a cycle of about a day. It decides when you feel sleepy, hungry and alert. Daylight is what keeps it on time, mainly through light reaching your eyes in the morning and evening.

A long flight moves you faster than the clock can follow. It shifts by only about an hour a day. So after crossing six time zones your body may need most of a week to catch up. Until then it asks for sleep at lunch and for dinner at three in the night.

Flying east is usually harder than flying west. Going east you must fall asleep earlier than your body wants. Going west you only have to stay up late, which most people find easier.

Three things help the clock move. Get outside in daylight at your destination, above all in the morning after an eastward flight. Eat and sleep on local time from the first day. Keep naps short, under half an hour, so you are still tired at night.

I cannot check current medical advice from here, so ask a doctor before using sleep aids.`;

// Stand-in replies, written by hand for this one text.
const NOTES = {
  'Jet lag happens': 'Jet lag: the body clock is still set to the place you left.',
  'It shifts by only': 'The body clock shifts by only about an hour a day.',
  'So after crossing': 'Six time zones can take most of a week to adjust to.',
  'Get outside in daylight': 'After flying east, get morning daylight at the destination.',
};
const QUIZ = {
  'That clock sits': {
    question: 'How long is one cycle of the body clock?',
    options: ['About a day', 'About a week', 'About an hour'],
    answer: 0,
  },
  'Daylight is what': {
    question: 'What keeps the body clock on time?',
    options: ['Daylight reaching the eyes', 'Regular meals', 'Room temperature'],
    answer: 0,
  },
  'So after crossing': {
    question: 'After six time zones, how long may the body need?',
    options: ['Most of a week', 'One night', 'A month'],
    answer: 0,
  },
  'Until then it asks': {
    question: 'What does the body ask for at lunch until it catches up?',
    options: ['Sleep', 'Exercise', 'Coffee'],
    answer: 0,
  },
  'Going west you only': {
    question: 'Why is flying west easier?',
    options: ['You only have to stay up late', 'Flights are shorter', 'There is more daylight'],
    answer: 0,
  },
  'Going east you must': {
    question: 'What must you do after flying east?',
    options: ['Fall asleep earlier than your body wants', 'Stay up late', 'Skip breakfast'],
    answer: 0,
  },
  'Get outside in daylight': {
    question: 'When does daylight help most after flying east?',
    options: ['In the morning', 'At noon', 'In the evening'],
    answer: 0,
  },
  'Keep naps short': {
    question: 'How long should naps stay?',
    options: ['Under half an hour', 'About two hours', 'As long as you like'],
    answer: 0,
  },
  'I cannot check': {
    question: 'What should you do before using sleep aids?',
    options: ['Ask a doctor', 'Try a double dose', 'Wait a week'],
    answer: 0,
  },
  'Jet lag happens': {
    question: 'Why does jet lag happen?',
    options: ['The body clock is still on home time', 'Cabin air is dry', 'Flights are noisy'],
    answer: 0,
  },
};
const PROFILE =
  'You mark concrete numbers and things to do, and pass over background. The pattern is clear.\n- Lead with the answer.\n- Give the number early.\n- Put steps in the order to do them.\n- Keep background to one sentence.';

function platform(arg) {
  window.__t = 1000;
  window.__srNow = () => window.__t;
  localStorage.setItem('still-reading:v1', JSON.stringify(arg.seed));
  const find = (table, text) => {
    for (const k of Object.keys(table)) if (text.startsWith(k)) return table[k];
    return null;
  };
  const sample = async (input, o) => {
    const textIn = typeof input === 'string' ? input : input[input.length - 1].content;
    let outText;
    if (textIn.includes('array of strings')) {
      const marked = Array.from(textIn.matchAll(/^\s+marked: (.*)$/gm)).map((m) => m[1]);
      outText = JSON.stringify(marked.map((s) => find(arg.notes, s) || s));
    } else if (textIn.includes('Reply with JSON only')) {
      const targets = Array.from(textIn.split('TARGETS:')[1].matchAll(/^\d+\. (.*)$/gm)).map((m) => m[1]);
      outText = JSON.stringify(
        targets.map((s, k) =>
          Object.assign(
            { target: k + 1 },
            find(arg.quiz, s) || {
              question: 'What does this sentence say?',
              options: ['What it says', 'Something else', 'Nothing'],
              answer: 0,
            },
          ),
        ),
      );
    } else if (textIn.includes('Say it another way'))
      outText =
        'Your body runs on an inner clock, and sunlight is what sets it. Morning and evening light matter most.';
    else if (textIn.includes('Write a short profile')) outText = arg.profile;
    else outText = arg.answer;
    if (o && o.onText) o.onText({ text: outText });
    await new Promise((r) => setTimeout(r, 30));
    return { text: outText, truncated: false };
  };
  window.claude = { use: (name) => Promise.resolve(name === 'sample' ? sample : null) };
}

(async () => {
  const mu = Math.log(60 / 250);
  const day = 86400000;
  const now = Date.now();
  const seed = {
    rev: 1,
    sessions: 6,
    pace: { mu, sigma: 0.24 },
    quiz: { onRight: 9, onTotal: 11, offRight: 1, offTotal: 4 },
    history: [0, 1, 2, 3, 4, 5].map((k) => ({
      t: now - (6 - k) * day,
      source: 'ask',
      n: 30 + k,
      timed: 28 + k,
      wpm: 244 + 3 * k,
      off: k % 2 ? 3 : 0,
      firstOff: k % 2 ? 0.5 + 0.05 * k : null,
      notes: k < 5 ? 2 : 1,
      rephrased: k === 2 ? 1 : 0,
      nw: k < 5 ? 34 : 15,
      ow: 330 + 10 * k,
      oc: 26 + k,
      passed: [],
    })),
    notes: Array.from({ length: 11 }, (_, k) => ({
      id: 's' + Math.floor(k / 2) + '-' + k,
      t: now - (6 - Math.floor(k / 2)) * day,
      title: 'Earlier reading',
      si: k,
      src: 'An earlier marked sentence.',
      note: 'An earlier note.',
    })),
    profile: { text: PROFILE, count: 11, t: now - day },
  };
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({
    viewport: { width: 405, height: 720 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: 'light',
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.addInitScript(platform, { seed, answer: ANSWER, notes: NOTES, quiz: QUIZ, profile: PROFILE });
  await page.goto(file);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.style.cssText =
      'position:fixed;left:0;top:0;right:0;height:92px;background:#15181D;color:#F5F6F7;display:flex;flex-direction:column;justify-content:center;gap:5px;padding:0 18px;z-index:99;font-family:Inter,Arial,sans-serif';
    bar.innerHTML =
      '<div id="demo-cap" style="font-weight:700;font-size:17px;line-height:1.25"></div><div style="font-size:11.5px;color:#A3A9B3">Demo run: simulated reader, stand-in for Claude</div>';
    document.body.appendChild(bar);
    document.getElementById('app').style.cssText = 'height:calc(100% - 92px);margin-top:92px';
  });

  const scenes = [];
  let cur = null;
  const scene = (name) => {
    cur = { name, frames: [] };
    scenes.push(cur);
  };
  const cap = (t) =>
    page.evaluate((x) => {
      document.getElementById('demo-cap').textContent = x;
    }, t);
  const frame = async (dur, settle) => {
    await page.waitForTimeout(settle === undefined ? 380 : settle);
    const f = path.join(
      out,
      `${String(scenes.length).padStart(2, '0')}-${cur.name}-${String(cur.frames.length).padStart(3, '0')}.jpg`,
    );
    await page.screenshot({ path: f, type: 'jpeg', quality: 92 });
    cur.frames.push({ f, dur });
  };
  const sess = () =>
    page.evaluate(() => ({
      cur: window.__sr.session.cur,
      maxSeen: window.__sr.session.maxSeen,
      n: window.__sr.session.chunks.length,
    }));
  const tick = (ms) =>
    page.evaluate((m) => {
      window.__t += m;
    }, ms);
  const view = () =>
    page.evaluate(() =>
      ['home', 'paste', 'writing', 'reader', 'results'].find((v) => !document.getElementById(v).hidden),
    );

  scene('home');
  await cap('Still Reading? A reader that notices when you stop reading.');
  await frame(3.6);

  scene('ask');
  await cap('Ask Claude, and say how long you have.');
  await page.fill('#ask-text', 'Why do we get jet lag?');
  await frame(1.6);
  await page.tap('#ask-form .seg[data-seconds="60"]');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await frame(2.2);
  await page.click('#ask-start');
  await page.waitForTimeout(500);

  scene('read');
  const info = await page.evaluate(() =>
    window.__sr.session.chunks.map((c) => ({ load: c.load, text: c.text.slice(0, 26), kind: c.kind })),
  );
  const med = core.median(info.map((c) => c.load));
  if (probe) console.log(info.map((c, i) => i + ' ' + c.text).join('\n'));
  const rng = core.mulberry32(11);
  const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const normal = (i) => 350 + 1000 * Math.exp(mu + Math.log(info[i].load) + 0.14 * gauss());
  const rushed = () => 350 + 1000 * Math.exp(mu + Math.log(med) + Math.log(0.5) + 0.15 * gauss());
  const RUSH = new Set([7, 8, 9, 10]);
  const MARK = new Set([0, 6, 12]);
  let wentBack = false,
    simplerDone = false,
    guard = 0;
  await cap('The answer opens one sentence at a time. It says how long it should take you.');
  await frame(3.0);
  await cap('One sentence per swipe. Tap a sentence to mark it for your notes.');
  while (guard++ < 80 && (await view()) === 'reader') {
    const st = await sess();
    const first = st.cur > st.maxSeen;
    if (first && MARK.has(st.cur)) {
      await page.tap(`.chunk[data-i="${st.cur}"]`);
      await frame(1.0, 250);
    }
    if (st.cur === 3 && !simplerDone) {
      simplerDone = true;
      await cap('Stuck on a sentence? Claude says it in plainer words.');
      await page.tap('#simpler');
      await frame(3.4, 450);
      await page.tap('#ex-close');
      await cap('One sentence per swipe. Tap a sentence to mark it for your notes.');
      continue;
    }
    const rush = RUSH.has(st.cur) && first && !wentBack;
    if (rush && st.cur === 7) await cap('Now the thumb keeps going while the mind is elsewhere…');
    if (first && wentBack && st.cur === 11) await cap('This time with the mind on it, and on to the end.');
    const ms = rush ? rushed() : normal(st.cur);
    await frame(rush ? 0.3 : Math.max(0.5, Math.min(1.0, (ms / 1000) * 0.2)), rush ? 200 : 380);
    await tick(ms);
    await page.click('#next');
    await page.waitForTimeout(80);
    if (await page.isVisible('#sheet')) {
      if (rush || RUSH.has(st.cur)) {
        await cap('Several sentences too fast for what they hold: it asks.');
        await frame(2.8, 450);
        await page.tap('#ans-off');
        await cap('It offers to take you back to where you lost it.');
        await frame(3.0, 450);
        wentBack = true;
        await page.tap('#rw-back');
        await cap('Back near the sentence where the pace broke away.');
      } else await page.tap('#ans-on');
    }
  }

  scene('result');
  await cap('Asked for a minute. Predicted for this reader, and what it took.');
  await page.waitForTimeout(500);
  if (probe)
    console.log(
      await page.evaluate(() => document.getElementById('res-sub').textContent),
      JSON.stringify(
        await page.evaluate(() => ({
          runs: window.__sr.result.d.runs,
          notes: window.__sr.result.notes.map((n) => n.note),
          targets: null,
        })),
      ),
    );
  await frame(4.2, 300);

  scene('replay');
  await cap('Then your own reading plays back over the page.');
  await page.evaluate(() => {
    document.getElementById('res-replay').scrollIntoView();
    document.getElementById('results').scrollTop -= 8;
  });
  await page.tap('#replay-btn');
  for (let k = 0; k < (probe ? 6 : 44); k++) {
    await frame(0.3, 290);
  }

  scene('notes');
  await cap('Your marks come back as notes you can copy or save.');
  await page.evaluate(() => {
    document.getElementById('res-notes').scrollIntoView();
    document.getElementById('results').scrollTop -= 8;
  });
  await frame(4.6);

  scene('check');
  await cap('Three questions check what actually stuck.');
  await page.evaluate(() => {
    document.getElementById('res-quiz').scrollIntoView();
    document.getElementById('results').scrollTop -= 8;
  });
  await frame(2.2);
  await page.tap('#quiz-start');
  await page.waitForTimeout(250);
  const nq = await page.evaluate(() => (document.querySelector('#res-quiz .which') || {}).textContent || '');
  const total = Number((nq.match(/of (\d)/) || [0, 3])[1]);
  for (let q = 0; q < total; q++) {
    await page.evaluate(() => {
      document.getElementById('res-quiz').scrollIntoView();
      document.getElementById('results').scrollTop -= 8;
    });
    await frame(q === 0 ? 2.4 : 1.3);
    const opts = await page.$$('#res-quiz .opt');
    const right = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#res-quiz .opt')).findIndex((b) =>
        /^(About a day|Daylight reaching|Most of a week|Sleep$|You only have|Fall asleep earlier|In the morning|Under half|Ask a doctor|The body clock is still)/.test(
          b.textContent,
        ),
      ),
    );
    const off = await page.evaluate(() => {
      const r = window.__sr.result;
      return null;
    });
    await opts[q === 1 ? (right + 1) % 3 : right].tap();
    await frame(q === 1 ? 3.2 : 1.6, 250);
    await page.tap('#quiz-next');
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => {
    document.getElementById('res-quiz').scrollIntoView();
    document.getElementById('results').scrollTop -= 8;
  });
  await cap('It tallies followed sentences against flagged ones, across sessions.');
  await frame(3.6);

  scene('profile');
  await cap('Over time it learns how you read, and Claude writes to fit.');
  await page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await page.tap('#res-home');
  await page.evaluate(() => {
    document.getElementById('profile').scrollIntoView();
    document.getElementById('home').scrollTop -= 8;
  });
  await frame(5.0);

  scene('end');
  await cap('Open Still Reading? in Claude and read something real.');
  await page.evaluate(() => {
    document.getElementById('home').scrollTop = 0;
  });
  await frame(3.4);

  await browser.close();
  let totalDur = 0;
  scenes.forEach((s, k) => {
    const lines = ['ffconcat version 1.0'];
    for (const fr of s.frames) {
      lines.push(`file '${fr.f}'`, `duration ${fr.dur.toFixed(3)}`);
      totalDur += fr.dur;
    }
    lines.push(`file '${s.frames[s.frames.length - 1].f}'`);
    fs.writeFileSync(path.join(out, `${String(k + 1).padStart(2, '0')}-${s.name}.txt`), lines.join('\n') + '\n');
  });
  console.log(
    scenes
      .map((s) => `${s.name}: ${s.frames.length} frames, ${s.frames.reduce((a, f) => a + f.dur, 0).toFixed(1)} s`)
      .join('\n'),
  );
  console.log('total', totalDur.toFixed(1), 's');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
