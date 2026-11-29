// Finds the tools the build, the tests and the scripts use (esbuild, acorn, playwright, pdfjs-dist, mermaid): first as
// normal packages, then in the folders where this machine keeps them. Nothing is installed by this project, and
// there is no network, so a missing tool is an error that names where it looked.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Where this machine keeps its tools when they are not installed as normal packages.
const FALLBACKS = ['/opt/npm-tools/node_modules', '/opt/node-tools/node_modules'];

/**
 * The resolved path of a package, or an error naming where it looked.
 * @param {string} id a package name, optionally with a sub-path ('pdfjs-dist/legacy/build/pdf.mjs')
 * @returns {string}
 */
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

/**
 * The folder of a package, for files that are copied rather than required.
 * @param {string} name the package name
 * @returns {string}
 */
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

/**
 * A package, loaded.
 * @param {string} id as for resolveTool
 */
const tool = (id) => require(resolveTool(id));

module.exports = {
  resolveTool,
  toolDir,
  tool,
  // the packages the build and the tests load by name
  playwright: () => tool('playwright'),
  esbuild: () => tool('esbuild'),
  acorn: () => tool('acorn'),
};
