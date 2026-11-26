// Runs every suite one after another (never two browser suites at once) and exits non-zero if any failed.
'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const SUITES = [
  ['core', 'test/core/run.js'],
  ['reader', 'test/reader/run.js'],
  ['app', 'test/app/run.js'],
  ['pdf', 'test/app/pdf/run.js'],
  ['article', 'test/article/run.js'],
  ['feed', 'test/feed/run.js'],
  ['bundle', 'test/bundle/run.js'],
];
/** Runs one suite, showing its output as it comes, and resolves with its exit code and output. */
function run(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, file)], { cwd: root });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      process.stdout.write(d);
    });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('close', (code) => resolve({ code, out }));
  });
}

(async () => {
  const results = [];
  for (const [name, file] of SUITES) {
    console.log(`\n===== ${name}: node ${file}`);
    const started = Date.now();
    const { code, out } = await run(file);
    const totals = out.match(/^.*(?:\d+ checks, \d+ problem|\d+ fixture tests passed|bundle: \d+ problem).*$/gm) || [];
    const total = totals.length ? totals[totals.length - 1].trim() : '(no total)';
    results.push({ name, ok: code === 0, total, secs: Math.round((Date.now() - started) / 1000) });
  }
  console.log('\n===== summary');
  for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.name.padEnd(8)} ${r.total} (${r.secs} s)`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})();
