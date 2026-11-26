// The core under plain Node. The fixture tests assert exact behaviour on fixtures with a known structure. Then
// simulate measures the detector on simulated readers: that checks the code against its own assumptions (the lab
// finding); it is not evidence about real people.
// Run: node test/core/run.js [name ...]
'use strict';
const { runSuite } = require('../helpers/runner.js');
const { counts } = require('../helpers/core-test.js');

runSuite({
  dir: __dirname,
  label: 'core',
  files: ['text', 'tracker', 'time', 'notes', 'profile', 'quiz', 'figure'],
  tail: ['simulate'],
  total: () => `\n${counts.passed} fixture tests passed\n`,
});
