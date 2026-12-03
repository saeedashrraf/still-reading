/* Translation on the device, the doing: downloads the engine and the language packs once, keeps them, starts the
 * engine and translates. The reckoning (which packs, where, how large) is in translate.js.
 * The downloading and keeping is in translate-files.js.
 * The engine runs in a worker made from the downloaded script; where a site does not allow that, on the page's own
 * thread. The tests answer for the engine (window.__srTranslate). Each program makes its own with
 * makeTranslator(). Used by src/article/translate.js and src/feed/translate.js. */
import { ENGINE_BASE, ENGINE_FILES, PACKS_BASE, modelConfig, packFiles } from './translate.js';
import { addReady, fail, fileBytes, readyList } from './translate-files.js';

const ENGINE_START_MS = 30000; // how long the engine may take to start before the other way is tried
const ENGINE_WIRE_BYTES = 5500000; // about what the engine's two files weigh, for the progress bar

// ---- the engine. The two pieces below are text, not code of this file: they run beside the downloaded script,
// in a worker or in a function, and must not depend on anything here. srModule: what the script is told before it
// starts (how to get its WebAssembly, and plain-JavaScript stand-ins for the matrix routines only Firefox's own
// build has). srApi: the few calls the readers need, on the started engine.
const ENGINE_SOURCE = `
function srModule(wasm, ok, bad) {
  var names = { int8_prepare_a: 'int8PrepareAFallback', int8_prepare_b: 'int8PrepareBFallback',
    int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback',
    int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback',
    int8_prepare_bias: 'int8PrepareBiasFallback', int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback',
    int8_select_columns_of_b: 'int8SelectColumnsOfBFallback' };
  var config = {
    instantiateWasm: function (info, accept) {
      var gemm = {};
      Object.keys(names).forEach(function (name) {
        gemm[name] = function () { return config.asm[names[name]].apply(null, arguments); };
      });
      info.wasm_gemm = gemm;
      wasm.then(function (bytes) { return WebAssembly.instantiate(bytes, info); })
        .then(function (made) { accept(made.instance); }).catch(bad);
      return {};
    },
    onRuntimeInitialized: function () { ok(); },
    onAbort: function (why) { bad(why); },
    print: function () {},
    printErr: function () {}
  };
  return config;
}
function srApi(Module) {
  var service = new Module.BlockingService({ cacheSize: 0 });
  var models = {};
  function aligned(buffer, alignment) {
    var bytes = new Int8Array(buffer);
    var memory = new Module.AlignedMemory(bytes.byteLength, alignment);
    memory.getByteArrayView().set(bytes);
    return memory;
  }
  return {
    load: function (pack, files) {
      if (models[pack]) return true;
      var vocabs = new Module.AlignedMemoryList();
      files.vocabs.forEach(function (vocab) { vocabs.push_back(aligned(vocab, 64)); });
      models[pack] = new Module.TranslationModel(
        files.config, aligned(files.model, 256), aligned(files.lex, 64), vocabs, null);
      return true;
    },
    translate: function (route, texts) {
      var input = new Module.VectorString();
      var options = new Module.VectorResponseOptions();
      texts.forEach(function (text) {
        input.push_back(text);
        options.push_back({ alignment: false, html: false, qualityScores: false });
      });
      var made = route.length > 1
        ? service.translateViaPivoting(models[route[0]], models[route[1]], input, options)
        : service.translate(models[route[0]], input, options);
      input.delete();
      options.delete();
      var out = [];
      for (var i = 0; i < texts.length; i++) out.push(made.get(i).getTranslatedText());
      made.delete();
      return out;
    }
  };
}
`;
const WORKER_BEFORE = `
var srGive, srOk, srBad;
var srWasm = new Promise(function (give) { srGive = give; });
var srReady = new Promise(function (ok, bad) { srOk = ok; srBad = bad; });
var Module = srModule(srWasm, srOk, srBad);
`;
const WORKER_AFTER = `
var srCalls;
srReady.then(function () { srCalls = srApi(Module); self.postMessage({ ready: true }); },
  function (why) { self.postMessage({ failed: String(why) }); });
self.onmessage = function (event) {
  var call = event.data;
  if (call.wasm) { srGive(call.wasm); return; }
  try { self.postMessage({ id: call.id, result: srCalls[call.name].apply(null, call.args) }); }
  catch (e) { self.postMessage({ id: call.id, error: String((e && e.message) || e) }); }
};
`;
const within = (ms, promise) =>
  Promise.race([promise, new Promise((_, bad) => setTimeout(() => bad(fail('engine', 'slow')), ms))]);

