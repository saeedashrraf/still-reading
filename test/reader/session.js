// Checks that the place and the marks stay on the same words when the text is cut into chunks again.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('session');

const cut = (sizes) => sizes.map((words, i) => ({ i, words }));

module.exports = () => {
  test('session: the words before a step, and the step holding a word', () => {
    const s = cut([5, 3, 4]);
    assert.equal(R.wordsBefore(s, 0), 0);
    assert.equal(R.wordsBefore(s, 2), 8);
    assert.equal(R.stepAtWord(s, 0), 0);
    assert.equal(R.stepAtWord(s, 4), 0);
    assert.equal(R.stepAtWord(s, 5), 1);
    assert.equal(R.stepAtWord(s, 11), 2);
    assert.equal(R.stepAtWord(s, 99), 2, 'past the end: the last step');
  });
  test('session: after a finer cut you stay at the same words, and marks follow them', () => {
    const whole = cut([10, 6, 12]); // sentences start at words 0, 10, 16
    const fine = cut([4, 6, 3, 3, 6, 6]); // steps start at words 0, 4, 10, 13, 16, 22
    assert.deepEqual(R.samePlaces(whole, fine, 2, new Set([1, 0])), { cur: 4, marks: [2, 0] });
    assert.deepEqual(R.samePlaces(fine, whole, 3, [5, 4, 1]), { cur: 1, marks: [2, 2, 0] });
  });
  test('session: the title stays the title', () => {
    assert.deepEqual(R.samePlaces(cut([3]), cut([1, 2]), -1, []), { cur: -1, marks: [] });
  });
};
