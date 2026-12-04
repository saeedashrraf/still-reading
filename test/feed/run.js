// The browser checks of the feed reader, against X and Facebook stand-in pages in test/fixtures served from a local
// address (test/helpers/feed.js). It has not been run against the real sites. Each page gets a fake clock
// (window.__srNow); claude-window.js puts in the stand-ins for Claude, window.open and the clipboard.
// Build first (npm run -s build), and run only one browser suite at a time:
//   all:       flock /tmp/sr-browser.lock node test/feed/run.js
//   one file:  flock /tmp/sr-browser.lock node test/feed/run.js pace    (name without .js; several may be named)
// Files in one array below share one page and run in order: naming one also runs those before it in its array.
// The last line must read "106 checks, 0 problem(s)".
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
    'translate',
  ],
  setup: start,
  teardown: stop,
  total: ({ checks, problems }) => `\n${checks} checks, ${problems.length} problem(s)`,
});
