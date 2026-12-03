/* Translation on the device: which languages there are, which language packs a pair needs, where their files are and
 * how large. The translating itself is done by Bergamot, the engine behind Firefox's own offline translation, with
 * the packs Mozilla publishes; nothing the reader translates leaves the device. This file only reckons: it fetches
 * nothing and never touches the DOM. Used by src/reader/translate-engine.js and by the article and feed readers. */

/** Where the engine's two files are (the npm package @browsermt/bergamot-translator, by version). */
export const ENGINE_BASE = 'https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@0.4.9/worker/';
/** The script that starts the engine, and the engine itself. */
export const ENGINE_FILES = ['bergamot-translator-worker.js', 'bergamot-translator-worker.wasm'];
/** Where the language packs are; registry.json there lists each pack's files. */
export const PACKS_BASE = 'https://storage.googleapis.com/bergamot-models-sandbox/0.3.3/';
/** The hosts the readers have to be allowed to reach for all of the above. */
export const TRANSLATE_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];
/** Most pairs have no pack of their own and go through this language, which takes two packs. */
export const PIVOT = 'en';

/** The languages the packs cover, by code, with the name shown to the reader. */
export const LANGUAGES = {
  bg: 'Bulgarian',
  cs: 'Czech',
  nl: 'Dutch',
  en: 'English',
  et: 'Estonian',
  fr: 'French',
  de: 'German',
  is: 'Icelandic',
  it: 'Italian',
  nb: 'Norwegian (Bokmål)',
  nn: 'Norwegian (Nynorsk)',
  fa: 'Persian',
  pl: 'Polish',
  pt: 'Portuguese',
  ru: 'Russian',
  es: 'Spanish',
  uk: 'Ukrainian',
};
/** The packs there are: two codes each, from and to. Icelandic and Norwegian can be read from but not written. */
export const PACKS = (
  'bgen csen deen enbg encs ende enes enet enfr enit enpl enpt esen eten fren iten nben plen pten ' +
  'enfa ennl enru enuk faen isen nlen nnen ruen uken'
).split(' ');
// Megabytes one pack takes to download and to keep, when the registry has not been read yet.
const TYPICAL_PACK_MB = { wire: 16, kept: 23 };
const BYTES_PER_MB = 1048576;

const byName = (a, b) => LANGUAGES[a].localeCompare(LANGUAGES[b]);
/** The languages a text can be translated from. @returns {string[]} codes, in the order of their names */
export const sources = () =>
  Object.keys(LANGUAGES)
    .filter((code) => targetsFor(code).length > 0)
    .sort(byName);
/**
 * The packs that take a text from one language to another: one, two through English, none when they are the same
 * language, or null when no packs can do it.
 * @param {string} from @param {string} to @returns {string[] | null}
 */
export function routeFor(from, to) {
  if (!LANGUAGES[from] || !LANGUAGES[to]) return null;
  if (from === to) return [];
  if (PACKS.includes(from + to)) return [from + to];
  if (PACKS.includes(from + PIVOT) && PACKS.includes(PIVOT + to)) return [from + PIVOT, PIVOT + to];
  return null;
}
/** The languages a text in `from` can be translated to. @param {string} from @returns {string[]} */
export function targetsFor(from) {
  return Object.keys(LANGUAGES)
    .filter((to) => to !== from && routeFor(from, to))
    .sort(byName);
}
/**
 * The language of a page or of the reader's device, from a tag such as "de-AT", when there are packs for it.
 * @param {string} tag @returns {string} a code, or ''
 */
export function languageOf(tag) {
  const code = String(tag || '')
    .toLowerCase()
    .split(/[-_]/)[0];
  if (code === 'no') return 'nb';
  return LANGUAGES[code] ? code : '';
}
/**
 * The pair to offer first: from the page's language to the reader's, and never the same language twice.
 * @param {string} pageTag the page's lang attribute @param {string} deviceTag the device's language
 * @param {{ from?: string, to?: string }} [saved] the pair chosen last time
 * @returns {{ from: string, to: string }}
 */
export function firstPair(pageTag, deviceTag, saved) {
  const ok = saved && routeFor(saved.from, saved.to) && saved.from !== saved.to;
  if (ok) return { from: saved.from, to: saved.to };
  const from = languageOf(pageTag) || PIVOT;
  const wanted = languageOf(deviceTag);
  const reachable = targetsFor(from);
  const to = reachable.includes(wanted) ? wanted : reachable.includes(PIVOT) ? PIVOT : reachable[0];
  return { from, to };
}

