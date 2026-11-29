// Part 2: the tracker on simulated readers of many kinds, printed as a table (it asserts nothing). It checks the
// code against its own assumptions, not against real people.
'use strict';
const { runScenario } = require('../helpers/sim.js');

module.exports = () => {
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
};
