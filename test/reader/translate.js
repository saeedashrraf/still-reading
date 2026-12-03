// Checks the reckoning behind on-device translation: which language packs a pair needs (one, or two through
// English), which languages can be reached, the pair offered first, a pack's files and sizes from the registry,
// what the engine is told about a model, and the lines shown to the reader.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('translate');

// a registry with one pack that has one vocabulary and one that has two, as the published one does
const REGISTRY = {
  deen: {
    model: { name: 'model.deen.intgemm.alphas.bin', size: 17140837, estimatedCompressedSize: 12995752 },
    lex: { name: 'lex.50.50.deen.s2t.bin', size: 5047568, estimatedCompressedSize: 2657472 },
    vocab: { name: 'vocab.deen.spm', size: 784269, estimatedCompressedSize: 410738 },
  },
  enfr: {
    model: { name: 'model.enfr.intgemm8.bin', size: 1048576 },
    lex: { name: 'lex.enfr.bin', size: 1048576 },
    srcvocab: { name: 'srcvocab.enfr.spm', size: 1048576 },
    trgvocab: { name: 'trgvocab.enfr.spm', size: 1048576 },
  },
};

module.exports = () => {
  test('translate: a pair takes one pack, two through English, none, or cannot be done', () => {
    assert.deepEqual(R.routeFor('de', 'en'), ['deen']);
    assert.deepEqual(R.routeFor('de', 'fr'), ['deen', 'enfr']);
    assert.deepEqual(R.routeFor('de', 'de'), []);
    assert.equal(R.routeFor('de', 'is'), null, 'nothing is written in Icelandic');
    assert.equal(R.routeFor('xx', 'en'), null);
    assert.equal(R.PACKS.length, 29);
    for (const pack of R.PACKS) assert.ok(R.LANGUAGES[pack.slice(0, 2)] && R.LANGUAGES[pack.slice(2)], pack);
  });
  test('translate: the languages offered, in the order of their names', () => {
    assert.equal(R.sources().length, 17);
    assert.equal(R.sources()[0], 'bg');
    assert.ok(!R.targetsFor('de').includes('de') && !R.targetsFor('de').includes('nb'));
    assert.deepEqual(R.targetsFor('is').includes('fr'), true, 'Icelandic can be read from, through English');
    assert.equal(R.targetsFor('en').length, 13);
  });
  test('translate: a language tag gives its language when there are packs for it', () => {
    assert.equal(R.languageOf('de-AT'), 'de');
    assert.equal(R.languageOf('EN_us'), 'en');
    assert.equal(R.languageOf('no'), 'nb');
    assert.equal(R.languageOf('ja'), '');
    assert.equal(R.languageOf(undefined), '');
  });
  test('translate: the pair offered first goes from the page to the device, and a saved pair wins', () => {
    assert.deepEqual(R.firstPair('de', 'en-GB'), { from: 'de', to: 'en' });
    assert.deepEqual(R.firstPair('', 'de-DE'), { from: 'en', to: 'de' });
    assert.deepEqual(R.firstPair('fr', 'fr-FR'), { from: 'fr', to: 'en' }, 'never the same language twice');
    assert.deepEqual(R.firstPair('en', 'en-US'), { from: 'en', to: 'bg' });
    assert.deepEqual(R.firstPair('de', 'en', { from: 'ru', to: 'es' }), { from: 'ru', to: 'es' });
    assert.deepEqual(R.firstPair('de', 'en', { from: 'ru', to: 'ru' }), { from: 'de', to: 'en' });
    assert.deepEqual(R.firstPair('de', 'en', { from: 'de', to: 'is' }), { from: 'de', to: 'en' });
  });
  test('translate: a pack lists its model, its shortlist and its one or two vocabularies', () => {
    const files = R.packFiles('deen', REGISTRY);
    assert.deepEqual(
      files.map((f) => f.role),
      ['model', 'lex', 'vocab'],
    );
    assert.equal(files[0].url, R.PACKS_BASE + 'deen/model.deen.intgemm.alphas.bin');
    assert.equal(files[0].wire, 12995752);
    assert.equal(files[0].size, 17140837);
    const two = R.packFiles('enfr', REGISTRY);
    assert.deepEqual(
      two.map((f) => f.name),
      ['model.enfr.intgemm8.bin', 'lex.enfr.bin', 'srcvocab.enfr.spm', 'trgvocab.enfr.spm'],
    );
    assert.equal(two[0].wire, 1048576, 'without a compressed size, the size itself');
    assert.deepEqual(R.packFiles('ende', REGISTRY), []);
    assert.deepEqual(R.packFiles('deen', null), []);
  });
  test('translate: the engine is told how the model stores its numbers', () => {
    assert.match(R.modelConfig('model.deen.intgemm.alphas.bin'), /^gemm-precision: int8shiftAlphaAll$/m);
    assert.match(R.modelConfig('model.enfr.intgemm8.bin'), /^gemm-precision: int8shiftAll$/m);
    assert.ok(R.modelConfig('x').endsWith('max-length-factor: 2.0\n'));
    assert.equal(R.modelConfig('x').split('\n').length, 14);
  });
  test('translate: sizes in megabytes, from the registry or a typical pack', () => {
    assert.deepEqual(R.routeSize(['deen'], REGISTRY), { wire: 15, kept: 22 });
    assert.deepEqual(R.routeSize(['deen', 'enfr'], REGISTRY), { wire: 19, kept: 26 });
    assert.deepEqual(R.routeSize(['deen', 'enfr']), { wire: 32, kept: 46 });
  });
  test('translate: the note under the languages, and the errors', () => {
    assert.match(R.packNote('de', 'en', false, REGISTRY), /downloads one language pack, about 15 MB/);
    assert.match(R.packNote('de', 'fr', false), /two language packs \(it goes through English\), about 32 MB/);
    assert.match(R.packNote('de', 'en', true), /on this device/);
    assert.equal(R.packNote('de', 'de', false), 'Choose two different languages.');
    assert.equal(R.packNote('de', 'is', false), 'There is no language pack from German to Icelandic.');
    assert.match(R.translateError({ code: 'net' }), /download did not finish/);
    assert.match(R.translateError({ code: 'engine' }), /could not start on this page/);
    assert.match(R.translateError({ code: 'pack' }), /not there any more/);
    assert.equal(R.translateError(null), 'The translation did not work.');
    assert.deepEqual(R.TRANSLATE_HOSTS, ['cdn.jsdelivr.net', 'storage.googleapis.com']);
  });
};
