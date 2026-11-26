// The Claude version: a walk-through of the built page (dist/index.html) in headless Chrome. Run after building.
//   phone, no Claude: start page, reading, settings, the drift question, results, notes, replay, profile
//   phone, Claude + database + downloads mocked: ask with a time budget, Help, notes, memory check, follow-up,
//     profile, a second device, the chat bridge, figures and diagrams, shortening, deleting
//   robustness: tiny phone, desktop keyboard and wheel, reduced motion, storage failure, odd and hostile input
//   page hygiene, reading aloud, and the thread layout
// Run: node test/app/run.js [name ...]   Screenshots go to shots/. The PDF checks are in test/app/pdf/.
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
