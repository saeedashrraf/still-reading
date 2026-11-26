/* Run: node test/core.test.js
 * Part 1 asserts exact behaviour on fixtures with a known structure.
 * Part 2 measures the detector on simulated readers. That checks the code against
 * its own assumptions (the lab finding); it is not evidence about real people. */
'use strict';
const assert = require('node:assert/strict');
const C = require('./helpers/core.js');
const Sample = require('./helpers/sample.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

console.log('Part 1: fixtures');

test('paragraphs: blank lines split, hard wraps join', () => {
  const t =
    'This is a line that was wrapped by an old mail client at about\nseventy characters and so continues on the next line here.\n\nSecond paragraph.';
  const p = C.splitParagraphs(t);
  assert.equal(p.length, 2);
  assert.ok(p[0].startsWith('This is a line') && p[0].endsWith('line here.'));
  assert.equal(p[1], 'Second paragraph.');
});

test('paragraphs: single newlines between full sentences stay separate', () => {
  const p = C.splitParagraphs('First paragraph ends here.\nSecond paragraph ends here.');
  assert.deepEqual(p, ['First paragraph ends here.', 'Second paragraph ends here.']);
});

test('sentences: abbreviations, initials, decimals and quotes', () => {
  const s = C.splitSentences(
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
  const ch = C.segment('No. Wait a moment before you go there again tomorrow. ' + long, { minWords: 6, maxWords: 45 });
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
  const a = C.measure('The cat sat on the mat with a hat.');
  const b = C.measure('Psychologists characterise comprehension differently.');
  assert.equal(a.words, 9);
  assert.equal(b.words, 4);
  assert.ok(Math.abs(a.load / a.words - 0.9) < 0.15, 'short words cost a bit under 1 each: ' + a.load / a.words);
  assert.ok(b.load / b.words > 1.6, 'long words cost more: ' + b.load / b.words);
});

test('sample text: segments into a sensible number of steps', () => {
  const ch = C.segment(Sample.text);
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
  const { blocks, chunks } = C.parse(md);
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
  assert.deepEqual(C.splitSentences('**First point.** Second point follows. *Third.* Done.'), [
    '**First point.**',
    'Second point follows.',
    '*Third.*',
    'Done.',
  ]);
});

test('tracker: skipped sentences and code blocks carry no evidence', () => {
  const { chunks } = C.parse(
    Sample.text + '\n\n```\nprint(1)\n```\n\nOne more closing sentence goes right here at the end.',
  );
  const tr = new C.Tracker(chunks);
  const mu = Math.log(60 / 250);
  chunks.forEach((c, i) => {
    if (c.kind === 'block') tr.record(i, 0.4, 'aside');
    else if (i >= 10 && i <= 14) tr.record(i, 0, 'skip');
    else tr.record(i, C.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load)));
  });
  const s = tr.summary();
  assert.equal(s.off, 0);
  assert.equal(s.skipped, 6);
  assert.equal(s.state[12], 'skip');
  assert.equal(s.state[chunks.length - 2], 'aside');
});

test('tracker: a perfectly steady reader is never flagged', () => {
  const ch = C.segment(Sample.text);
  const tr = new C.Tracker(ch);
  const mu = Math.log(60 / 300);
  ch.forEach((c, i) => tr.record(i, C.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load))));
  const s = tr.summary();
  assert.equal(s.off, 0);
  assert.equal(s.runs.length, 0);
  assert.ok(Math.abs(s.wpm - 300) < 12, 'recovers the pace: ' + s.wpm);
  assert.ok(Math.max(...s.filtered) < 0.2);
});

test('tracker: a metronome stretch is found, and rewind points at its start', () => {
  const ch = C.segment(Sample.text);
  const tr = new C.Tracker(ch);
  const mu = Math.log(60 / 250);
  const med = C.median(ch.map((c) => c.load));
  const offFrom = 20,
    offTo = 25;
  let firstFlag = -1;
  ch.forEach((c, i) => {
    const off = i >= offFrom && i <= offTo;
    const t = C.DEFAULTS.overhead + (off ? Math.exp(mu) * med * 0.55 : Math.exp(mu + Math.log(c.load)));
    tr.record(i, t);
    if (firstFlag < 0 && tr.pOffNow() !== null && tr.pOffNow() >= C.DEFAULTS.flagAt) firstFlag = i;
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
  const ch = C.segment(Sample.text);
  const mu = Math.log(60 / 250);
  const steady = (c) => C.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load));
  const one = new C.Tracker(ch);
  let asked = [];
  ch.forEach((c, i) => {
    one.record(i, i === 15 ? 0.5 : steady(c));
    if (one.flagNow()) asked.push(i);
  });
  assert.deepEqual(asked, [], 'a single skipped sentence should not ask');
  const two = new C.Tracker(ch);
  asked = [];
  ch.forEach((c, i) => {
    two.record(i, i === 15 || i === 16 ? 0.5 : steady(c));
    if (two.flagNow()) asked.push(i);
  });
  assert.deepEqual(asked, [16], 'two skipped sentences in a row should ask at the second');
});

