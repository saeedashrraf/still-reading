// Checks which sentences the memory check asks about: one from the off-pace stretch, the rest followed sentences
// clear of it, never a skipped or short one, and the same picks for the same input.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');
const Sample = require('../helpers/sample.js');

module.exports = () => {
  test('memory check: one question from the flagged stretch, the rest spread over followed sentences', () => {
    const ch = core.segment(Sample.text);
    const state = ch.map(() => 'on');
    state[15] = state[16] = state[17] = 'off';
    state[5] = 'skip';
    const picks = core.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length);
    assert.equal(picks.length, 3);
    assert.equal(picks.filter((i) => state[i] === 'off').length, 1);
    assert.ok(picks.every((i) => ch[i].words >= 8 && state[i] !== 'skip'));
    assert.ok(
      picks.filter((i) => state[i] === 'on').every((i) => i < 14 || i > 18),
      'followed picks keep clear of the stretch: ' + picks,
    );
    assert.deepEqual(
      core.pickQuizTargets(
        ch.map(() => 'skip'),
        [],
        ch,
        ch.length,
      ),
      [],
    );
    const again = core.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length);
    assert.deepEqual(picks, again, 'same input, same picks');
  });
};
