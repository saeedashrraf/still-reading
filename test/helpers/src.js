// Loads a module from src/ under plain Node: esbuild bundles it to CommonJS in memory, and the default export
// (the module's API as one object) is returned. Used by core.js and sample.js beside this file.
'use strict';
const path = require('node:path');
const Module = require('node:module');
const { esbuild } = require('../../build/tools.js');

function loadSrc(rel) {
  const file = path.join(__dirname, '..', '..', rel);
  const out = esbuild().buildSync({ entryPoints: [file], bundle: true, format: 'cjs', platform: 'node', write: false });
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports.default;
}

module.exports = { loadSrc };