test('tracker: leaving the page and long breaks are set aside, not judged', () => {
  const ch = C.segment(Sample.text);
  const tr = new C.Tracker(ch);
  const mu = Math.log(60 / 250);
  ch.forEach((c, i) => {
    const t = C.DEFAULTS.overhead + Math.exp(mu + Math.log(c.load));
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
  const ch = C.segment(Sample.text);
  const tr = new C.Tracker(ch);
  for (let i = 0; i < C.DEFAULTS.warmup - 1; i++) {
    tr.record(i, 0.5);
    assert.equal(tr.pOffNow(), null);
  }
});

test('time: a text takes longer for a slower reader, and the word budget fits the time', () => {
  const ch = C.segment(Sample.text);
  const fast = C.expectedSeconds(ch, Math.log(60 / 300));
  const slow = C.expectedSeconds(ch, Math.log(60 / 150));
  const words = ch.reduce((a, c) => a + c.words, 0);
  assert.ok(slow > fast * 1.7 && slow < fast * 2.0, `${fast} vs ${slow}`);
  assert.ok(
    Math.abs(fast - (words / 300) * 60 - ch.length * C.DEFAULTS.overhead) < 12,
    'close to words/pace plus the pause per sentence',
  );
  assert.equal(C.wordBudget(60, 240), 220);
  assert.equal(C.wordBudget(30, 240), 110);
  assert.equal(C.wordBudget(5, 100), 40);
  // a text written to the budget takes about the promised time
  const budget = C.wordBudget(60, 250);
  let cut = [],
    w = 0;
  for (const c of ch) {
    if (w + c.words > budget) break;
    cut.push(c);
    w += c.words;
  }
  const t = C.expectedSeconds(cut, Math.log(60 / 250));
  assert.ok(t > 45 && t < 66, 'about a minute: ' + t.toFixed(1));
  assert.equal(C.fmtClock(125.9), '2:05');
});

test('notes: file name and Markdown are exact', () => {
  const ms = new Date(2026, 10, 22, 9, 30).getTime();
  assert.equal(
    C.notesFilename('Why does bread go stale faster in the fridge?', ms),
    'notes-2026-11-22-why-does-bread-go-stale-faster-in-the-fr.md',
  );
  assert.equal(C.notesFilename('', ms), 'notes-2026-11-22-reading.md');
  assert.equal(C.notesFilename('Ünïcödé ßtraße — test!', ms), 'notes-2026-11-22-unicode-tra-e-test.md');
  const notes = [
    {
      id: 'a1-3',
      t: ms,
      title: 'Bread',
      si: 3,
      src: 'It runs fastest just above freezing.',
      note: 'Starch hardens fastest just above freezing.',
    },
    { id: 'a1-7', t: ms, title: 'Bread', si: 7, src: 'Freeze what you will not eat soon.', note: '' },
  ];
  assert.equal(
    C.notesMarkdown('Bread', ms, notes),
    '# Notes: Bread\n\n2026-11-22, 2 notes\n\n- Starch hardens fastest just above freezing.\n  > It runs fastest just above freezing.\n- Freeze what you will not eat soon.\n',
  );
  const all = C.allNotesMarkdown(
    notes.concat([{ id: 'b2-0', t: ms, title: 'Sky', si: 0, src: 'Blue light scatters most.', note: '' }]),
  );
  assert.equal(
    all,
    '# All reading notes\n\n## Bread (2026-11-22)\n\n- Starch hardens fastest just above freezing.\n  > It runs fastest just above freezing.\n- Freeze what you will not eat soon.\n\n## Sky (2026-11-22)\n\n- Blue light scatters most.\n',
  );
});

test('profile: says only what the records support', () => {
  assert.deepEqual(C.measuredProfile([], null), []);
  const one = [{ timed: 30, wpm: 262, firstOff: 0.4, notes: 2, nw: 40, ow: 300, oc: 28, rephrased: 1 }];
  assert.deepEqual(C.measuredProfile(one, null), [
    '1 text read here, 30 timed sentences.',
    'You read at about 260 words a minute.',
    '2 sentences marked so far.',
    'You asked for simpler wording 1 time.',
  ]);
  const many = [
    { timed: 30, wpm: 262, firstOff: 0.4, notes: 2, nw: 40, ow: 300, oc: 28, rephrased: 1 },
    { timed: 20, wpm: null, firstOff: null, notes: 0, nw: 0, ow: 200, oc: 20, rephrased: 0 },
    { timed: 40, wpm: 240, firstOff: 0.6, notes: 3, nw: 66, ow: 520, oc: 37, rephrased: 2 },
    { timed: 25, wpm: 300, firstOff: 0.5, notes: 1, nw: 14, ow: 250, oc: 24, rephrased: 0 },
  ];
  assert.deepEqual(C.measuredProfile(many, { onRight: 5, onTotal: 6, offRight: 1, offTotal: 3 }), [
    '4 texts read here, 115 timed sentences.',
    'You read at about 260 words a minute.',
    'When your pace broke away from a text, it first did so about 50% of the way in (from 3 texts).',
    'The sentences you mark average 20 words. The ones you pass over average 12.',
    'You asked for simpler wording 3 times.',
    'Memory checks: 5 of 6 right on sentences you followed, 1 of 3 on flagged ones.',
  ]);
});

test('memory check: one question from the flagged stretch, the rest spread over followed sentences', () => {
  const ch = C.segment(Sample.text);
  const state = ch.map(() => 'on');
  state[15] = state[16] = state[17] = 'off';
  state[5] = 'skip';
  const picks = C.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length);
  assert.equal(picks.length, 3);
  assert.equal(picks.filter((i) => state[i] === 'off').length, 1);
  assert.ok(picks.every((i) => ch[i].words >= 8 && state[i] !== 'skip'));
  assert.ok(
    picks.filter((i) => state[i] === 'on').every((i) => i < 14 || i > 18),
    'followed picks keep clear of the stretch: ' + picks,
  );
  assert.deepEqual(
    C.pickQuizTargets(
      ch.map(() => 'skip'),
      [],
      ch,
      ch.length,
    ),
    [],
  );
  assert.deepEqual(picks, C.pickQuizTargets(state, [{ from: 15, to: 17 }], ch, ch.length), 'same input, same picks');
});

test('a figure from Claude is drawn only when it has a known shape', () => {
  const flow = C.parseFigure(
    'Here it is:\n```json\n{"kind":"flow","title":"How bread stales","items":[{"label":"Bread cools","note":"starch sets"},"Water moves",{"label":""},{"label":"Crumb hardens"}]}\n```',
  );
  assert.equal(flow.kind, 'flow');
  assert.deepEqual(
    flow.items.map((x) => x.label),
    ['Bread cools', 'Water moves', 'Crumb hardens'],
  );
  assert.equal(C.parseFigure('{"kind":"flow","items":[{"label":"only one"}]}'), null);
  assert.equal(C.parseFigure('{"kind":"parts","title":"","whole":"A loaf","items":["Crust","Crumb"]}').whole, 'A loaf');
  const cmp = C.parseFigure(
    '{"kind":"compare","title":"t","sides":[{"title":"Fridge","points":["stales fast",7]},{"title":"Freezer","points":["stops it"]}]}',
  );
  assert.deepEqual(
    cmp.sides.map((s) => s.points.length),
    [1, 1],
  );
  assert.equal(C.parseFigure('{"kind":"compare","sides":[{"title":"one","points":["x"]}]}'), null);
  assert.deepEqual(C.parseFigure('{"kind":"none","why":"It is a single plain fact."}'), {
    kind: 'none',
    why: 'It is a single plain fact.',
  });
  assert.equal(C.parseFigure('{"kind":"pie"}'), null);
  const dg = C.parseFigure(
    JSON.stringify({
      kind: 'diagram',
      title: 'Who asks whom',
      code: '%%{init: {"theme":"dark"}}%%\nsequenceDiagram\n  Reader->>Page: tap Next\n  click Page href "javascript:alert(1)"\n  Page-->>Reader: next sentence',
    }),
  );
  assert.equal(dg.type, 'sequenceDiagram');
  assert.ok(!/init|click|javascript/.test(dg.code) && /Reader->>Page: tap Next/.test(dg.code));
  assert.equal(
    C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'zenuml\n A->B: hi' })),
    null,
    'only known diagrams',
  );
  assert.equal(C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'pie title Pets\n "Dogs" : 3' })).type, 'pie');
  assert.equal(
    C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'xychart-beta\n  x-axis [a, b]\n  line [1, 2]' })).type,
    'xychart',
  );
  assert.equal(
    C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'sankey-beta\n\nA,B,10' })).code,
    'sankey-beta\n\nA,B,10',
    'the blank line a sankey needs is kept',
  );
  assert.equal(
    C.parseFigure(
      JSON.stringify({ kind: 'diagram', code: 'gantt\n  title Once = done\n  section A\n  Task :a1, 2024-01-01, 3d' }),
    ).type,
    'gantt',
  );
  assert.equal(C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'piechart\n x' })), null);
  assert.equal(
    C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n A["<img src=x onerror=alert(1)>"] --> B' })),
    null,
    'no markup inside a diagram',
  );
  assert.equal(
    C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'classDiagram' })),
    null,
    'a diagram needs something in it',
  );
  assert.equal(C.parseFigure(JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n A --> B' })).type, 'flowchart');
  const tb = C.parseFigure(
    JSON.stringify({
      kind: 'table',
      title: 't',
      columns: ['Shift', 'Recall', 'Sleep'],
      rows: [['Day', '91%', 7.1], ['Night', '82%'], 'junk', []],
    }),
  );
  assert.deepEqual(tb.rows, [
    ['Day', '91%', '7.1'],
    ['Night', '82%', ''],
  ]);
  assert.equal(C.parseFigure(JSON.stringify({ kind: 'table', columns: ['one'], rows: [['a']] })), null);
  const br = C.parseFigure(
    JSON.stringify({
      kind: 'bars',
      title: 'Recall',
      unit: '%',
      items: [
        { label: 'Day', value: 91 },
        { label: 'Night', value: 82 },
        { label: 'bad', value: 'x' },
        { label: 'neg', value: -1 },
      ],
    }),
  );
  assert.deepEqual(
    br.items.map((x) => x.value),
    [91, 82],
  );
  assert.equal(C.parseFigure(JSON.stringify({ kind: 'bars', items: [{ label: 'only', value: 1 }] })), null);
  assert.equal(C.parseFigure('<svg onload=x>'), null);
  assert.equal(C.parseFigure('{"kind":"flow","items":'), null);
  assert.equal(
    C.parseFigure('{"kind":"flow","items":[{"label":"' + 'x'.repeat(200) + '"},{"label":"b"}]}').items[0].label.length,
    60,
  );
});

