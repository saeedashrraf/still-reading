// Checks parseFigure: a figure from Claude is drawn only when it has a known kind and enough in it; texts and
// lists are cut to what the sheet can show; a diagram that could style, link or run script is refused.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');

module.exports = () => {
  test('a figure from Claude is drawn only when it has a known shape', () => {
    const flow = core.parseFigure(
      'Here it is:\n```json\n{"kind":"flow","title":"How bread stales","items":[{"label":"Bread cools","note":"starch sets"},"Water moves",{"label":""},{"label":"Crumb hardens"}]}\n```',
    );
    assert.equal(flow.kind, 'flow');
    assert.deepEqual(
      flow.items.map((x) => x.label),
      ['Bread cools', 'Water moves', 'Crumb hardens'],
    );
    assert.equal(core.parseFigure('{"kind":"flow","items":[{"label":"only one"}]}'), null);
    assert.equal(
      core.parseFigure('{"kind":"parts","title":"","whole":"A loaf","items":["Crust","Crumb"]}').whole,
      'A loaf',
    );
    const cmp = core.parseFigure(
      '{"kind":"compare","title":"t","sides":[{"title":"Fridge","points":["stales fast",7]},{"title":"Freezer","points":["stops it"]}]}',
    );
    assert.deepEqual(
      cmp.sides.map((s) => s.points.length),
      [1, 1],
    );
    assert.equal(core.parseFigure('{"kind":"compare","sides":[{"title":"one","points":["x"]}]}'), null);
    assert.deepEqual(core.parseFigure('{"kind":"none","why":"It is a single plain fact."}'), {
      kind: 'none',
      why: 'It is a single plain fact.',
    });
    assert.equal(core.parseFigure('{"kind":"pie"}'), null);
    const dg = core.parseFigure(
      JSON.stringify({
        kind: 'diagram',
        title: 'Who asks whom',
        code: '%%{init: {"theme":"dark"}}%%\nsequenceDiagram\n  Reader->>Page: tap Next\n  click Page href "javascript:alert(1)"\n  Page-->>Reader: next sentence',
      }),
    );
    assert.equal(dg.type, 'sequenceDiagram');
    assert.ok(!/init|click|javascript/.test(dg.code) && /Reader->>Page: tap Next/.test(dg.code));
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'zenuml\n A->B: hi' })),
      null,
      'only known diagrams',
    );
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'pie title Pets\n "Dogs" : 3' })).type,
      'pie',
    );
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'xychart-beta\n  x-axis [a, b]\n  line [1, 2]' })).type,
      'xychart',
    );
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'sankey-beta\n\nA,B,10' })).code,
      'sankey-beta\n\nA,B,10',
      'the blank line a sankey needs is kept',
    );
    assert.equal(
      core.parseFigure(
        JSON.stringify({
          kind: 'diagram',
          code: 'gantt\n  title Once = done\n  section A\n  Task :a1, 2024-01-01, 3d',
        }),
      ).type,
      'gantt',
    );
    assert.equal(core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'piechart\n x' })), null);
    assert.equal(
      core.parseFigure(
        JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n A["<img src=x onerror=alert(1)>"] --> B' }),
      ),
      null,
      'no markup inside a diagram',
    );
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'classDiagram' })),
      null,
      'a diagram needs something in it',
    );
    assert.equal(
      core.parseFigure(JSON.stringify({ kind: 'diagram', code: 'flowchart TD\n A --> B' })).type,
      'flowchart',
    );
    const tb = core.parseFigure(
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
    assert.equal(core.parseFigure(JSON.stringify({ kind: 'table', columns: ['one'], rows: [['a']] })), null);
    const br = core.parseFigure(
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
    assert.equal(core.parseFigure(JSON.stringify({ kind: 'bars', items: [{ label: 'only', value: 1 }] })), null);
    assert.equal(core.parseFigure('<svg onload=x>'), null);
    assert.equal(core.parseFigure('{"kind":"flow","items":'), null);
    assert.equal(
      core.parseFigure('{"kind":"flow","items":[{"label":"' + 'x'.repeat(200) + '"},{"label":"b"}]}').items[0].label
        .length,
      60,
    );
  });
};
