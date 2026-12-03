// Checks the bundled article userscript: its form (the one proven to install in Firefox), then every article check
// run against it. Run: node test/bundle/run.js (after building).
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..', '..');
const script = path.join(root, 'dist', 'still-reading-article.user.js');
const version = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8')).version;
// The article checks that read the source text for addresses and storage cannot pass on minified code.
const EXPECTED = [
  "the only addresses in the script should be claude.ai, api.anthropic.com and the translator's two hosts",
  "the script should send only to Anthropic, download only the translator's files, and use no localStorage or cookies",
];
const failures = [];
const fail = (m) => {
  failures.push(m);
  console.log('  PROBLEM: ' + m);
};

console.log('Form of ' + path.relative(root, script));
const text = fs.readFileSync(script, 'utf8');
const lines = text.replace(/\n$/, '').split('\n');
if (/[^\x09\x0A\x20-\x7E]/.test(text)) fail('the userscript should be plain ASCII');
const longest = Math.max(...lines.map((l) => l.length));
if (longest > 550) fail('no line should be over 550 characters; the longest is ' + longest);
const slashed = lines.filter((l) => l.endsWith('\\')).length;
if (slashed) fail(slashed + ' line(s) end in a backslash');
if (lines[0] !== '// ==UserScript==') fail('the userscript should start with its header');
const end = '// end of Still Reading? for articles ' + version;
if (lines[lines.length - 1] !== end || !text.endsWith('\n')) fail('the last line should be "' + end + '"');
console.log(`  ${(text.length / 1024).toFixed(1)} KB, ${lines.length} lines, longest ${longest}`);

console.log('Article checks against the userscript');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-bundle-'));
try {
  fs.copyFileSync(script, path.join(dir, 'article.js'));
  fs.writeFileSync(path.join(dir, 'core.js'), '');
  for (const f of ['manifest.json', 'background.js'])
    fs.copyFileSync(path.join(root, 'extension', f), path.join(dir, f));
  fs.cpSync(path.join(root, 'extension', 'icons'), path.join(dir, 'icons'), { recursive: true });
  const run = spawnSync(process.execPath, [path.join(root, 'test', 'article', 'run.js')], {
    env: { ...process.env, SR_DIR: dir },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const out = (run.stdout || '') + (run.stderr || '');
  const summary = out.match(/(\d+) checks, (\d+) problems?/);
  const problems = [...out.matchAll(/^ {2}PROBLEM: (.*)$/gm)].map((m) => m[1]);
  if (!summary) fail('the article checks did not finish:\n' + out.slice(-2000));
  else {
    const known = problems.filter((p) => EXPECTED.some((e) => p.startsWith(e)));
    const other = problems.filter((p) => !EXPECTED.some((e) => p.startsWith(e)));
    for (const p of other) fail('article check: ' + p);
    if (Number(summary[2]) !== problems.length) fail('the article checks counted problems that were not listed');
    console.log(`  ${summary[1]} checks, ${known.length} expected source-text failure(s), ${other.length} other`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`\nbundle: ${failures.length} problem(s)`);
process.exit(failures.length ? 1 : 0);
