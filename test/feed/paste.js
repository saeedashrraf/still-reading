// Pasting Claude's answer back with one tap: read in the small window as plain sentences, shown again without
// opening Claude, and pasted by hand when the clipboard is refused. Continues from claude-window.js.
'use strict';
const path = require('node:path');
const { st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { page, m0, mini0, tap } = shared;
  // Claude's answer, as if copied from the claude.ai window
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="bring"]').click());
  await page.evaluate(() => {
    window.__clip =
      '## Rewritten\n\n**A clean** rewrite from Claude itself. It has a second sentence.\n- And a third as a bullet.';
  });
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(80);
  m0 = await mini0();
  check(
    m0.open &&
      m0.head === 'Rewritten by Claude' &&
      m0.n === 4 &&
      /^Rewritten\s*A clean rewrite from Claude itself\./.test(m0.text.trim()) &&
      !/[*#]/.test(m0.text) &&
      (await page.evaluate(() => window.__calls.length)) === 0,
    'the pasted answer should show in the small window as plain sentences, with nothing sent from here: ' +
      JSON.stringify(m0),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '43-feed-pasted.png') });
  const bP = (await st(page)).blips;
  await tap(2);
  await tap(2);
  check(
    (await sh(page, (r) => r.querySelector('.mini .s.cur').textContent === 'A clean rewrite from Claude itself.')) &&
      (await st(page)).blips === bP + 2,
    'and Next should read it sentence by sentence with the clicks',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
  const nOpen = await page.evaluate(() => window.__opened.length);
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="rewrite"]').click());
  check(
    (await mini0()).n === 4 && (await page.evaluate(() => window.__opened.length)) === nOpen,
    'an answer already brought back should show again without opening Claude',
  );
  // a browser that will not hand over the clipboard: paste by hand into a box
  await page.evaluate(() => {
    window.__clipDenied = true;
  });
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-simple"]').click());
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(80);
  check(
    (await mini0()).box && /Paste the answer into the box/.test((await mini0()).text),
    'when the clipboard cannot be read there should be a box to paste into',
  );
  await sh(page, (r) => {
    r.querySelector('.mini textarea').value = 'Typed in by hand. Works too.';
    r.querySelector('.mini [data-id="mini-use"]').click();
  });
  check(
    (await mini0()).n === 2 && (await mini0()).head === 'Simpler wording by Claude',
    'text pasted by hand should be taken the same way',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
};
