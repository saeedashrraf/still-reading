// The checks for opening a PDF in the Claude version: layout.mjs tests the layout rules on three stand-in papers
// (typeset here, two with LaTeX and one with an office program; no published paper has been tried), and page.mjs
// opens them in the built page in headless Chrome. Build first (npm run -s build); one browser suite at a time:
//   all:       flock /tmp/sr-browser.lock node test/app/pdf/run.js
//   one file:  flock /tmp/sr-browser.lock node test/app/pdf/run.js layout     (or page)
// The last line must read "50 checks, 0 problem(s)".
'use strict';
const { runSuite } = require('../../helpers/runner.js');

runSuite({
  dir: __dirname,
  label: 'pdf',
  files: ['layout', 'page'],
  total: ({ checks, problems }) => `\n${checks} checks, ${problems.length} problem(s)`,
});
