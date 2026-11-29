// The results of the asked answer: the eight marks turned into notes by Claude without another tap, saved to the
// account (window.__db) and to a Markdown file (window.__saved). Continues from help.js.
'use strict';
const { shot, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  await page.waitForTimeout(500); // the notes are asked for as the results open: let the stand-in answer
  const r = await page.evaluate(() => ({
    view: !document.getElementById('results').hidden,
    state: window.__sr.result.d.state,
    follow: !document.getElementById('follow-form').hidden,
    sub: document.getElementById('res-sub').textContent,
    notes: Array.from(document.querySelectorAll('#res-notes .notes-list li')).map((li) => ({
      n: li.querySelector('.n').textContent,
      src: li.querySelector('.src').textContent,
    })),
    line: document.querySelector('#res-notes .note').textContent,
    db: window.__db,
    last: window.__calls[window.__calls.length - 1],
  }));
  check(r.view && r.follow, 'after an asked answer the results should offer a follow-up');
  check(
    r.state[2] === 'aside' && r.state.filter((s) => s === 'aside').length === 2,
    'code block and reworded sentence should both be untimed: ' + r.state,
  );
  check(
    r.state.every((s) => s !== 'off'),
    'a steady reader should not be flagged',
  );
  check(
    /You asked for 1:00\./.test(r.sub) && /Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(r.sub),
    'results should show the time asked for, predicted and taken: ' + r.sub,
  );
  check(
    r.notes.length === 8 &&
      r.notes.every(
        (n, k) =>
          n.n === `Note ${k + 1}: starch hardens fastest just above freezing.` && /^From sentence \d+: /.test(n.src),
      ),
    'marks should have been turned into notes without another tap: ' + JSON.stringify(r.notes.slice(0, 2)),
  );
  check(
    typeof r.last === 'string' &&
      (r.last.match(/^\d+\. before:/gm) || []).length === 8 &&
      /marked: Bread goes stale faster/.test(r.last),
    'the notes request should carry each marked sentence with its context',
  );
  check(/kept with your account/.test(r.line), 'storage line should say account: ' + r.line);
  await page.waitForTimeout(200); // account writes go through the stand-in database a little later
  const dbNow = await page.evaluate(() => window.__db);
  const saved = dbNow['data/users/u_test/notes'];
  check(
    saved &&
      saved.items.length === 8 &&
      saved.items.every((n) => /^Note \d: /.test(n.note)) &&
      dbNow['data/users/u_test/state'].history.length === 1 &&
      !('notes' in dbNow['data/users/u_test/state']),
    "notes and state should be saved to the reader's private space: " + JSON.stringify(Object.keys(dbNow)),
  );
  await shot(page, '14-notes.png');

  await page.tap('#notes-save');
  await page.waitForTimeout(100);
  const file1 = await page.evaluate(() => window.__saved[0]);
  check(
    file1 &&
      /^notes-\d{4}-\d\d-\d\d-why-does-bread-go-stale-faster-in-the-fr\.md$/.test(file1.filename) &&
      file1.data.startsWith('# Notes: Why does bread go stale faster in the fridge?\n\n') &&
      (file1.data.match(/^- Note \d/gm) || []).length === 8 &&
      (file1.data.match(/^  > /gm) || []).length === 8,
    'the notes file should be Markdown with each note and its sentence: ' + JSON.stringify(file1).slice(0, 200),
  );
  check((await text(page, '#notes-msg')) === 'Saved.', 'saving should be confirmed');
};
