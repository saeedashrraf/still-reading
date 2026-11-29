// Checks the step size (whole, parts, a few words), the bounds of "a few words" and the cut options for each.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('settings');

module.exports = () => {
  test('settings: a few words is a whole number from 3 to 12, 6 otherwise', () => {
    assert.deepEqual(R.FEW_WORDS, { min: 3, max: 12, start: 6 });
    assert.equal(R.fewWordsFrom(3), 3);
    assert.equal(R.fewWordsFrom(12), 12);
    for (const bad of [2, 13, 4.5, '8', null, undefined, NaN]) assert.equal(R.fewWordsFrom(bad), 6, String(bad));
  });
  test('settings: the step size follows the layout and the saved choice', () => {
    assert.equal(R.stepSizeFor(false, 'fine'), 'whole');
    assert.equal(R.stepSizeFor(true, false), 'whole');
    assert.equal(R.stepSizeFor(true, 'fine'), 'fine');
    assert.equal(R.stepSizeFor(true, true), 'parts');
    assert.equal(R.stepSizeFor(true, undefined), 'parts');
  });
  test('settings: the cut options for each step size', () => {
    assert.deepEqual(R.cutOptionsFor(false, true, 8), { maxWords: 45 });
    assert.deepEqual(R.cutOptionsFor(true, true, 8), { maxWords: 28 });
    assert.deepEqual(R.cutOptionsFor(true, 'fine', 8), { maxWords: 8, minWords: 3, fine: true });
    assert.deepEqual(R.cutOptionsFor(true, 'fine', 5), { maxWords: 5, minWords: 2, fine: true });
    assert.deepEqual(R.cutOptionsFor(true, 'fine', 3), { maxWords: 3, minWords: 1, fine: true });
    assert.deepEqual(R.cutOptionsFor(true, 'fine', 40), { maxWords: 6, minWords: 3, fine: true });
  });
};
