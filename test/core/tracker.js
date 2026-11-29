// Checks the tracker on made-up times: what counts as evidence (skips, code blocks, leaving the page and long
// breaks do not), when it puts the probe (never for one odd sentence, never before warming up) and where a rewind
// points.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');
const Sample = require('../helpers/sample.js');

module.exports = () => {
  test('tracker: skipped sentences and code blocks carry no evidence', () => {
    const { chunks } = core.parse(
      Sample.text + '\n\n```\nprint(1)\n```\n\nOne more closing sentence goes right here at the end.',
    );
    const tr = new core.Tracker(chunks);
    const mu = Math.log(60 / 250);
    chunks.forEach((c, i) => {
      if (c.kind === 'block') tr.record(i, 0.4, 'aside');
      else if (i >= 10 && i <= 14) tr.record(i, 0, 'skip');
      else tr.record(i, core.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load)));
    });
    const s = tr.summary();
    assert.equal(s.off, 0);
    assert.equal(s.skipped, 6);
    assert.equal(s.state[12], 'skip');
    assert.equal(s.state[chunks.length - 2], 'aside');
  });

  test('tracker: a perfectly steady reader is never flagged', () => {
    const ch = core.segment(Sample.text);
    const tr = new core.Tracker(ch);
    const mu = Math.log(60 / 300);
    ch.forEach((c, i) => tr.record(i, core.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load))));
    const s = tr.summary();
    assert.equal(s.off, 0);
    assert.equal(s.runs.length, 0);
    assert.ok(Math.abs(s.wpm - 300) < 12, 'recovers the pace: ' + s.wpm);
    assert.ok(Math.max(...s.filtered) < 0.2);
  });

  test('tracker: a metronome stretch is found, and rewind points at its start', () => {
    const ch = core.segment(Sample.text);
    const tr = new core.Tracker(ch);
    const mu = Math.log(60 / 250);
    const med = core.median(ch.map((c) => c.load));
    const offFrom = 20,
      offTo = 25;
    let firstFlag = -1;
    ch.forEach((c, i) => {
      const off = i >= offFrom && i <= offTo;
      const t = core.DEFAULTS.overhead + (off ? Math.exp(mu) * med * 0.55 : Math.exp(mu + Math.log(c.load)));
      tr.record(i, t);
      if (firstFlag < 0 && tr.pOffNow() !== null && tr.pOffNow() >= core.DEFAULTS.flagAt) firstFlag = i;
      if (i === offTo) {
        const target = tr.rewindTarget(i);
        assert.ok(target !== null && Math.abs(target - offFrom) <= 2, 'rewind target ' + target);
      }
    });
    assert.ok(firstFlag >= offFrom && firstFlag <= offTo, 'flagged inside the stretch, at ' + firstFlag);
    const s = tr.summary();
    assert.equal(s.runs.length, 1);
    assert.ok(Math.abs(s.runs[0].from - offFrom) <= 2 && Math.abs(s.runs[0].to - offTo) <= 2, JSON.stringify(s.runs));
  });

  test('tracker: one rushed sentence never asks, two in a row do', () => {
    const ch = core.segment(Sample.text);
    const mu = Math.log(60 / 250);
    const steady = (c) => core.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load));
    const one = new core.Tracker(ch);
    let asked = [];
    ch.forEach((c, i) => {
      one.record(i, i === 15 ? 0.5 : steady(c));
      if (one.flagNow()) asked.push(i);
    });
    assert.deepEqual(asked, [], 'a single skipped sentence should not ask');
    const two = new core.Tracker(ch);
    asked = [];
    ch.forEach((c, i) => {
      two.record(i, i === 15 || i === 16 ? 0.5 : steady(c));
      if (two.flagNow()) asked.push(i);
    });
    assert.deepEqual(asked, [16], 'two skipped sentences in a row should ask at the second');
  });

  test('tracker: leaving the page and long breaks are set aside, not judged', () => {
    const ch = core.segment(Sample.text);
    const tr = new core.Tracker(ch);
    const mu = Math.log(60 / 250);
    ch.forEach((c, i) => {
      const t = core.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load));
      if (i === 12) assert.equal(tr.record(i, 30, 'away'), 'away');
      else if (i === 18) assert.equal(tr.record(i, 120), 'pause');
      else assert.equal(tr.record(i, t), 'read');
    });
    const s = tr.summary();
    assert.equal(s.state[12], 'away');
    assert.equal(s.state[18], 'pause');
    assert.equal(s.off, 0);
    assert.equal(s.skipped, 2);
  });

  test('tracker: says nothing until it has seen enough steps', () => {
    const ch = core.segment(Sample.text);
    const tr = new core.Tracker(ch);
    for (let i = 0; i < core.DEFAULTS.warmup - 1; i++) {
      tr.record(i, 0.5);
      assert.equal(tr.pOffNow(), null);
    }
  });
};
