// The results of the sample reading without Claude: the headline, the one off-pace stretch, skipped and set-aside
// sentences, the pace worked out again from the times, and predicted against actual time.
// Checks the reading probes.js finished; puts the results and the saved storage in `shared` as `res`.
'use strict';
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, wentBack } = shared;
  const res = await page.evaluate(() => ({
    head: document.getElementById('res-head').textContent,
    sub: document.getElementById('res-sub').textContent,
    runs: window.__sr.result.d.runs,
    state: window.__sr.result.d.state,
    n: window.__sr.result.d.n,
    wpm: window.__sr.result.d.wpm,
    store: JSON.parse(localStorage.getItem('still-reading:v1')),
  }));
  console.log('  ' + res.head + ' ' + res.sub);
  check(
    /^Your pace followed the text for \d+ of \d+ sentences\.$/.test(res.head),
    'results headline unexpected: ' + res.head,
  );
  check(
    res.runs.length === 1 && Math.abs(res.runs[0].from - 14) <= 2,
    'expected one stretch starting near sentence 15: ' + JSON.stringify(res.runs),
  );
  check(wentBack, 'the drift was never asked about');
  check(res.state[24] === 'skip' && res.state[25] === 'skip', 'jumped-over sentences should be marked skipped');
  check(res.state[31] === 'away', 'a sentence read while away should be set aside: ' + res.state[31]);
  check(Math.abs(res.wpm - 260) <= 30, 'pace not recovered: ' + res.wpm);
  check(
    /Predicted for an average reader: \d:\d\d\. You took \d:\d\d\./.test(res.sub),
    'results should compare predicted and actual time: ' + res.sub,
  );
  check(!(await page.isVisible('#res-quiz')), 'no Claude: the memory check should be hidden');
  check(!(await page.isVisible('#follow-form')), 'follow-up form should only show after an asked question');
  Object.assign(shared, { res });
};
