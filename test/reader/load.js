// Loads a module of src/reader under plain Node and returns its named exports: esbuild bundles it to CommonJS in
// memory, as test/helpers/src.js does for modules with a default export.
'use strict';
const path = require('node:path');
const Module = require('node:module');
const { esbuild } = require('../../build/tools.js');

/** The exports of src/reader/<name>.js. */
function reader(name) {
  const file = path.join(__dirname, '..', '..', 'src', 'reader', name + '.js');
  const out = esbuild().buildSync({ entryPoints: [file], bundle: true, format: 'cjs', platform: 'node', write: false });
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports;
}

module.exports = { reader };
