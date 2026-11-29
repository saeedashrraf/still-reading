// Checks the thread layout's reckoning: sentence groups, card headers, time left, the off-pace marks, the dot and
// the scroll decision. The tracker is a stand-in with fixed numbers.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('thread');

// steps 0: one sentence; 1-3: one sentence in three parts; 4: a code block; 5: a sentence
const steps = [
  { sent: 'a', parts: 1, part: 0, words: 5, kind: 'text' },
  { sent: 'b', parts: 3, part: 0, words: 4, kind: 'text' },
  { sent: 'b', parts: 3, part: 1, words: 4, kind: 'text' },
  { sent: 'b', parts: 3, part: 2, words: 4, kind: 'text' },
  { kind: 'block', words: 10 },
  { sent: 'c', parts: 1, part: 0, kind: 'text' },
];
const tracker = (o) => ({
  ready: true,
  wpm: () => 300,
  compute: () => ({ N: 6, smoothed: [0.1, 0.9, 0.9, 0.2, 0.9, 0.9] }),
  obs: [{ kind: 'read' }, { kind: 'read' }, { kind: 'skip' }, { kind: 'read' }, { kind: 'aside' }],
  o: { offAt: 0.5 },
  ...o,
});

module.exports = () => {
  test('thread: the steps of one sentence form one group; a one-step sentence has none', () => {
    assert.equal(R.partsAround(steps, 0), null);
    assert.deepEqual(R.partsAround(steps, 1), [1, 3]);
    assert.deepEqual(R.partsAround(steps, 2), [1, 3]);
    assert.deepEqual(R.partsAround(steps, 3), [1, 3]);
    assert.equal(R.partsAround(steps, 4), null);
    assert.equal(R.partsAround(steps, 9), null);
    // parts > 1 but alone (the neighbours belong to other sentences): no group
    assert.equal(R.partsAround([{ sent: 'x', parts: 2 }], 0), null);
  });
  test('thread: the card header names the sentence, its part or its paragraph place', () => {
    assert.equal(R.cardHeader(steps[0], 0, null, [2, 1, 3], 'B'), 'Sentence 1  ·  ¶2 · 1 of 3');
    assert.equal(R.cardHeader(steps[0], 0, null, [2, 1, 1], 'B'), 'Sentence 1  ·  ¶2');
    assert.equal(R.cardHeader(steps[0], 0, null, undefined, 'B'), 'Sentence 1');
    assert.equal(R.cardHeader(steps[2], 2, [1, 3], [1, 1, 1], 'B'), 'Sentence 2  ·  part 2 of 3');
    assert.equal(R.cardHeader(steps[4], 4, null, [3, 1, 1], 'Code · not timed'), 'Code · not timed');
  });
  test('thread: words to the end, and the time left at the measured pace or the fallback', () => {
    const w = R.wordsFromEach(steps);
    assert.deepEqual(w, [27, 22, 18, 14, 10, 0, 0]);
    assert.equal(R.measuredWpm(tracker(), 230), 300);
    assert.equal(R.measuredWpm(tracker({ wpm: () => 80 }), 230), 230);
    assert.equal(R.measuredWpm(tracker({ wpm: () => 700 }), 230), 230);
    assert.equal(R.measuredWpm(tracker({ ready: false }), 120), 120);
    assert.equal(R.measuredWpm(null, 230), 230);
    assert.equal(
      R.measuredWpm(
        tracker({
          wpm: () => {
            throw new Error('no');
          },
        }),
        230,
      ),
      230,
    );
    assert.equal(R.timeLeftText(1000, 250, false), '· 4 min left');
    assert.equal(R.timeLeftText(1000, 250, true), '· 4 min read');
    assert.equal(R.timeLeftText(20, 250, false), '· 1 min left');
    assert.equal(R.timeLeftText(600, 20, false), '· 10 min left', 'a pace under 60 counts as 60');
    assert.equal(R.timeLeftText(0, 250, false), '');
  });
  test('thread: the off-pace marks cover the 31 steps up to here, only for timed reads over the line', () => {
    assert.deepEqual(R.offPaceMarks(tracker(), 4), [
      [0, false],
      [1, true],
      [2, false],
      [3, false],
      [4, false],
    ]);
    const long = tracker({ compute: () => ({ N: 50, smoothed: new Array(50).fill(0) }) });
    const marks = R.offPaceMarks(long, 40);
    assert.equal(marks.length, 31);
    assert.deepEqual([marks[0][0], marks[30][0]], [10, 40]);
    assert.equal(R.offPaceMarks(tracker(), 40).length, 0, 'nothing past what the tracker has seen');
    assert.deepEqual(R.offPaceMarks(tracker(), -1), []);
    assert.equal(R.offPaceMarks(tracker({ ready: false }), 3), null);
    assert.equal(R.offPaceMarks(null, 3), null);
    assert.equal(
      R.offPaceMarks(
        tracker({
          compute: () => {
            throw new Error('x');
          },
        }),
        3,
      ),
      null,
    );
  });
  test('thread: the dot sits by the card, lower for the title, and the line fills to it', () => {
    assert.deepEqual(R.dotPlace([100, 40.4], false), { top: 152, fill: 159 });
    assert.deepEqual(R.dotPlace([100], true), { top: 122, fill: 129 });
    assert.deepEqual(R.dotPlace([], false), { top: 12, fill: 19 });
  });
  test('thread: the page stays while the card is in the zone and follows when it leaves it', () => {
    const at = (top, bottom) => R.scrollTarget({ thread: true, scrollTop: 500, top, bottom, height: 1000, lead: 0.26 });
    assert.equal(at(100, 400), null);
    assert.equal(at(520, 860), null);
    assert.equal(at(99, 400), 500 + 99 - 300, 'above 10%');
    assert.equal(at(530, 600), 500 + 530 - 300, 'below 52%');
    assert.equal(at(300, 861), 500 + 300 - 300, 'bottom past 86%');
    const flat = (lead) => R.scrollTarget({ thread: false, scrollTop: 500, top: 300, bottom: 0, height: 1000, lead });
    assert.equal(flat(0.26), 540);
    assert.equal(flat(0.28), 520);
  });
};
