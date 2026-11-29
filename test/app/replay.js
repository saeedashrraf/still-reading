// The replay of the sample reading, the pace chart and the list of all sentences, on the results page of notes.js.
// The replay runs on the page's own timers, not the fake clock: it starts 0.7 s after the results open and lasts
// about 13 s for any reading, which is why the waits below are long and real.
'use strict';
const { shot, noOverflow, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, res } = shared;
  await page.waitForTimeout(1300); // past the 0.7 s start, so the replay is under way
  const mid = await page.evaluate(() => ({
    now: document.querySelectorAll('#mini .m.now').length,
    clock: document.getElementById('replay-clock').textContent,
  }));
  check(mid.now === 1 && /speed/.test(mid.clock), 'replay should be running: ' + JSON.stringify(mid));
  await page.evaluate(() => {
    document.getElementById('res-replay').scrollIntoView();
  });
  await shot(page, '06-replay.png');
  await page.waitForTimeout(15500); // longer than the whole replay (about 13 s)
  const end = await page.evaluate(() => ({
    now: document.querySelectorAll('#mini .m.now').length,
    off: document.querySelectorAll('#mini .m.off').length,
    on: document.querySelectorAll('#mini .m.on').length,
    clock: document.getElementById('replay-clock').textContent,
  }));
  check(
    end.now === 0 && end.off === 3 && end.on > 25 && /^\d+:\d\d$/.test(end.clock),
    'replay should finish with the page coloured: ' + JSON.stringify(end),
  );
  await page.evaluate(() => {
    document.getElementById('res-fig').scrollIntoView();
  });
  await page.waitForTimeout(100);
  await shot(page, '07-pace.png');
  await page.click('#res-trace .hit[data-i="3"]');
  check(/Sentence 4 of/.test(await text(page, '#res-detail')), 'tapping a bar did not show its sentence');
  await page.click('#res-all summary');
  check(
    (await page.evaluate(() => document.querySelectorAll('#res-table tbody tr').length)) === res.n,
    'list row count is off',
  );
  await noOverflow(page, 'results with list open');
};
