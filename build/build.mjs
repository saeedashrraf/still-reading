// The build (npm run build): bundles the three programs from their main.js with esbuild and writes
//   dist/index.html                     the Claude version: one self-contained page (it is published inside Claude
//                                       as a single document); the PDF and diagram libraries are copied beside it
//                                       and loaded only when needed
//   extension/article.js, feed.js       the browser extension's content scripts, as esbuild leaves them
//   dist/still-reading-article.user.js  the article reader for userscript managers, without the PDF-paper code
//   dist/still-reading-feed.user.js     the feed reader for userscript managers
// The userscripts are post-processed into plain ASCII, short lines and one statement per line, with a fixed header
// and (article) a fixed last line: a userscript manager on Firefox for Android refused anything else. test/bundle
// checks that form, so change it only together with that test. SR_READABLE=1 skips the article's compaction.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const tools = require('./tools.js');
const { asciiSafe } = require('./ascii-safe.js');
const esbuild = tools.esbuild();
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// read and write take paths from the repository root; write also prints the size of what it wrote
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, text) => {
  fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
  fs.writeFileSync(path.join(root, f), text);
  console.log('built ' + f, (text.length / 1024).toFixed(1) + ' KB');
};
const version = JSON.parse(read('extension/manifest.json')).version;

/**
 * One program and everything it imports, as one script that runs where it is put (no module loader needed).
 * @param {string} entry the program's main.js, from the repository root
 * @param {object[]} [plugins] esbuild plugins, such as the one that leaves out the paper code
 * @returns {Promise<string>} the script's text
 */
async function bundle(entry, plugins = []) {
  const r = await esbuild.build({
    entryPoints: [path.join(root, entry)],
    bundle: true,
    format: 'iife',
    charset: 'utf8',
    legalComments: 'none',
    write: false,
    logLevel: 'silent',
    plugins,
  });
  return r.outputFiles[0].text;
}

/* ---------- the Claude version ---------- */
// The page's stylesheet: these files in src/app/styles/, joined in this order. Order matters: later rules override
// earlier ones for the same elements, so a file's place in this list is part of how the page looks.
const APP_STYLES = [
  'tokens.css',
  'themes.css',
  'base.css',
  'ask.css',
  'trace.css',
  'reader-controls.css',
  'reader-progress.css',
  'page.css',
  'page-blocks.css',
  'highlight.css',
  'thread.css',
  'thread-rows.css',
  'reader-extras.css',
  'sheets.css',
  'figure-sheet.css',
  'figure.css',
  'notes-profile.css',
  'replay-quiz.css',
  'paste.css',
  'results.css',
  'sheet-cards.css',
  'sheet-choices.css',
  'panels.css',
  'screens.css',
  'swatches.css',
];
{
  let html = read('src/app/index.template.html');
  // The template holds one marker for the styles and one for the script. A script may not contain a closing script
  // tag, or the browser would end the script there.
  const put = (marker, body) => {
    if (!html.includes(marker)) throw new Error('missing marker ' + marker);
    if (/<\/script/i.test(body) && marker !== '/*__CSS__*/') {
      throw new Error('script body contains a closing script tag: ' + marker);
    }
    html = html.split(marker).join(body);
  };
  put('/*__CSS__*/', APP_STYLES.map((f) => read('src/app/styles/' + f)).join(''));
  put('/*__APP__*/', await bundle('src/app/main.js'));
  write('dist/index.html', html);
  // the PDF library is loaded only when someone opens a PDF, from files beside the page
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
    fs.copyFileSync(path.join(tools.toolDir('pdfjs-dist'), 'build', f), path.join(root, 'dist', f));
  }
  // and the diagram library only when a diagram is first drawn
  fs.copyFileSync(
    path.join(tools.toolDir('mermaid'), 'dist', 'mermaid.min.js'),
    path.join(root, 'dist', 'mermaid.min.js'),
  );
}

/* ---------- the extension's content scripts ---------- */
// The bundles as they are, with one line on top saying they are built and from what.
const built = (from) =>
  `// Built by build/build.mjs from ${from}. Do not edit: change the source and run npm run build.\n`;
const feed = await bundle('src/feed/main.js');
const article = await bundle('src/article/main.js');
write('extension/feed.js', built('src/feed/main.js') + feed);
write('extension/article.js', built('src/article/main.js') + article);

/* ---------- the userscripts ---------- */
// The ==UserScript== block a userscript manager reads: one "// @key value" line for each pair.
const header = (lines) =>
  ['// ==UserScript==', ...lines.map(([k, v]) => ('// @' + k.padEnd(13) + v).trimEnd()), '// ==/UserScript=='].join(
    '\n',
  ) + '\n';
// What both userscripts ask of the manager: its request and storage functions (in both the GM. and the older GM_
// spelling), the addresses they talk to, and to run in the page's content once it has loaded, not in frames.
const COMMON = [
  ['grant', 'GM.xmlHttpRequest'],
  ['grant', 'GM.getValue'],
  ['grant', 'GM.setValue'],
  ['grant', 'GM.deleteValue'],
  ['grant', 'GM_xmlhttpRequest'],
  ['connect', 'api.anthropic.com'],
  ['connect', 'cdn.jsdelivr.net'], // the on-device translator's engine
  ['connect', 'storage.googleapis.com'], // and its language packs
  ['inject-into', 'content'],
  ['run-at', 'document-idle'],
  ['noframes', ''],
];
// The X addresses: the feed reader runs there, and the article reader stays away from them.
const FEED_SITES = ['https://x.com/*', 'https://twitter.com/*', 'https://mobile.twitter.com/*'];
// The last guard on a userscript: it must be plain ASCII and must parse, or the build stops.
const plainAscii = (out, name) => {
  if (/[^\x09\x0A\x20-\x7E]/.test(out)) throw new Error('the ' + name + ' userscript must be plain ASCII');
  new Function(out); // it must parse
  return out;
};

