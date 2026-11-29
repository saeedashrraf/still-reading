// Checks the highlight's timing: the speed setting, the voice's pace, the sweep's slots and the words the voice has
// said.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('highlight');

module.exports = () => {
  test('highlight: the speed is a tenth from 0.3 to 1.5, 0.7 otherwise', () => {
    assert.equal(R.hlSpeedFrom(1.24), 1.2);
    assert.equal(R.hlSpeedFrom('0.5'), 0.5);
    assert.equal(R.hlSpeedFrom(0.3), 0.3);
    for (const bad of [0.2, 1.6, undefined, 'fast']) assert.equal(R.hlSpeedFrom(bad), 0.7, String(bad));
  });
  test('highlight: a voice reads 170 words a minute at rate 1', () => {
    assert.equal(R.voiceMsPerWord(1), 60000 / 170);
    assert.equal(R.voiceMsPerWord(2), 60000 / 340);
  });
  test('highlight: each word gets a slot in proportion to its length, the wipe a share of it', () => {
    // three words of 2, 4 and 6 characters, 300 ms a word on average: slots 150, 300, 450
    assert.deepEqual(R.sweepTimings([2, 4, 6], 12, 300, false), [
      { delay: 0, duration: 90 },
      { delay: 150, duration: 180 },
      { delay: 450, duration: 270 },
    ]);
    assert.deepEqual(
      R.sweepTimings([2, 4, 6], 12, 300, true).map((t) => t.duration),
      [135, 270, 405],
    );
    assert.equal(R.sweepTimings([1, 20], 21, 100, false)[0].duration, 60, 'never under 60 ms');
    // the article reader counts the space after each word in a total one longer than the text
    const t = R.sweepTimings([4, 4], 8, 250, false);
    assert.deepEqual(t[1], { delay: 250, duration: 150 });
    assert.deepEqual(R.sweepTimings([], 1, 300, false), []);
  });
  test('highlight: a word counts as said once its start is reached', () => {
    assert.deepEqual(R.saidWords([4, 4, 4], 0, 12), [true, false, false]);
    assert.deepEqual(R.saidWords([4, 4, 4], 0.3, 12), [true, true, false]);
    assert.deepEqual(R.saidWords([4, 4, 4], 0.29, 12), [true, false, false]);
    assert.deepEqual(R.saidWords([4, 4, 4], 0.63, 12), [true, true, true]);
    assert.deepEqual(R.saidWords([4, 4, 4], 0.3, 11), [true, false, false], 'the total is the one given');
  });
};
