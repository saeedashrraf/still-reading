// Runs the files of one suite in order and prints its total. Each file exports `async (env, shared) => {...}`.
// Files listed together in an array are one scenario on one page: each continues from the state the one before
// left in `shared`, so naming one of them on the command line also runs the ones before it in that group.
// Run a suite: node test/<suite>/run.js [name ...]   (names are file names without .js)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { counts } = require('./checks.js');

/** The units to run: all of them, or those holding the files named (cut after the last one named). */
function select(units, names) {
  if (!names.length) return units;
  const known = units.flat();
  const unknown = names.filter((n) => !known.includes(n));
  if (unknown.length) {
    console.error(`no such file: ${unknown.join(', ')}\nfiles: ${known.join(', ')}`);
    process.exit(2);
  }
  return units
    .map((u) => {
      if (!Array.isArray(u)) return names.includes(u) ? u : null;
      const last = Math.max(...names.map((n) => u.indexOf(n)));
      return last < 0 ? null : u.slice(0, last + 1);
    })
    .filter(Boolean);
}

/** Loads a file of the suite (.js or .mjs) and returns its exported function. */
async function load(dir, name) {
  const file = ['.js', '.mjs'].map((ext) => path.join(dir, name + ext)).find((f) => fs.existsSync(f));
  return (await import(pathToFileURL(file).href)).default;
}

// Runs the units in order; the files of one unit share one `shared` object.
async function runUnits(dir, label, units, env) {
  for (const unit of units) {
    const shared = {};
    for (const name of Array.isArray(unit) ? unit : [unit]) {
      console.log(`-- ${label}/${name}`);
      await (
        await load(dir, name)
      )(env, shared);
    }
  }
}

/**
 * Runs a suite. `files`: names in order, an array for files that share one page. `setup` returns what every file
 * gets as `env` and `teardown` closes it. `total` gives the total line; `tail` files run after it.
 */
async function runSuite({ dir, label, files, setup, teardown, total, tail = [] }) {
  try {
    const names = process.argv.slice(2);
    const units = select([...files, ...tail], names);
    const head = units.filter((u) => !tail.includes(u));
    const env = setup ? await setup() : {};
    await runUnits(dir, label, head, env);
    if (teardown) await teardown(env);
    console.log(total(counts));
    await runUnits(
      dir,
      label,
      units.filter((u) => tail.includes(u)),
      env,
    );
  } catch (e) {
    console.error(e);
    process.exit(2);
  }
  process.exit(counts.problems.length ? 1 : 0);
}

module.exports = { runSuite };
