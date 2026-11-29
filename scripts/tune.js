// node scripts/tune.js: tries several values of the tracker's flagAt on simulated readers and prints a table, to
// choose the setting (see src/core/tracker-defaults.js). Each cell: off-pace stretches of 3+ chunks caught, false
// probes per 100 followed chunks (ff), probes put during a stretch (q) and rewinds that reach its start (rw);
// the 'never' readers never go off pace, so their cells show false probes alone.
'use strict';
const { runScenario } = require('../test/helpers/sim.js');
const base = { textKind: 'varied', wpm: 250, sigma: 0.22, offPace: 0.6, readers: 200 };
const scenarios = [
  ['varied 0.6', base],
  ['sample 0.6', Object.assign({}, base, { textKind: 'sample' })],
  ['varied 0.85', Object.assign({}, base, { offPace: 0.85 })],
  ['noisy .35', Object.assign({}, base, { sigma: 0.35 })],
  ['never .35', Object.assign({}, base, { sigma: 0.35, drift: false })],
  ['never .45', Object.assign({}, base, { sigma: 0.45, drift: false })],
];
const rows = [];
for (const flagAt of [0.4, 0.5, 0.6, 0.7]) {
  const row = { flagAt };
  for (const [name, cfg] of scenarios) {
    const result = runScenario(name, cfg, { flagAt });
    row[name] = name.startsWith('never')
      ? result['false flags /100']
      : `${result['lapses of 3+ caught']} ff${result['false flags /100']} q${result['questions right']} rw${result['rewind covers lapse']}`;
  }
  rows.push(row);
}
console.table(rows);
