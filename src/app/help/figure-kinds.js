/* The kinds of figure a reader can ask for, the JSON forms Claude answers in, and the request for a figure as
 * plain text. The forms must match what core.parseFigure accepts. Used by the Draw sheet (help/figure.js). */

// the JSON form of each kind the page draws itself, with its limits, as written in the request
const FORM = {
  table:
    '{"kind":"table","title":"...","columns":["..."],"rows":[["..."]]} Two to four columns, at most eight rows, short cells.',
  bars: '{"kind":"bars","title":"...","unit":"...","items":[{"label":"...","value":0}]} Numbers for two to eight things on one scale. Values are plain numbers.',
  flow: '{"kind":"flow","title":"...","items":[{"label":"...","note":"..."}]} Two to six steps, in order, with no branches.',
  parts:
    '{"kind":"parts","title":"...","whole":"...","items":[{"label":"...","note":"..."}]} One thing and its two to six parts, kinds or examples.',
  compare:
    '{"kind":"compare","title":"...","sides":[{"title":"...","points":["..."]},{"title":"...","points":["..."]}]} Exactly two sides, one to four points each.',
};
/**
 * The kinds of figure offered in the Draw sheet, "Best fit" first (it leaves the choice to Claude). Those with
 * `top` show before "More kinds".
 * @type {Array<{ id: string, label: string, top?: boolean, m?: string, use?: string, eg?: string }>}
 *   m: the word a Mermaid diagram of this kind starts with (none for the kinds the page draws itself);
 *   use: what the kind is for, as told to Claude; eg: a small example of its syntax, shown to Claude
 */
export const FIG_KINDS = [
  { id: 'auto', label: 'Best fit', top: true },
  {
    id: 'sequence',
    label: 'Sequence',
    top: true,
    m: 'sequenceDiagram',
    use: 'who sends or does what to whom, in order',
    eg: 'sequenceDiagram\n  Reader->>Page: tap Next\n  Page-->>Reader: next sentence',
  },
  {
    id: 'class',
    label: 'Class',
    top: true,
    m: 'classDiagram',
    use: 'kinds of things, what they hold and how they relate',
    eg: 'classDiagram\n  class Session {\n    +chunks\n    +record()\n  }\n  Session --> Tracker : uses',
  },
  {
    id: 'flowchart',
    label: 'Flowchart',
    top: true,
    m: 'flowchart TD',
    use: 'steps with branches or loops',
    eg: 'flowchart TD\n  A[Start] --> B{Enough data?}\n  B -->|yes| C[Fit the model]\n  B -->|no| A',
  },
  {
    id: 'state',
    label: 'States',
    top: true,
    m: 'stateDiagram-v2',
    use: 'states and what moves between them',
    eg: 'stateDiagram-v2\n  [*] --> Reading\n  Reading --> Drifting: attention leaves\n  Drifting --> Reading: notices',
  },
  { id: 'table', label: 'Table', top: true, use: 'several things compared on the same points, or a list of values' },
  { id: 'bars', label: 'Bar chart', top: true, use: 'numbers for a few things on one scale' },
  { id: 'flow', label: 'Steps', use: 'one thing simply leading to the next' },
  { id: 'parts', label: 'Parts', use: 'one thing and its parts, kinds or examples' },
  { id: 'compare', label: 'Two sides', use: 'two things set against each other' },
  {
    id: 'er',
    label: 'Entities',
    m: 'erDiagram',
    use: 'records and how they link',
    eg: 'erDiagram\n  READER ||--o{ NOTE : marks\n  NOTE {\n    string text\n  }',
  },
  {
    id: 'mindmap',
    label: 'Mind map',
    m: 'mindmap',
    use: 'one topic with branches',
    eg: 'mindmap\n  root((Reading))\n    Pace\n    Notes',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    m: 'timeline',
    use: 'dated events in order',
    eg: 'timeline\n  title Studies\n  2011 : First lab study\n  2015 : First detector',
  },
  {
    id: 'journey',
    label: 'Journey',
    m: 'journey',
    use: 'the steps someone goes through and how each feels, scored 1 to 5',
    eg: 'journey\n  title Reading a paper\n  section Start\n    Open the page: 5: Reader\n    Find the method: 2: Reader',
  },
  {
    id: 'gantt',
    label: 'Gantt',
    m: 'gantt',
    use: 'tasks with start dates and lengths',
    eg: 'gantt\n  title Study plan\n  dateFormat YYYY-MM-DD\n  section Data\n  Collect :a1, 2024-01-01, 30d\n  Analyse :after a1, 20d',
  },
  {
    id: 'pie',
    label: 'Pie',
    m: 'pie',
    use: 'shares of one whole',
    eg: 'pie title Time on task\n  "On task" : 70\n  "Off task" : 30',
  },
  {
    id: 'line',
    label: 'Line chart',
    m: 'xychart-beta',
    use: 'a number that changes across ordered points',
    eg: 'xychart-beta\n  title "Recall by week"\n  x-axis [w1, w2, w3]\n  y-axis "Recall" 0 --> 100\n  line [91, 85, 82]',
  },
  {
    id: 'quadrant',
    label: 'Quadrant',
    m: 'quadrantChart',
    use: 'things placed on two scales, each point between 0 and 1',
    eg: 'quadrantChart\n  title Cost and accuracy\n  x-axis Cheap --> Costly\n  y-axis Rough --> Exact\n  quadrant-1 Costly and exact\n  quadrant-2 Cheap and exact\n  quadrant-3 Cheap and rough\n  quadrant-4 Costly and rough\n  Timing: [0.2, 0.5]\n  Eye tracking: [0.9, 0.9]',
  },
  {
    id: 'radar',
    label: 'Radar',
    m: 'radar-beta',
    use: 'two or three things scored on the same few measures',
    eg: 'radar-beta\n  axis a["Speed"], b["Cost"], c["Accuracy"]\n  curve x["Timing"]{4, 5, 2}\n  curve y["Eye tracking"]{3, 1, 5}',
  },
  {
    id: 'sankey',
    label: 'Sankey',
    m: 'sankey-beta',
    use: 'amounts flowing from sources to targets, one "source,target,amount" per line after a blank line',
    eg: 'sankey-beta\n\nReaders,On task,70\nReaders,Off task,30',
  },
  {
    id: 'treemap',
    label: 'Treemap',
    m: 'treemap-beta',
    use: 'a whole split into sized parts',
    eg: 'treemap-beta\n"Costs"\n    "Staff": 60\n    "Tools": 40',
  },
  {
    id: 'architecture',
    label: 'Architecture',
    m: 'architecture-beta',
    use: 'services, where they sit and what connects them',
    eg: 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api\n  service server(server)[Server] in api\n  db:L -- R:server',
  },
  {
    id: 'block',
    label: 'Blocks',
    m: 'block-beta',
    use: 'named blocks laid out in columns',
    eg: 'block-beta\n  columns 3\n  a["Page"] b["Model"] c["Store"]',
  },
  {
    id: 'c4',
    label: 'C4 context',
    m: 'C4Context',
    use: 'people and systems and who uses what',
    eg: 'C4Context\n  title Reader system\n  Person(a, "Reader")\n  System(b, "Page")\n  Rel(a, b, "uses")',
  },
  {
    id: 'git',
    label: 'Git graph',
    m: 'gitGraph',
    use: 'commits, branches and merges',
    eg: 'gitGraph\n  commit\n  branch dev\n  commit\n  checkout main\n  merge dev',
  },
  {
    id: 'requirement',
    label: 'Requirements',
    m: 'requirementDiagram',
    use: 'requirements and what satisfies them',
    eg: 'requirementDiagram\n  requirement fast {\n    id: 1\n    text: answers quickly\n    risk: low\n    verifymethod: test\n  }\n  element page {\n    type: app\n  }\n  page - satisfies -> fast',
  },
  {
    id: 'kanban',
    label: 'Kanban',
    m: 'kanban',
    use: 'items sorted into columns',
    eg: 'kanban\n  Todo\n    [Write tests]\n  Done\n    [Read the paper]',
  },
];

