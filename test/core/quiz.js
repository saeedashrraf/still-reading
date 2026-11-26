// The memory check.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const C = require('../helpers/core.js');
const Sample = require('../helpers/sample.js');

module.exports = () => {
  test('memory check: one question from the flagged stretch, the rest spread over followed sentences', () => {
    const ch = C.segment(Sample.text);
    const state = ch.map(() => 'on');
    state[15] = state[16] = state[17] = 'off';
    state[5] = 'skip';
    const picks = C.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length);
    assert.equal(picks.length, 3);
    assert.equal(picks.filter((i) => state[i] === 'off').length, 1);
    assert.ok(picks.every((i) => ch[i].words >= 8 && state[i] !== 'skip'));
    assert.ok(
      picks.filter((i) => state[i] === 'on').every((i) => i < 14 || i > 18),
      'followed picks keep clear of the stretch: ' + picks,
    );
    assert.deepEqual(
      C.pickQuizTargets(
        ch.map(() => 'skip'),
        [],
        ch,
        ch.length,
      ),
      [],
    );
    assert.deepEqual(picks, C.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length), 'same input, same picks');
  });
};
