// Checks the reading-time estimate (slower readers take longer, in proportion), the word budget for a time, and
// the m:ss clock.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');
const Sample = require('../helpers/sample.js');

module.exports = () => {
  test('time: a text takes longer for a slower reader, and the word budget fits the time', () => {
    const ch = core.segment(Sample.text);
    const fast = core.expectedSeconds(ch, Math.log(60 / 300));
    const slow = core.expectedSeconds(ch, Math.log(60 / 150));
    const words = ch.reduce((a, c) => a + c.words, 0);
    assert.ok(slow > fast * 1.7 && slow < fast * 2.0, `${fast} vs ${slow}`);
    assert.ok(
      Math.abs(fast - (words / 300) * 60 - ch.length * core.DEFAULTS.overhead) < 12,
      'close to words/pace plus the pause per sentence',
    );
    assert.equal(core.wordBudget(60, 240), 220);
    assert.equal(core.wordBudget(30, 240), 110);
    assert.equal(core.wordBudget(5, 100), 40);
    // a text written to the budget takes about the promised time
    const budget = core.wordBudget(60, 250);
    let cut = [],
      w = 0;
    for (const c of ch) {
      if (w + c.words > budget) break;
      cut.push(c);
      w += c.words;
    }
    const t = core.expectedSeconds(cut, Math.log(60 / 250));
    assert.ok(t > 45 && t < 66, 'about a minute: ' + t.toFixed(1));
    assert.equal(core.fmtClock(125.9), '2:05');
  });
};
