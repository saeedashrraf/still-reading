// Checks how far through its text a device voice is, from a speech boundary event.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('voice');

module.exports = () => {
  test('voice: a word boundary gives the share of the text reached; other boundaries are ignored', () => {
    assert.equal(R.spokenShare({ name: 'word', charIndex: 25 }, 100), 0.25);
    assert.equal(R.spokenShare({ charIndex: 10 }, 40), 0.25, 'engines that do not name the boundary');
    assert.equal(R.spokenShare({ name: 'sentence', charIndex: 10 }, 40), null);
    assert.equal(R.spokenShare({ name: 'word' }, 40), 0);
    assert.equal(R.spokenShare(undefined, 40), 0);
    assert.equal(R.spokenShare({ name: 'word', charIndex: 3 }, 0), 3, 'an empty text counts as one character');
  });
};
