// Checks the cutting of a text: paragraphs, sentences (abbreviations, initials, decimals, quotes, emphasis), chunks
// (short sentences joined, long ones cut) and their measure, and Markdown blocks.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');
const Sample = require('../helpers/sample.js');

module.exports = () => {
  console.log('Part 1: fixtures');

  test('paragraphs: blank lines split, hard wraps join', () => {
    const t =
      'This is a line that was wrapped by an old mail client at about\nseventy characters and so continues on the next line here.\n\nSecond paragraph.';
    const p = core.splitParagraphs(t);
    assert.equal(p.length, 2);
    assert.ok(p[0].startsWith('This is a line') && p[0].endsWith('line here.'));
    assert.equal(p[1], 'Second paragraph.');
  });

  test('paragraphs: single newlines between full sentences stay separate', () => {
    const p = core.splitParagraphs('First paragraph ends here.\nSecond paragraph ends here.');
    assert.deepEqual(p, ['First paragraph ends here.', 'Second paragraph ends here.']);
  });

  test('sentences: abbreviations, initials, decimals and quotes', () => {
    const s = core.splitSentences(
      'Dr. Smith paid 3.5 million to J. K. Rowling in the U.S. last year. "Did it work?" she asked. It did, e.g. on Monday! Yes.',
    );
    assert.deepEqual(s, [
      'Dr. Smith paid 3.5 million to J. K. Rowling in the U.S. last year.',
      '"Did it work?" she asked.',
      'It did, e.g. on Monday!',
      'Yes.',
    ]);
  });

  test('segment: short sentences merge, long ones split at a semicolon', () => {
    const long =
      'The first half of this sentence goes on for quite a while with many words in it so that the total passes the limit easily and then some; the second half likewise keeps going and going with plenty of extra words to make sure that we exceed the threshold comfortably.';
    const ch = core.segment('No. Wait a moment before you go there again tomorrow. ' + long, {
      minWords: 6,
      maxWords: 45,
    });
    assert.equal(ch.length, 3);
    assert.ok(ch[0].text.startsWith('No. Wait a moment'));
    assert.ok(ch[1].text.endsWith('and then some;'));
    assert.ok(ch[2].text.startsWith('the second half'));
    assert.deepEqual(
      ch.map((c) => c.i),
      [0, 1, 2],
    );
  });

  test('measure: load is about one per average word and grows with long words', () => {
    const a = core.measure('The cat sat on the mat with a hat.');
    const b = core.measure('Psychologists characterise comprehension differently.');
    assert.equal(a.words, 9);
    assert.equal(b.words, 4);
    assert.ok(Math.abs(a.load / a.words - 0.9) < 0.15, 'short words cost a bit under 1 each: ' + a.load / a.words);
    assert.ok(b.load / b.words > 1.6, 'long words cost more: ' + b.load / b.words);
  });

  test('sample text: segments into a sensible number of steps', () => {
    const ch = core.segment(Sample.text);
    const words = ch.reduce((s, c) => s + c.words, 0);
    console.log(
      `        sample: ${ch.length} steps, ${words} words, load ${Math.min(...ch.map((c) => c.load)).toFixed(1)}–${Math.max(...ch.map((c) => c.load)).toFixed(1)}`,
    );
    assert.ok(ch.length >= 35 && ch.length <= 60);
    assert.ok(
      ch.every((c) => c.words >= 6 && c.words <= 45),
      'every step has 6–45 words',
    );
  });

  test('parse: a Markdown answer becomes headings, list items, sentences and one step per code block', () => {
    const md = [
      '## Short answer',
      'Use a **virtual environment**. It keeps packages apart. See [the docs](https://example.org/venv) for details.',
      '',
      '1. Create it with `python -m venv .venv` first.',
      '2. Activate it.',
      '   Then install what you need.',
      '',
      '```bash',
      'python -m venv .venv',
      'source .venv/bin/activate',
      '```',
      '',
      '- One loose bullet here.',
    ].join('\n');
    const { blocks, chunks } = core.parse(md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['h', 'p', 'li', 'li', 'code', 'li'],
    );
    assert.equal(blocks[0].text, 'Short answer');
    assert.deepEqual(blocks.map((b) => b.marker).filter(Boolean), ['1.', '2.', '•']);
    assert.equal(blocks[3].text, 'Activate it. Then install what you need.');
    const p = blocks[1].chunks.map((i) => chunks[i].text);
    // three short sentences merge into one step; the link keeps only its label
    assert.deepEqual(p, ['Use a **virtual environment**. It keeps packages apart. See the docs for details.']);
    const code = chunks[blocks[4].chunks[0]];
    assert.equal(code.kind, 'block');
    assert.equal(code.text, 'python -m venv .venv\nsource .venv/bin/activate');
    assert.deepEqual(
      chunks.map((c) => c.i),
      chunks.map((_, i) => i),
    );
  });

  test('sentences: emphasis marks around a full stop do not hide the boundary', () => {
    assert.deepEqual(core.splitSentences('**First point.** Second point follows. *Third.* Done.'), [
      '**First point.**',
      'Second point follows.',
      '*Third.*',
      'Done.',
    ]);
  });
};
