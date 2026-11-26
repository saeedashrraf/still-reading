// Finds the tools the build and the tests use: first as normal packages, then in the folders where this
// machine keeps them. Nothing is installed by this project; see docs/REFACTOR_PLAN.md.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const FALLBACKS = ['/opt/npm-tools/node_modules', '/opt/node-tools/node_modules'];

/** The resolved path of `id` (a package name, optionally with a sub-path), or an error naming where we looked. */
function resolveTool(id) {
  try {
    return require.resolve(id);
  } catch (e) {
    /* not installed as a normal package: try the machine's folders */
  }
  for (const dir of FALLBACKS) {
    try {
      return require.resolve(path.join(dir, id));
    } catch (e) {
      /* try the next folder */
    }
  }
  throw new Error('cannot find ' + id + ' (tried a normal require and ' + FALLBACKS.join(', ') + ')');
}

/** The folder of package `name`, for files that are copied rather than required. */
function toolDir(name) {
  try {
    return path.dirname(require.resolve(name + '/package.json'));
  } catch (e) {
    /* not a normal package, or it does not export its package.json: look in the folders */
  }
  for (const dir of [path.join(__dirname, '..', 'node_modules'), ...FALLBACKS]) {
    const p = path.join(dir, name);
    if (fs.existsSync(path.join(p, 'package.json'))) return p;
  }
  throw new Error('cannot find the folder of ' + name);
}

const tool = (id) => require(resolveTool(id));

module.exports = {
  resolveTool,
  toolDir,
  tool,
  playwright: () => tool('playwright'),
  esbuild: () => tool('esbuild'),
  acorn: () => tool('acorn'),
};