// The engine in a worker, so that translating never holds up the page.
function workerEngine(glue, wasm) {
  const source = new Blob([ENGINE_SOURCE, WORKER_BEFORE, glue, '\n', WORKER_AFTER], { type: 'text/javascript' });
  const address = URL.createObjectURL(source);
  const worker = new Worker(address);
  const waiting = new Map();
  let nextId = 1;
  const started = new Promise((ok, bad) => {
    worker.onerror = (e) => bad(fail('engine', (e && e.message) || 'worker'));
    worker.onmessage = (event) => {
      const data = event.data;
      if (data.ready) return ok();
      if (data.failed) return bad(fail('engine', data.failed));
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if (call) data.error ? call.bad(fail('engine', data.error)) : call.ok(data.result);
      return undefined;
    };
  });
  worker.postMessage({ wasm });
  const call = (name, args, transfer) =>
    new Promise((ok, bad) => {
      const id = nextId++;
      waiting.set(id, { ok, bad });
      worker.postMessage({ id, name, args }, transfer || []);
    });
  return within(ENGINE_START_MS, started).then(
    () => {
      URL.revokeObjectURL(address);
      return {
        load: (pack, files, buffers) => call('load', [pack, files], buffers),
        translate: (r, t) => call('translate', [r, t]),
      };
    },
    (e) => {
      worker.terminate();
      throw e;
    },
  );
}
// The engine on the page's own thread, for sites that allow no worker made this way.
async function pageEngine(glue, wasm) {
  const parts = new Function(ENGINE_SOURCE + '\nreturn { srModule: srModule, srApi: srApi };')();
  let config;
  const started = new Promise((ok, bad) => {
    config = parts.srModule(Promise.resolve(wasm), ok, bad);
  });
  const Module = new Function('Module', glue + '\nreturn Module;')(config);
  await within(ENGINE_START_MS, started);
  const calls = parts.srApi(Module);
  const soon = (run) => new Promise((ok) => setTimeout(() => ok(run()), 0)); // lets the page draw first
  return {
    load: (pack, files) => soon(() => calls.load(pack, files)),
    translate: (r, t) => soon(() => calls.translate(r, t)),
  };
}

/**
 * A translator for one program.
 * @returns {{
 *   isReady: (route: string[]) => Promise<boolean>,
 *   prepare: (route: string[], onProgress?: (share: number) => void) => Promise<void>,
 *   translate: (route: string[], texts: string[]) => Promise<string[]>,
 *   registry: () => object | null }}
 *   isReady: whether the route's packs are already on the device. prepare: downloads what is missing and starts
 *   the engine; rejects with code 'net', 'pack' or 'engine'. translate: the texts in the route's last language.
 */
export function makeTranslator() {
  const hook = () => (typeof window.__srTranslate === 'function' ? window.__srTranslate : null); // tests
  const hooked = new Set();
  const loaded = new Set();
  let registry = null;
  let engine = null;

  async function prepare(route, onProgress) {
    const say = (share) => onProgress && onProgress(Math.max(0, Math.min(1, share)));
    if (hook()) {
      route.forEach((pack) => hooked.add(pack));
      return say(1);
    }
    try {
      if (!registry) registry = JSON.parse(new TextDecoder().decode(await fileBytes(PACKS_BASE + 'registry.json')));
    } catch (e) {
      throw fail('net', 'registry');
    }
    const wanted = route
      .filter((pack) => !loaded.has(pack))
      .map((pack) => ({ pack, files: packFiles(pack, registry) }));
    if (wanted.some((w) => !w.files.length)) throw fail('pack');
    const total =
      (engine ? 0 : ENGINE_WIRE_BYTES) + wanted.reduce((sum, w) => sum + w.files.reduce((s, f) => s + f.wire, 0), 0);
    let done = 0;
    const get = async (url, weight) => {
      const bytes = await fileBytes(url, (soFar) => say((done + Math.min(soFar, weight)) / total));
      done += weight;
      say(done / total);
      return bytes;
    };
    if (!engine) {
      const glue = new TextDecoder().decode(await get(ENGINE_BASE + ENGINE_FILES[0], ENGINE_WIRE_BYTES * 0.1));
      const wasm = await get(ENGINE_BASE + ENGINE_FILES[1], ENGINE_WIRE_BYTES * 0.9);
      const start = () => {
        try {
          return workerEngine(glue, wasm.slice(0));
        } catch (e) {
          return Promise.reject(e);
        }
      };
      engine = start()
        .catch(() => pageEngine(glue, wasm))
        .catch((e) => {
          engine = null;
          throw fail('engine', String((e && e.message) || e));
        });
    }
    const running = await engine;
    for (const { pack, files } of wanted) {
      const buffers = [];
      for (const f of files) buffers.push(await get(f.url, f.wire));
      const model = buffers[0];
      const lex = buffers[1];
      const vocabs = buffers.slice(2);
      await running.load(pack, { config: modelConfig(files[0].name), model, lex, vocabs }, buffers);
      loaded.add(pack);
    }
    await addReady(route);
    return say(1);
  }
  return {
    registry: () => registry,
    isReady: async (route) => {
      if (hook()) return route.every((pack) => hooked.has(pack));
      if (route.every((pack) => loaded.has(pack))) return true;
      const here = await readyList().catch(() => []);
      return route.every((pack) => here.includes(pack));
    },
    prepare,
    translate: async (route, texts) => {
      const answer = hook();
      if (answer) return answer(texts, route[0].slice(0, 2), route[route.length - 1].slice(2));
      if (!engine || !route.every((pack) => loaded.has(pack))) await prepare(route);
      return (await engine).translate(route, texts);
    },
  };
}