// The feed reader, for phone browsers that take userscripts but not unpacked extensions.
{
  const head = header([
    ['name', 'Still Reading? for X and Facebook'],
    ['namespace', 'still-reading'],
    ['version', version],
    [
      'description',
      'Shows the X and Facebook feeds as a plain reading column, and asks when posts go by faster ' +
        'than they can be read.',
    ],
    ...[...FEED_SITES, 'https://www.facebook.com/*', 'https://m.facebook.com/*', 'https://web.facebook.com/*'].map(
      (m) => ['match', m],
    ),
    ...COMMON,
  ]);
  // plain ASCII only: nothing a download, a copy and paste or a userscript manager can drop or re-encode
  write('dist/still-reading-feed.user.js', plainAscii(head + '\n' + asciiSafe(feed), 'feed'));
}

// The article reader does not open PDFs, so the part of the core that reads papers is left out: src/core/paper.js
// (and citations.js and paper-lines.js, which only it imports) is swapped for src/core/paper-stub.js, which has the
// same names, empty.
let paperSwapped = false;
const noPaperPlugin = {
  name: 'core-without-paper',
  setup(b) {
    b.onResolve({ filter: /^\.\/paper\.js$/ }, (args) => {
      if (!/[\\/]src[\\/]core$/.test(args.resolveDir)) return undefined;
      paperSwapped = true;
      return { path: path.join(root, 'src', 'core', 'paper-stub.js') };
    });
  },
};

// Line length in the article userscript, in characters. USERSCRIPT_MAX_LINE is the longest line it may keep: the
// versions that installed had none longer. A longer line is broken after the comma nearest COMMA_AIM characters
// in, never within COMMA_MARGIN of either end of the line; at most COMPACT_PASSES rounds, since one round may leave
// a line that still needs breaking.
const USERSCRIPT_MAX_LINE = 520;
const COMMA_AIM = 420;
const COMMA_MARGIN = 40;
const COMPACT_PASSES = 6;

/**
 * Shorter names and most comments gone, but still one statement to a line: no very long lines, no text across lines.
 * Whitespace-minified code (everything on a few huge lines) is what the userscript manager refused.
 * @param {string} body the plain-ASCII article bundle
 * @returns {string}
 */
function compact(body) {
  const acorn = tools.acorn();
  body = esbuild.transformSync(body, {
    minifySyntax: true,
    minifyIdentifiers: true,
    charset: 'ascii',
    legalComments: 'none',
    target: 'es2018',
  }).code;
  // Then drop the indentation, except inside a template (the page's styles), where spaces are part of the text.
  const inTemplate = [];
  for (const t of acorn.tokenizer(body, { ecmaVersion: 'latest' })) {
    if (t.type.label === 'template' || t.type.label === 'string') inTemplate.push([t.start, t.end]);
  }
  let at = 0;
  let k = 0;
  const lines = [];
  for (const line of body.split('\n')) {
    while (k < inTemplate.length && inTemplate[k][1] <= at) k++;
    const inside = k < inTemplate.length && inTemplate[k][0] < at && at <= inTemplate[k][1]; // begins in a template
    lines.push(inside ? line : line.replace(/^[ \t]+/, ''));
    at += line.length + 1;
  }
  body = lines.join('\n');
  // No line longer than USERSCRIPT_MAX_LINE characters: a long one is broken after a comma, which is always safe.
  for (let pass = 0; pass < COMPACT_PASSES; pass++) {
    const commas = [];
    const cuts = [];
    for (const t of acorn.tokenizer(body, { ecmaVersion: 'latest' })) if (t.type.label === ',') commas.push(t.end);
    let from = 0;
    for (const line of body.split('\n')) {
      if (line.length > USERSCRIPT_MAX_LINE) {
        const want = from + COMMA_AIM;
        const c = commas
          .filter((p) => p > from + COMMA_MARGIN && p < from + line.length - COMMA_MARGIN)
          .sort((x, y) => Math.abs(x - want) - Math.abs(y - want))[0];
        if (c !== undefined) cuts.push(c);
      }
      from += line.length + 1;
    }
    if (!cuts.length) break;
    cuts.sort((x, y) => y - x);
    for (const c of cuts) body = body.slice(0, c) + '\n' + body.slice(c).replace(/^ /, '');
  }
  return body;
}

// The article reader, for phone browsers that take userscripts but not unpacked extensions.
{
  const head = header([
    ['name', 'Still Reading? for articles'],
    ['namespace', 'still-reading'],
    ['version', version],
    [
      'description',
      'Offers a Read button on article pages, and lays the article out one sentence at a time. ' +
        'Asks when the pace stops following the text.',
    ],
    ['match', 'http://*/*'],
    ['match', 'https://*/*'],
    ...[...FEED_SITES, 'https://*.facebook.com/*', 'https://claude.ai/*'].map((m) => ['exclude', m]),
    ...COMMON,
  ]);
  // Plain ASCII only, and compact: about the size of the versions that installed without trouble. The fixed last
  // line with the version is part of that proven form.
  let body = asciiSafe(await bundle('src/article/main.js', [noPaperPlugin]));
  if (!paperSwapped) throw new Error('the article build no longer imports src/core/paper.js: the paper code is in it');
  if (!process.env.SR_READABLE) body = compact(body);
  const out = head + '\n' + body.replace(/\s+$/, '') + '\n// end of Still Reading? for articles ' + version + '\n';
  write('dist/still-reading-article.user.js', plainAscii(out, 'article'));
}
