// The browser checks of the article reader, against stand-in pages in test/fixtures served from a local address
// (test/helpers/article.js). It has not been run against real news sites. Each page gets a fake clock
// (window.__srNow); the files that need Claude or a voice put stand-ins in the page themselves.
// Build first (npm run -s build), and run only one browser suite at a time:
//   all:       flock /tmp/sr-browser.lock node test/article/run.js
//   one file:  flock /tmp/sr-browser.lock node test/article/run.js voice    (name without .js; several may be named)
// Files in one array below share one page and run in order: naming one also runs those before it in its array.
// The last line must read "180 checks, 0 problems". SR_DIR=<folder> runs every check against another build, such
// as the bundled userscript (see test/bundle/run.js).
'use strict';
const { runSuite } = require('../helpers/runner.js');
const { start, stop } = require('../helpers/article.js');

runSuite({
  dir: __dirname,
  label: 'article',
  files: [
    'source',
    ['extract', 'reading', 'help', 'settings', 'aids', 'finish'],
    'other-pages',
    'archive',
    ['features', 'listening', 'highlight', 'voice', 'contents', 'answers', 'drawing', 'strip'],
    'thread',
    'long-sentence',
    'dark-theme',
    ['videos', 'paragraph', 'short-steps'],
    'translate',
    'translate-engine',
    'hold-word',
    'userscript',
  ],
  setup: start,
  teardown: stop,
  total: ({ checks, problems: { length: n } }) => `\n${checks} checks, ${n} problem${n === 1 ? '' : 's'}`,
});
