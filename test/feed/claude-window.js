// Claude through the subscription: a claude.ai window opened with the request and the post filled in and nothing
// sent from here, a link to tap when the window is blocked, and the small window that waits for the answer.
// Continues from full-text.js. Puts in the page the stand-ins the next files use too: window.__srClaude for the
// API (records window.__calls; claude-haiku-4-5 is "not found", window.__mode = 'badkey' refuses the key), and
// window.open and navigator.clipboard (records window.__opened and window.__wrote; window.__clipDenied refuses).
'use strict';
const path = require('node:path');
const { sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, postText } = shared;
  // the stand-in API, for the key way in claude-key.js; nothing reaches it in this file
  await page.evaluate(() => {
    window.__calls = [];
    window.__mode = 'ok';
    window.__srClaude = async (body, key) => {
      window.__calls.push({ model: body.model, key, text: body.messages[0].content });
      if (window.__mode === 'badkey')
        return {
          status: 401,
          text: '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
        };
      if (body.model === 'claude-haiku-4-5')
        return {
          status: 404,
          text: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-haiku-4-5"}}',
        };
      const kind = /^Summarize/.test(body.messages[0].content)
        ? 'Short version of it. Second short sentence.'
        : /plainer words/.test(body.messages[0].content)
          ? 'Easy words for it.'
          : 'A clean rewrite of it.';
      return { status: 200, text: JSON.stringify({ content: [{ type: 'text', text: kind }] }) };
    };
  });
  // the subscription way: window.open and the clipboard are recorded instead of opening or copying anything
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (u, n, f) => {
      window.__opened.push({ u, n, f });
      return window.__noWindow ? null : {};
    };
    window.__clip = '';
    window.__clipDenied = false;
    window.__wrote = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (x) => {
          window.__wrote.push(x);
          window.__clip = x;
        },
        readText: async () => {
          if (window.__clipDenied) throw new Error('denied');
          return window.__clip;
        },
      },
    });
  });
  const mini0 = () =>
    sh(page, (r) => {
      const m = r.querySelector('.mini');
      return {
        open: !m.hidden,
        text: m.hidden ? '' : m.querySelector('.body').textContent,
        paste: !!m.querySelector('[data-id="mini-paste"]'),
        box: !!m.querySelector('textarea') && !m.querySelector('textarea').hidden,
        n: m.querySelectorAll('.s').length,
        head: m.hidden ? '' : m.querySelector('.head b').textContent,
      };
    });
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  check(
    await sh(
      page,
      (r) =>
        /runs on your Claude subscription/.test(r.querySelector('.sheet p').textContent) &&
        /API key instead/.test(r.querySelector('.sheet [data-id="mode"]').textContent) &&
        !r.querySelector('.sheet [data-id="forget"]'),
    ),
    'Claude should use the subscription unless told otherwise',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '41-feed-claude-sub.png') });
  await sh(page, (r) => r.querySelector('.sheet [data-id="simple"]').click());
  let op = await page.evaluate(() => ({ o: window.__opened, calls: window.__calls.length }));
  const q = op.o[0] ? decodeURIComponent(op.o[0].u.split('?q=')[1] || '') : '';
  check(
    op.o.length === 1 &&
      op.o[0].u.startsWith('https://claude.ai/new?q=') &&
      op.o[0].n === 'still-reading-claude' &&
      /popup=yes,width=440/.test(op.o[0].f) &&
      /^Say what the post says in plainer words/.test(q) &&
      /<post author="Person 1">\nPost number 1 says[\s\S]*<\/post>$/.test(q) &&
      op.calls === 0,
    'Simplify should open Claude with the request and the post filled in, and send nothing itself: ' + q.slice(0, 80),
  );
  check(
    (await sh(page, (r) => {
      const a = r.querySelectorAll('.post')[1].querySelector('.alt');
      return (
        /Opened in Claude\. Press send there and read the answer there/.test(a.textContent) &&
        a.querySelector('a').target === 'still-reading-claude' &&
        r.querySelector('.sheet').hidden
      );
    })) && /^Post number 1 says/.test(await postText(1)),
    'the post should stay as it is, with a note and a link to open Claude again',
  );
  check(!(await mini0()).open, 'nothing should wait over the feed unless you ask to bring the answer back');
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="bring"]').click());
  let m0 = await mini0();
  check(
    m0.open &&
      m0.paste &&
      /Waiting for Claude's answer/.test(m0.text) &&
      (await page.evaluate(
        () => window.__wrote.length === 1 && window.__wrote[0].startsWith('Say what the post says'),
      )),
    'a small window should wait for the answer, with the request on the clipboard: ' + JSON.stringify(m0),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '42-feed-waiting.png') });
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(60);
  check(
    /still the request, not Claude's answer/.test((await mini0()).text) && (await mini0()).paste,
    'pasting before copying the answer should be caught, since the clipboard still holds the request',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
  await page.evaluate(() => {
    window.__noWindow = true;
  });
  await sh(page, (r) => r.querySelectorAll('.post')[0].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="summary"]').click());
  check(
    await sh(page, (r) => {
      const a = r.querySelectorAll('.post')[0].querySelector('.alt');
      return (
        /did not open Claude by itself/.test(a.textContent) &&
        a.querySelector('a').textContent === 'Open Claude' &&
        a.querySelector('a').href.startsWith('https://claude.ai/new?q=Summarize')
      );
    }),
    'when the browser blocks the window there should be a plain link to tap',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="rewrite"]').click());
  check(
    (await page.evaluate(() => window.__opened[2].u.length)) < 9000 &&
      /^Rewrite the post/.test(decodeURIComponent(await page.evaluate(() => window.__opened[2].u.split('?q=')[1]))),
    'Rewrite should carry its own request, in a link of a safe length',
  );
  Object.assign(shared, { m0, mini0 });
};
