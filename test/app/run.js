// The browser checks of the Claude version: the built page (dist/index.html) in headless Chrome, on a phone unless
// a file says otherwise, with a fake clock (window.__srNow) and, where a file asks for it, a stand-in platform.
// Build first (npm run -s build), and run only one browser suite at a time:
//   all:       flock /tmp/sr-browser.lock node test/app/run.js
//   one file:  flock /tmp/sr-browser.lock node test/app/run.js zoom     (file name without .js; several may be named)
// Files in one array below share one page and run in order: naming one also runs those before it in its array.
// The last line must read "301 checks, 0 problem(s)" (fewer checks when only some files run). Screenshots go to
// shots/. The PDF checks are a separate suite: test/app/pdf/run.js.
'use strict';
const { runSuite } = require('../helpers/runner.js');
const { launch } = require('../helpers/app.js');

runSuite({
  dir: __dirname,
  label: 'app',
  files: [
    ['home', 'reading', 'settings', 'probes', 'results', 'notes', 'replay', 'profile'],
    [
      'claude-ask',
      'help',
      'claude-notes',
      'quiz',
      'followup',
      'claude-profile',
      'sync',
      'bridge',
      'figures',
      'figure-request',
      'zoom',
      'diagrams',
      'diagram-errors',
      'chat-record',
      'shorten',
      'delete',
    ],
    'small-phone',
    'desktop',
    'reduced-motion',
    'storage-failure',
    'odd-input',
    'hygiene',
    'voice-claude',
    'voice-device',
    'voice-title',
    'voice-none',
    'thread',
    'long-sentence',
    'dark-theme',
  ],
  setup: async () => ({ browser: await launch() }),
  teardown: ({ browser }) => browser.close(),
  total: ({ checks, problems }) => `\n${checks} checks, ${problems.length} problem(s)`,
});