/**
 * One pack's files as the registry lists them: where each is, its part in the pack, and its size.
 * @param {string} pack such as "deen" @param {object} registry registry.json, parsed
 * @returns {{ role: 'model' | 'lex' | 'vocab', url: string, name: string, size: number, wire: number }[]}
 *   size in bytes on the device, wire in bytes on the way; a pack has one vocab or two (source, then target)
 */
export function packFiles(pack, registry) {
  const entry = registry && registry[pack];
  if (!entry || !entry.model || !entry.lex) return [];
  const vocabs = entry.vocab ? [entry.vocab] : [entry.srcvocab, entry.trgvocab].filter(Boolean);
  const file = (role, f) => ({
    role,
    name: f.name,
    url: PACKS_BASE + pack + '/' + f.name,
    size: Number(f.size) || 0,
    wire: Number(f.estimatedCompressedSize) || Number(f.size) || 0,
  });
  return [file('model', entry.model), file('lex', entry.lex), ...vocabs.map((v) => file('vocab', v))];
}
/**
 * What the engine is told about a pack's model, as the YAML it reads. The numbers are the ones Firefox uses.
 * @param {string} modelName the model's file name; it says how the model's numbers are stored
 * @returns {string}
 */
export function modelConfig(modelName) {
  const precision = /intgemm8\.bin$/.test(modelName) ? 'int8shiftAll' : 'int8shiftAlphaAll';
  return [
    'beam-size: 1',
    'normalize: 1.0',
    'word-penalty: 0',
    'cpu-threads: 0',
    'gemm-precision: ' + precision,
    'skip-cost: true',
    'alignment: soft',
    'quiet: true',
    'quiet-translation: true',
    'max-length-break: 128',
    'mini-batch-words: 1024',
    'workspace: 128',
    'max-length-factor: 2.0',
    '',
  ].join('\n');
}
/**
 * How much a route's packs take, in whole megabytes: to download and to keep.
 * @param {string[]} route @param {object} [registry] without it, a typical pack is assumed
 * @returns {{ wire: number, kept: number }}
 */
export function routeSize(route, registry) {
  let wire = 0;
  let kept = 0;
  for (const pack of route) {
    const files = packFiles(pack, registry);
    if (!files.length) {
      wire += TYPICAL_PACK_MB.wire;
      kept += TYPICAL_PACK_MB.kept;
      continue;
    }
    wire += files.reduce((sum, f) => sum + f.wire, 0) / BYTES_PER_MB;
    kept += files.reduce((sum, f) => sum + f.size, 0) / BYTES_PER_MB;
  }
  return { wire: Math.round(wire), kept: Math.round(kept) };
}
/**
 * The line under the two languages: what pressing the button will fetch.
 * @param {string} from @param {string} to @param {boolean} ready whether the packs are already on the device
 * @param {object} [registry]
 * @returns {string}
 */
export function packNote(from, to, ready, registry) {
  const route = routeFor(from, to);
  if (!route) return 'There is no language pack from ' + LANGUAGES[from] + ' to ' + LANGUAGES[to] + '.';
  if (!route.length) return 'Choose two different languages.';
  if (ready) return 'The language pack is on this device. Nothing is sent anywhere.';
  const size = routeSize(route, registry);
  const packs = route.length > 1 ? 'two language packs (it goes through English)' : 'one language pack';
  return (
    'The first time, this downloads ' +
    packs +
    ', about ' +
    size.wire +
    ' MB. ' +
    'After that it translates on this device and sends nothing anywhere.'
  );
}
/**
 * Words for what went wrong, for the reader.
 * @param {{ code?: string }} error code: 'net' a download failed, 'engine' it would not start here, 'pack' the
 *   registry has no such pack
 * @returns {string}
 */
export function translateError(error) {
  const code = error && error.code;
  if (code === 'net') return 'The download did not finish. Check the connection and try again.';
  if (code === 'pack') return 'That language pack is not there any more.';
  if (code === 'engine') return 'The translator could not start on this page. Some sites do not allow it.';
  return 'The translation did not work.';
}