// chunks before the passage sent with it, so Claude knows what it refers to
const CONTEXT_CHUNKS = 3;

/**
 * The whole request for a figure, as plain text: what the reader sees, can edit, and what is sent.
 * @param {object[]} chunks the session's chunks
 * @param {number[]} idx the chunks to draw, in order
 * @param {object} kind one of FIG_KINDS
 * @returns {string}
 */
export function figurePrompt(chunks, idx, kind) {
  const from = idx[0];
  const to = idx[idx.length - 1];
  const lines = [
    'Turn the passage below into one small figure for a phone screen. Reply with one JSON object and nothing else.',
  ];
  if (kind.id === 'auto') {
    lines.push(
      'Choose the form that makes the passage easiest to understand:',
      '- {"kind":"diagram","title":"...","code":"..."} a Mermaid diagram. Start the code with the word for the kind that fits: ' +
        FIG_KINDS.filter((k) => k.m)
          .map((k) => k.m + ' (' + k.use + ')')
          .join('; ') +
        '.',
      ...['table', 'bars', 'flow', 'parts', 'compare'].map(
        (id) => '- ' + FORM[id] + ' For ' + FIG_KINDS.find((k) => k.id === id).use + '.',
      ),
      '- {"kind":"none","why":"..."} when the passage is a single plain statement that a figure would not make clearer.',
    );
  } else if (kind.m) {
    lines.push(
      'The reader asked for this kind of figure: ' + kind.label + ', for ' + kind.use + '.',
      '- {"kind":"diagram","title":"...","code":"..."} where code is a Mermaid diagram that starts with ' +
        kind.m +
        '. An example of the syntax:',
      kind.eg
        .split('\n')
        .map((l) => '    ' + l)
        .join('\n'),
      '- {"kind":"none","why":"..."} only if the passage truly cannot be shown this way. Say why in a few words.',
    );
  } else {
    lines.push(
      'The reader asked for this kind of figure: ' + kind.label + ', for ' + kind.use + '.',
      '- ' + FORM[kind.id],
      '- {"kind":"none","why":"..."} only if the passage truly cannot be shown this way. Say why in a few words.',
    );
  }
  lines.push(
    'Rules: keep it small, at most ten boxes or twelve lines of content. A label is at most six words. A title is at most eight words.',
    'In Mermaid use plain syntax only: no styling, no click lines, no HTML, no comments.',
    'Use only what the passage says, in its own terms. Do not add facts, steps, numbers or examples.',
    '',
    'What came just before, for context only:',
    chunks
      .slice(Math.max(0, from - CONTEXT_CHUNKS), from)
      .map((c) => c.text)
      .join(' ') || '(this is the start of the text)',
    '',
    'Passage:',
    chunks
      .slice(from, to + 1)
      .map((c) => c.text)
      .join(' '),
  );
  return lines.join('\n');
}
