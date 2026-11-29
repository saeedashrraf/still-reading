// Checks the shared theme and accent tables, and finding the one chosen from a saved name.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('themes');

module.exports = () => {
  test('themes: six themes in order, Paper in the shade asked for, the dark ones marked', () => {
    const t = R.themeTable('#F4F5F7');
    assert.deepEqual(
      t.map((r) => r[0]),
      ['paper', 'cream', 'sage', 'mist', 'graphite', 'night'],
    );
    assert.deepEqual(t[0], ['paper', 'Paper', '#F4F5F7', '#15181D', false]);
    assert.deepEqual(t[1], ['cream', 'Cream', '#F3EDE2', '#2B241B', false]);
    assert.deepEqual(t[4], ['graphite', 'Graphite', '#121418', '#ECEEF1', true]);
    assert.deepEqual(t[5], ['night', 'Night', '#050506', '#DDE1E7', true]);
    assert.equal(R.themeTable('#F5F6F7')[0][2], '#F5F6F7');
  });
  test('themes: a saved name finds its theme, anything else finds none; accents fall back to Ink', () => {
    const t = R.themeTable('#fff');
    assert.equal(R.findTheme(t, 'sage')[0], 'sage');
    assert.equal(R.findTheme(t, ''), null);
    assert.equal(R.findTheme(t, 'pink'), null);
    assert.equal(R.ACCENTS.length, 6);
    assert.equal(R.accentName('mint'), 'mint');
    assert.equal(R.accentName(undefined), 'ink');
    assert.equal(R.accentName('blue'), 'ink');
  });
};
