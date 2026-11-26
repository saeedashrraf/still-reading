// The X and Facebook feed reader, run against stand-in pages. It has not been run against the real sites.
// Run: node test/feed/run.js [name ...]
'use strict';
const { runSuite } = require('../helpers/runner.js');
const { start, stop } = require('../helpers/feed.js');

runSuite({
  dir: __dirname,
  label: 'feed',
  files: [
    'source',
    [
      'x-start',
      'photos',
      'sentences',
      'full-text',
      'claude-window',
      'paste',
      'claude-key',
      'pace',
      'videos',
      'flicking',
      'to-the-end',
      'keep-export',
    ],
    ['facebook', 'android', 'no-posts'],
  ],
  setup: start,
  teardown: stop,
  total: ({ checks, problems }) => `\n${checks} checks, ${problems.length} problem(s)`,
});
