// Opening a PDF: the layout rules on three stand-in papers, then the real page in a browser. Run after building.
// The papers are typeset here (two with LaTeX, one with an office program). No published paper has been tried.
// Run: node test/app/pdf/run.js [layout|page]
'use strict';
const { runSuite } = require('../../helpers/runner.js');

runSuite({
  dir: __dirname,
  label: 'pdf',
  files: ['layout', 'page'],
  total: ({ checks, problems }) => `\n${checks} checks, ${problems.length} problem(s)`,
});
