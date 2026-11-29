// Notes without Claude: the marked sentences listed as written, no Write or Save buttons, Copy, and the reading saved
// with its notes in browser storage. Uses the results page and `res` left by results.js.
'use strict';
const { noOverflow, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, res } = shared;
  const notes = await page.evaluate(() => ({
    items: Array.from(document.querySelectorAll('#res-notes .notes-list li .n')).map((e) => e.textContent),
    write:
      !!document.getElementById('notes-write') &&
      getComputedStyle(document.getElementById('notes-write')).display !== 'none',
    save: getComputedStyle(document.getElementById('notes-save')).display !== 'none',
    line: document.querySelector('#res-notes .note').textContent,
  }));
  check(
    notes.items.length === 2 &&
      notes.items[0] ===
        'You know the moment. Your eyes reach the bottom of the page and you realise that nothing on it went in.',
    'notes should list the two marked sentences as written: ' + JSON.stringify(notes.items),
  );
  check(!notes.write && !notes.save, 'without Claude and file saving, those buttons should be hidden');
  check(/in this browser only/.test(notes.line), 'storage line should say browser only: ' + notes.line);
  await page.click('#notes-copy');
  await page.waitForTimeout(150); // the clipboard answers asynchronously; headless Chrome may refuse
  check(
    /Copied\.|blocked here/.test(await text(page, '#notes-msg')),
    'copy should report what happened: ' + (await text(page, '#notes-msg')),
  );
  check(
    res.store.notes.length === 2 &&
      res.store.history.length === 1 &&
      res.store.history[0].notes === 2 &&
      res.store.history[0].passed.length === 6,
    'session should be saved with its notes: ' + JSON.stringify(res.store.history),
  );
  await noOverflow(page, 'results');
};
