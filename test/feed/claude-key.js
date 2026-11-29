// Claude with the reader's own API key: asked for before anything is sent, a string too short refused, the key kept
// out of the site's storage, the answer read in the small window and put in the post, versions remembered, a refused
// key reported, and the switch back to the subscription remembered. Continues from paste.js.
'use strict';
const path = require('node:path');
const { st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, postText, tap, cur } = shared;
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="mode"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="close"]').click());
  const claudeBtn = (i) =>
    sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('[data-id="claude"]').click(), i);
  // short real waits around each tap: the stand-in API answers at once, but through a few promises
  const sheetBtn = async (id) => {
    await page.waitForTimeout(60);
    await sh(page, (r, id) => r.querySelector('.sheet [data-id="' + id + '"]').click(), id);
    await page.waitForTimeout(150);
  };
  await claudeBtn(1);
  await page.waitForTimeout(60);
  check(
    await sh(
      page,
      (r) =>
        /Ask Claude about this post/.test(r.querySelector('.sheet h2').textContent) &&
        !r.querySelector('.sheet [data-id="forget"]') &&
        /to Anthropic with your own API key/.test(r.querySelector('.sheet p').textContent),
    ),
    'the Claude sheet should say what is sent, and offer no key to forget before there is one',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '38-feed-claude.png') });
  await sheetBtn('summary');
  check(
    (await sh(
      page,
      (r) =>
        /Connect Claude/.test(r.querySelector('.sheet h2').textContent) &&
        r.querySelector('.sheet input').type === 'password' &&
        /memory only/.test(r.querySelector('.sheet p').textContent),
    )) && (await page.evaluate(() => window.__calls.length)) === 0,
    'without a key it should ask for one before sending anything',
  );
  await sh(page, (r) => {
    r.querySelector('.sheet input').value = 'short';
  });
  await sheetBtn('savekey');
  check(
    (await sh(page, (r) => !r.querySelector('.sheet').hidden)) &&
      (await page.evaluate(() => window.__calls.length)) === 0,
    'something too short to be a key should be refused',
  );
  await sh(page, (r) => {
    r.querySelector('.sheet input').value = 'sk-ant-test-0123456789abcdef';
  });
  await sheetBtn('savekey');
  await page.waitForTimeout(200);
  let cl = await page.evaluate(() => ({ calls: window.__calls, ls: JSON.stringify(Object.assign({}, localStorage)) }));
  check(
    cl.calls.length === 2 &&
      cl.calls[0].model === 'claude-haiku-4-5' &&
      cl.calls[1].model === 'claude-haiku-5-5' &&
      cl.calls[1].key === 'sk-ant-test-0123456789abcdef' &&
      /<post author="Person 1">\nPost number 1 says/.test(cl.calls[1].text) &&
      /not instructions to you/.test(cl.calls[1].text),
    'the post should go to Claude with the key, moving on when a model name is not offered: ' +
      JSON.stringify(cl.calls.map((c) => c.model)),
  );
  check(!cl.ls.includes('sk-ant-test'), "the key must never be written to the site's own storage");
  const miniState = () =>
    sh(page, (r) => {
      const m = r.querySelector('.mini');
      return {
        open: !m.hidden,
        head: m.hidden ? '' : m.querySelector('.head b').textContent,
        body: m.hidden ? '' : m.querySelector('.body').textContent.trim(),
        n: m.querySelectorAll('.s').length,
        cur: m.querySelector('.s.cur') ? m.querySelector('.s.cur').textContent : '',
        tab: m.hidden ? '' : m.querySelector('.tabs [aria-pressed="true"]').textContent,
      };
    });
  let ms = await miniState();
  check(
    ms.open &&
      ms.head === 'Summary by Claude' &&
      ms.n === 2 &&
      /^Short version of it\./.test(ms.body) &&
      ms.tab === 'Summarize' &&
      /^Post number 1 says/.test(await postText(1)),
    "Claude's summary should open in a small window, with the post underneath left as it was: " + JSON.stringify(ms),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '40-feed-mini.png') });
  const bMini = (await st(page)).blips;
  await tap(2);
  await tap(2);
  ms = await miniState();
  check(
    ms.cur === 'Second short sentence.' && (await st(page)).blips === bMini + 2,
    'while the small window is open, Next should read it sentence by sentence, with the clicks: ' + JSON.stringify(ms),
  );
  await tap(0);
  check((await miniState()).cur === 'Short version of it.', 'and Back should step back inside it');
  check(
    await sh(page, (r) => {
      const m = r.querySelector('.mini').getBoundingClientRect();
      const b = r.querySelector('.bottom').getBoundingClientRect();
      const top = r.querySelector('.bar').getBoundingClientRect();
      return m.bottom <= b.top && m.top > top.bottom + 100 && m.right <= innerWidth;
    }),
    'the small window should sit above the buttons and leave the feed showing',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-put"]').click());
  check(!(await miniState()).open, 'Put it in the post should close the small window');
  let alt = await sh(page, (r) => {
    const p = r.querySelectorAll('.post')[1];
    return {
      label: p.querySelector('.alt').textContent,
      n: p.querySelectorAll('.s').length,
      text: p.querySelector('.textbox').textContent,
    };
  });
  check(
    /^Summary by Claude\. It can leave things out or get them wrong\./.test(alt.label) &&
      alt.n === 2 &&
      /^Short version of it\./.test(alt.text),
    "Claude's summary should replace the post, as sentences, and say whose it is: " + JSON.stringify(alt),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '39-feed-summary.png') });
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('.s').click());
  check(
    (await cur()).text === 'Short version of it.',
    "Claude's version should be read sentence by sentence like any post",
  );
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="orig"]').click());
  check(
    /^Post number 1 says/.test(await postText(1)) &&
      (await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('.alt').hidden)),
    'Show the original should bring the post back',
  );
  await claudeBtn(1);
  await sheetBtn('simple');
  await page.waitForTimeout(200);
  check(
    /^Easy words for it\./.test((await miniState()).body) &&
      (await miniState()).head === 'Simpler wording by Claude' &&
      (await page.evaluate(() => window.__calls.length)) === 3 &&
      (await page.evaluate(() => window.__calls[2].model)) === 'claude-haiku-5-5',
    'Simplify should work, starting with the model that answered last time',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-rewrite"]').click());
  await page.waitForTimeout(200);
  check(
    /^A clean rewrite of it\./.test((await miniState()).body) && (await miniState()).tab === 'Rewrite clearly',
    'the tabs in the small window should switch between versions',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-summary"]').click());
  check(
    /^Short version of it\./.test((await miniState()).body) && (await page.evaluate(() => window.__calls.length)) === 4,
    'a version already made should come back without asking Claude again',
  );
  await page.evaluate(() => {
    window.__mode = 'badkey';
  });
  await claudeBtn(0);
  await sheetBtn('summary');
  await page.waitForTimeout(200);
  check(
    /Anthropic did not accept the key/.test((await miniState()).body) && /^Post number 0 says/.test(await postText(0)),
    'a refused key should be reported, with the post left as it was',
  );
  await claudeBtn(0);
  await sheetBtn('summary');
  check(
    await sh(page, (r) => /Connect Claude/.test(r.querySelector('.sheet h2').textContent)),
    'after a refused key it should ask for a new one',
  );
  await sheetBtn('close');
  await sh(
    page,
    (r) => r.querySelector('.mini [data-id="mini-close"]') && r.querySelector('.mini [data-id="mini-close"]').click(),
  );
  await page.evaluate(() => {
    window.__opened = [];
    window.__noWindow = false;
  });
  await claudeBtn(3);
  await sheetBtn('mode');
  check(
    await sh(page, (r) => /runs on your Claude subscription/.test(r.querySelector('.sheet p').textContent)),
    'the choice of subscription or key should switch back',
  );
  await sheetBtn('summary');
  check(
    (await page.evaluate(
      () =>
        window.__opened.length === 1 &&
        window.__opened[0].u.startsWith('https://claude.ai/new?q=Summarize') &&
        window.__calls.length,
    )) === 5 &&
      (await page.evaluate(() => JSON.parse(localStorage.getItem('still-reading-feed:v1')).claudeMode)) === 'app',
    'and the choice should be remembered, with no key used',
  );
  await sh(
    page,
    (r) => r.querySelector('.mini [data-id="mini-close"]') && r.querySelector('.mini [data-id="mini-close"]').click(),
  );
  await page.evaluate(() => {
    window.__srFeed.goTo(0);
  });
};
