// The shared reading engine (src/reader) under plain Node: every function it exports, on small made-up inputs.
// Run: node test/reader/run.js [name ...]
'use strict';
const { runSuite } = require('../helpers/runner.js');
const { counts } = require('../helpers/core-test.js');

runSuite({
  dir: __dirname,
  label: 'reader',
  files: [
    'themes',
    'settings',
    'thread',
    'session',
    'highlight',
    'sound',
    'claude-client',
    'voice',
    'translate',
    'words',
  ],
  total: () => `\n${counts.passed} fixture tests passed\n`,
});
