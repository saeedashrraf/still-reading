// A stand-in for the on-device translator's downloads: answers for the two hosts the readers fetch the engine and
// the language packs from, so that the real plumbing runs (downloading, keeping, starting the engine in a worker or
// on the page, loading packs, translating) without the real engine, which this machine cannot download.
// The stand-in engine keeps the contract of the real script: it reads the global Module, asks it for its
// WebAssembly, and offers BlockingService, TranslationModel, AlignedMemory and the vectors. Its "translation" is the
// text behind the packs it went through and where it ran: "[deen>enfr worker] text".
'use strict';

const GLUE = `
var Module = typeof Module !== 'undefined' ? Module : {};
(function () {
  var where = typeof importScripts === 'function' ? 'worker' : 'page';
  function List() { this.items = []; }
  List.prototype.push_back = function (x) { this.items.push(x); };
  List.prototype.delete = function () {};
  List.prototype.get = function (i) { return this.items[i]; };
  Module.instantiateWasm({ env: {} }, function (instance) {
    Module.asm = instance.exports;
    Module.AlignedMemory = function (size, alignment) { this.bytes = new Int8Array(size); this.alignment = alignment; };
    Module.AlignedMemory.prototype.getByteArrayView = function () { return this.bytes; };
    Module.AlignedMemoryList = List;
    Module.VectorString = List;
    Module.VectorResponseOptions = List;
    Module.TranslationModel = function (config, model, lex, vocabs) {
      if (!/gemm-precision: int8shiftAlphaAll/.test(config)) throw new Error('config');
      if (model.alignment !== 256 || lex.alignment !== 64 || !vocabs.items.length) throw new Error('memory');
      this.name = String.fromCharCode.apply(null, model.bytes);
    };
    Module.BlockingService = function () {};
    var answer = function (names, input) {
      var out = new List();
      input.items.forEach(function (text) {
        out.push_back({ getTranslatedText: function () { return '[' + names + ' ' + where + '] ' + text; } });
      });
      return out;
    };
    Module.BlockingService.prototype.translate = function (m, input) { return answer(m.name, input); };
    Module.BlockingService.prototype.translateViaPivoting = function (a, b, input) {
      return answer(a.name + '>' + b.name, input);
    };
    Module.onRuntimeInitialized();
  });
})();
`;
// the smallest WebAssembly module there is: the magic number and the version
const WASM = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
const file = (name, size) => ({ name, size, estimatedCompressedSize: size, modelType: 'prod' });
const REGISTRY = {};
for (const pack of ['deen', 'ende', 'enfr']) {
  REGISTRY[pack] = {
    model: file('model.' + pack + '.bin', 4),
    lex: file('lex.' + pack + '.bin', 3),
    vocab: file('vocab.' + pack + '.spm', 3),
  };
}

/**
 * Answers for the two hosts in this browser context.
 * @param {object} ctx a Playwright browser context
 * @returns {Promise<string[]>} the addresses asked for, added to as they come
 */
async function standIn(ctx) {
  const asked = [];
  const reply = (route, body, type) =>
    route.fulfill({ status: 200, body, contentType: type, headers: { 'access-control-allow-origin': '*' } });
  await ctx.route('https://cdn.jsdelivr.net/**', (route) => {
    const url = route.request().url();
    asked.push(url);
    return url.endsWith('.wasm') ? reply(route, WASM, 'application/wasm') : reply(route, GLUE, 'text/javascript');
  });
  await ctx.route('https://storage.googleapis.com/**', (route) => {
    const url = route.request().url();
    asked.push(url);
    if (url.endsWith('registry.json')) return reply(route, JSON.stringify(REGISTRY), 'application/json');
    const m = /\/(\w{4})\/(model|lex|vocab)\.\w{4}\.\w+$/.exec(url);
    if (!m || !REGISTRY[m[1]])
      return route.fulfill({ status: 404, body: 'no', headers: { 'access-control-allow-origin': '*' } });
    // a model's bytes are its pack's name, which the stand-in engine reads back
    return reply(route, m[2] === 'model' ? Buffer.from(m[1]) : Buffer.from('abc'), 'application/octet-stream');
  });
  return asked;
}

module.exports = { standIn };
