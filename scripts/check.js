// Structure check: line length, file length and the layer rules (ALLOWED below), over src, build and test.
// Run: node scripts/check.js [--all]   (--all lists every long line instead of a summary)
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const DIRS = ['src', 'build', 'test'];
const SKIP = [path.join('test', 'fixtures')];
const EXT = /\.(js|mjs|cjs|css|html)$/;
const MAX_LINE = 120;
const MAX_FILE = 300;
// a string, template or regular expression this long cannot sensibly be broken
const UNWRAPPABLE = 60;
const LAYERS = ['core', 'reader', 'app', 'article', 'feed'];
// which layers each layer may import from (its own folder is always allowed)
const ALLOWED = {
  core: [],
  reader: ['core'],
  app: ['core', 'reader'],
  article: ['core', 'reader'],
  feed: ['core', 'reader'],
};
const showAll = process.argv.includes('--all');

function files(dir) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs) || SKIP.includes(dir)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return files(rel);
    return EXT.test(e.name) ? [rel] : [];
  });
}

/**
 * True for a long line that wrapping would not make easier to read: page text in the HTML template, a style rule,
 * a data: URL, or a line whose length comes from one string, template or regular expression rather than from code.
 * Such a line may run past MAX_LINE, and so may any line inside a template that spans several lines (the caller
 * tracks those); everything else has to fit.
 */
function cannotWrap(rel, line) {
  if (/\.(html|css)$/.test(rel)) return true;
  if (/data:[a-z]+\/[a-z0-9.+-]+[;,]/i.test(line)) return true;
  if (/^\s*(\/\/|\*|\/\*)/.test(line) && /https?:\/\//.test(line)) return true;
  // what is left of the line once its longest quoted or slashed run is taken out
  const runs = line.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`?|\/(?:[^/\\\n]|\\.)+\/[a-z]*/g) || [];
  const longest = runs.reduce((a, b) => (b.length > a.length ? b : a), '');
  if (longest.length >= UNWRAPPABLE && line.length - longest.length <= MAX_LINE) return true;
  return false;
}

/** The layer a file under src/ belongs to, or null. */
function layerOf(rel) {
  const parts = rel.split(path.sep);
  return parts[0] === 'src' && LAYERS.includes(parts[1]) ? parts[1] : null;
}

function importsOf(text) {
  const out = [];
  const re =
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]/g;
  for (const m of text.matchAll(re)) out.push(m[1] || m[2] || m[3]);
  return out;
}

const report = [];
const layerProblems = [];
const longLines = [];
for (const rel of DIRS.flatMap(files)) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  const lines = text.replace(/\n$/, '').split('\n');
  const long = [];
  let inTemplate = false; // inside a template that runs over several lines: page text or style rules, not code
  lines.forEach((l, i) => {
    const startsInside = inTemplate;
    if (((l.match(/(?<!\\)`/g) || []).length & 1) === 1) inTemplate = !inTemplate;
    if (l.length > MAX_LINE && !startsInside && !inTemplate && !cannotWrap(rel, l))
      long.push({ n: i + 1, len: l.length });
  });
  const tooLong = lines.length > MAX_FILE;
  if (long.length || tooLong) report.push({ rel, lines: lines.length, long });
  for (const l of long) longLines.push({ rel, ...l });
  const layer = layerOf(rel);
  if (!layer || !/\.(js|mjs|cjs)$/.test(rel)) continue;
  for (const spec of importsOf(text)) {
    if (!spec.startsWith('.')) {
      if (layer === 'core' || layer === 'reader') layerProblems.push(`${rel}: ${layer} imports the package "${spec}"`);
      continue;
    }
    const target = path.relative(root, path.resolve(path.dirname(path.join(root, rel)), spec));
    const to = layerOf(target);
    if (!target.startsWith('src' + path.sep)) layerProblems.push(`${rel}: imports "${spec}" from outside src/`);
    else if (to !== layer && !ALLOWED[layer].includes(to)) {
      layerProblems.push(`${rel}: ${layer} may not import from ${to || 'outside the layers'} ("${spec}")`);
    }
  }
}

const longFiles = report.filter((r) => r.lines > MAX_FILE).sort((a, b) => b.lines - a.lines);
const withLong = report.filter((r) => r.long.length).sort((a, b) => b.long.length - a.long.length);
if (longFiles.length) {
  console.log(`Files over ${MAX_FILE} lines (${longFiles.length}):`);
  for (const r of longFiles) console.log(`  ${r.rel}: ${r.lines} lines`);
}
if (withLong.length) {
  console.log(`Lines over ${MAX_LINE} characters: ${longLines.length} in ${withLong.length} file(s)`);
  for (const r of withLong.slice(0, 25)) {
    console.log(`  ${r.rel}: ${r.long.length} (longest ${Math.max(...r.long.map((l) => l.len))})`);
  }
  if (withLong.length > 25) console.log(`  ... and ${withLong.length - 25} more file(s)`);
  const worst = longLines.sort((a, b) => b.len - a.len);
  console.log('Worst lines:');
  for (const l of showAll ? worst : worst.slice(0, 10)) console.log(`  ${l.rel}:${l.n} ${l.len} characters`);
}
if (layerProblems.length) {
  console.log(`Layer rules broken (${layerProblems.length}):`);
  for (const p of layerProblems) console.log('  ' + p);
}
const bad = longFiles.length + longLines.length + layerProblems.length;
console.log(bad ? '\ncheck failed' : 'check passed');
process.exit(bad ? 1 : 0);
