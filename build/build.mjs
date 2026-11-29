// node build/build.mjs (npm run build): bundles the three programs from their main.js with esbuild and writes
//   dist/index.html                      the Claude version, one self-contained file, the PDF and diagram
//                                        libraries copied beside it
//   extension/article.js, extension/feed.js   the extension's content scripts
//   dist/still-reading-article.user.js   the article reader for userscript managers: plain ASCII, compact
//   dist/still-reading-feed.user.js      the feed reader for userscript managers: plain ASCII
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const tools = require('./tools.js');
const { asciiSafe } = require('./ascii-safe.js');
const esbuild = tools.esbuild();
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, text) => {
  fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
  fs.writeFileSync(path.join(root, f), text);
  console.log('built ' + f, (text.length / 1024).toFixed(1) + ' KB');
};
const version = JSON.parse(read('extension/manifest.json')).version;

/** One program and everything it imports, as one script that runs where it is put (no module loader needed). */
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
  'tokens.css', 'themes.css', 'base.css', 'ask.css', 'trace.css', 'reader-controls.css', 'reader-progress.css',
  'page.css', 'page-blocks.css', 'highlight.css', 'thread.css', 'thread-rows.css', 'reader-extras.css',
  'sheets.css', 'figure-sheet.css', 'figure.css', 'notes-profile.css', 'replay-quiz.css', 'paste.css',
  'results.css', 'sheet-cards.css', 'sheet-choices.css', 'panels.css', 'screens.css', 'swatches.css',
];
{
  let html = read('src/app/index.template.html');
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
const built = (from) =>
  `// Built by build/build.mjs from ${from}. Do not edit: change the source and run npm run build.\n`;
const feed = await bundle('src/feed/main.js');
const article = await bundle('src/article/main.js');
write('extension/feed.js', built('src/feed/main.js') + feed);
write('extension/article.js', built('src/article/main.js') + article);

/* ---------- the userscripts ---------- */
const header = (lines) =>
  ['// ==UserScript==', ...lines.map(([k, v]) => ('// @' + k.padEnd(13) + v).trimEnd()), '// ==/UserScript=='].join(
    '\n',
  ) + '\n';
const COMMON = [
  ['grant', 'GM.xmlHttpRequest'],
  ['grant', 'GM.getValue'],
  ['grant', 'GM.setValue'],
  ['grant', 'GM.deleteValue'],
  ['grant', 'GM_xmlhttpRequest'],
  ['connect', 'api.anthropic.com'],
  ['inject-into', 'content'],
  ['run-at', 'document-idle'],
  ['noframes', ''],
];
const FEED_SITES = ['https://x.com/*', 'https://twitter.com/*', 'https://mobile.twitter.com/*'];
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
// (and citations.js, which only it imports) is swapped for src/core/paper-stub.js, which has the same names, empty.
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

/** Shorter names and no comments, but still one statement to a line: no very long lines, no text across lines. */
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
  // No line longer than those of the versions that installed without trouble: a long one is broken after a comma,
  // which is always safe.
  for (let pass = 0; pass < 6; pass++) {
    const commas = [];
    const cuts = [];
    for (const t of acorn.tokenizer(body, { ecmaVersion: 'latest' })) if (t.type.label === ',') commas.push(t.end);
    let from = 0;
    for (const line of body.split('\n')) {
      if (line.length > 520) {
        const want = from + 420;
        const c = commas
          .filter((p) => p > from + 40 && p < from + line.length - 40)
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
  // Plain ASCII only, and compact: about the size of the versions that installed without trouble.
  let body = asciiSafe(await bundle('src/article/main.js', [noPaperPlugin]));
  if (!paperSwapped) throw new Error('the article build no longer imports src/core/paper.js: the paper code is in it');
  if (!process.env.SR_READABLE) body = compact(body);
  const out = head + '\n' + body.replace(/\s+$/, '') + '\n// end of Still Reading? for articles ' + version + '\n';
  write('dist/still-reading-article.user.js', plainAscii(out, 'article'));
}
