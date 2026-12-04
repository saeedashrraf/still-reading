// Checks the words-to-learn list: the word a reader meant without the punctuation around it, adding (a word
// already there moves to the front), the limit, removing, and the text that Copy all gives.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('words');

const w = (word, meaning, from = 'de', to = 'en') => ({ word, meaning, from, to, at: 1 });

module.exports = () => {
  test('words: a held word loses the punctuation around it, not inside it', () => {
    assert.equal(R.cleanWord(' „Brücke“, '), 'Brücke');
    assert.equal(R.cleanWord("(l'heure)"), "l'heure");
    assert.equal(R.cleanWord('well-known.'), 'well-known');
    assert.equal(R.cleanWord('—'), '');
    assert.equal(R.cleanWord(undefined), '');
  });
  test('words: adding puts a word in front, once for each pair of languages', () => {
    let list = R.addWord(undefined, w('Haus', 'house'));
    list = R.addWord(list, w('Baum', 'tree'));
    assert.deepEqual(
      list.map((x) => x.word),
      ['Baum', 'Haus'],
    );
    list = R.addWord(list, w('haus', 'home'));
    assert.deepEqual(
      list.map((x) => x.word + '=' + x.meaning),
      ['haus=home', 'Baum=tree'],
    );
    list = R.addWord(list, w('Haus', 'maison', 'de', 'fr'));
    assert.equal(list.length, 3, 'the same word for another language is another entry');
    assert.equal(R.addWord(list, w('', 'x')).length, 3);
    assert.equal(R.addWord(list, w('x', '')).length, 3);
    assert.equal(R.hasWord(list, w('HAUS')), true);
    assert.equal(R.hasWord(list, w('Haus', '', 'en', 'de')), false);
    assert.equal(R.hasWord(undefined, w('Haus')), false);
  });
  test('words: the list keeps the newest 500', () => {
    let list = [];
    for (let i = 0; i < R.MAX_WORDS + 5; i++) list = R.addWord(list, w('w' + i, 'm' + i));
    assert.equal(list.length, 500);
    assert.equal(list[0].word, 'w504');
    assert.equal(list[499].word, 'w5');
  });
  test('words: removing, and the text to copy', () => {
    const list = [w('Baum', 'tree'), w('Haus', 'house')];
    assert.deepEqual(
      R.removeWord(list, w('baum')).map((x) => x.word),
      ['Haus'],
    );
    assert.deepEqual(R.removeWord(undefined, w('x')), []);
    assert.equal(R.wordsText(list), 'Baum\ttree\nHaus\thouse');
    assert.equal(R.wordsText(undefined), '');
  });
};