console.log(`\n${passed} fixture tests passed\n`);

/* ---------------- Part 2: simulated readers ---------------- */
const { runScenario } = require('./sim.js');
console.log('Part 2: simulated readers (300 per row)');
const base = { textKind: 'varied', wpm: 250, sigma: 0.22, offPace: 0.6 };
const rows = [
  runScenario('sample text, lapse pace 0.6', Object.assign({}, base, { textKind: 'sample' })),
  runScenario('varied prose, lapse pace 0.6', base),
  runScenario('slow reader, 150 wpm', Object.assign({}, base, { wpm: 150 })),
  runScenario('fast reader, 420 wpm', Object.assign({}, base, { wpm: 420 })),
  runScenario('noisy reader (sigma 0.35)', Object.assign({}, base, { sigma: 0.35 })),
  runScenario('slow thumb (0.9 s per tap)', Object.assign({}, base, { overhead: 0.9 })),
  runScenario('lapse only slightly fast (0.85)', Object.assign({}, base, { offPace: 0.85 })),
  runScenario('lapse at normal speed (1.0)', Object.assign({}, base, { offPace: 1.0 })),
  runScenario('uniform sentences, lapse pace 0.6', Object.assign({}, base, { textKind: 'uniform' })),
  runScenario(
    'uniform sentences, lapse at normal speed',
    Object.assign({}, base, { textKind: 'uniform', offPace: 1.0 }),
  ),
  runScenario('never drifts', Object.assign({}, base, { drift: false })),
  runScenario('never drifts, noisy (sigma 0.35)', Object.assign({}, base, { drift: false, sigma: 0.35 })),
  runScenario('never drifts, very noisy (sigma 0.45)', Object.assign({}, base, { drift: false, sigma: 0.45 })),
];
console.table(rows);
