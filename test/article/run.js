// The article reader, run against stand-in news pages. It has not been run against real news sites.
// SR_DIR=<folder> runs every check against another build, such as the bundled userscript (see test/bundle/run.js).
// Run: node test/article/run.js [name ...]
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
    'userscript',
  ],
  setup: start,
  teardown: stop,
  total: ({ checks, problems: { length: n } }) => `\n${checks} checks, ${n} problem${n === 1 ? '' : 's'}`,
});
