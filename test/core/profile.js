// Checks the profile: each sentence appears only once the records support it, with the exact numbers.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');

module.exports = () => {
  test('profile: says only what the records support', () => {
    assert.deepEqual(core.measuredProfile([], null), []);
    const one = [{ timed: 30, wpm: 262, firstOff: 0.4, notes: 2, nw: 40, ow: 300, oc: 28, rephrased: 1 }];
    assert.deepEqual(core.measuredProfile(one, null), [
      '1 text read here, 30 timed sentences.',
      'You read at about 260 words a minute.',
      '2 sentences marked so far.',
      'You asked for simpler wording 1 time.',
    ]);
    const many = [
      { timed: 30, wpm: 262, firstOff: 0.4, notes: 2, nw: 40, ow: 300, oc: 28, rephrased: 1 },
      { timed: 20, wpm: null, firstOff: null, notes: 0, nw: 0, ow: 200, oc: 20, rephrased: 0 },
      { timed: 40, wpm: 240, firstOff: 0.6, notes: 3, nw: 66, ow: 520, oc: 37, rephrased: 2 },
      { timed: 25, wpm: 300, firstOff: 0.5, notes: 1, nw: 14, ow: 250, oc: 24, rephrased: 0 },
    ];
    assert.deepEqual(core.measuredProfile(many, { onRight: 5, onTotal: 6, offRight: 1, offTotal: 3 }), [
      '4 texts read here, 115 timed sentences.',
      'You read at about 260 words a minute.',
      'When your pace broke away from a text, it first did so about 50% of the way in (from 3 texts).',
      'The sentences you mark average 20 words. The ones you pass over average 12.',
      'You asked for simpler wording 3 times.',
      'Memory checks: 5 of 6 right on sentences you followed, 1 of 3 on flagged ones.',
    ]);
  });
};
