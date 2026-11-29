// The profile written by Claude from eight notes, saving all notes as one file, and how the profile shapes a new
// question until its box is unticked. Last file on the page of claude-ask.js; leaves the account database in
// `shared` as `seed` for sync.js.
'use strict';
const { shot, viewOf, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, ctx } = shared;
  // profile: eight notes are enough for Claude to describe what the reader marks
  await page.evaluate(() => {
    document.getElementById('profile').scrollIntoView();
  });
  check(
    await page.isVisible('#profile-write'),
    'with eight notes the profile button should appear: ' + (await text(page, '#profile')).slice(0, 160),
  );
  await page.tap('#profile-write');
  await page.waitForTimeout(300);
  const prof = await page.evaluate(() => ({
    text: (document.querySelector('.profile-text') || {}).textContent || '',
    all: document.getElementById('profile').textContent,
    call: window.__calls[window.__calls.length - 1],
    stored: window.__db['data/users/u_test/state'].profile,
  }));
  check(
    /marks concrete instructions and numbers/.test(prof.text) &&
      /Written by Claude from 8 of your notes/.test(prof.all),
    'profile text should appear with its source: ' + prof.all.slice(0, 200),
  );
  const markedPart = typeof prof.call === 'string' ? prof.call.split('MARKED:\n')[1].split('\n\nPASSED:')[0] : '';
  check(
    markedPart.split('\n').length === 8 &&
      markedPart.startsWith('- Bread goes stale faster') &&
      /PASSED:\n- /.test(prof.call),
    'profile request should contrast the eight marked sentences with passed ones',
  );
  check(prof.stored && prof.stored.count === 8, 'profile should be saved');
  await page.evaluate(() => {
    document.getElementById('profile').scrollIntoView();
  });
  await shot(page, '16-profile.png');
  await page.tap('#notes-all-save');
  await page.waitForTimeout(100);
  const file2 = await page.evaluate(() => window.__saved[window.__saved.length - 1]);
  check(
    file2 &&
      /^reading-notes-\d{4}-\d\d-\d\d\.md$/.test(file2.filename) &&
      file2.data.startsWith('# All reading notes\n\n## Why does bread go stale'),
    'all notes should save as one file',
  );

  // the profile now shapes a new question; unticking the box removes it
  await page.evaluate(() => {
    document.getElementById('home').scrollTop = 0;
  });
  await page.tap('#ask-form .seg[data-seconds="0"]');
  await page.fill('#ask-text', 'How do I keep basil alive?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  const withP = await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content);
  check(
    /About this reader, written from their own reading notes\. Write to fit it:\nThis reader marks concrete instructions/.test(
      withP,
    ) && !/has \d+ seconds/.test(withP),
    'a new question should carry the profile and no time limit',
  );
  await page.tap('#stop');
  await page.waitForTimeout(100);
  check((await viewOf(page)) === 'home', 'stop should return to the start page');
  await page.evaluate(() => {
    document.getElementById('use-profile').scrollIntoView();
  });
  await page.tap('#use-profile');
  await page.evaluate(() => {
    document.getElementById('home').scrollTop = 0;
  });
  await page.fill('#ask-text', 'And mint?');
  await page.click('#ask-start');
  await page.waitForTimeout(450);
  check(
    !/About this reader/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1][0].content)),
    'with the box unticked the profile should stay out',
  );
  const seed = await page.evaluate(() => window.__db);
  await ctx.close();
  Object.assign(shared, { seed });
};
