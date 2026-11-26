// Bundles the article reader into one userscript, for phone browsers that take userscripts but not unpacked extensions.
const fs = require('fs');
const path = require('path');
const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'extension', 'manifest.json'), 'utf8')).version;
const head = `// ==UserScript==
// @name         Still Reading? for articles
// @namespace    still-reading
// @version      ${v}
// @description  Offers a Read button on article pages, and lays the article out one sentence at a time. Asks when the pace stops following the text.
// @match        http://*/*
// @match        https://*/*
// @exclude      https://x.com/*
// @exclude      https://twitter.com/*
// @exclude      https://mobile.twitter.com/*
// @exclude      https://*.facebook.com/*
// @exclude      https://claude.ai/*
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM_xmlhttpRequest
// @connect      api.anthropic.com
// @inject-into  content
// @run-at       document-idle
// @noframes
// ==/UserScript==
`;
const { asciiSafe } = require('./ascii-safe.js');
// The article reader does not open PDFs, so the part of the core that reads papers is left out.
// the names of the paper functions in the core's list of exports, however that list is wrapped
const PAPER_NAMES = /\s+paperFromPages,\s+paperText,\s+stripCitations,/;
let core = fs.readFileSync(path.join(__dirname, 'extension', 'core.js'), 'utf8');
{
  const from = core.indexOf('   * A research paper from the text of a PDF.'),
    to = core.indexOf('  // A figure arrives from Claude as JSON.');
  const start = core.lastIndexOf('  /* ---', from);
  if (from < 0 || to < from || start < 0 || !PAPER_NAMES.test(core))
    throw new Error('the paper section of core.js has moved');
  core = (core.slice(0, start) + core.slice(to)).replace(PAPER_NAMES, '');
}
// Plain ASCII only, and compact: about the size of the versions that installed without trouble, in lines no longer than theirs.
let body = asciiSafe(core + '\n' + fs.readFileSync(path.join(__dirname, 'extension', 'article.js'), 'utf8'));
const esbuild = (() => {
  try {
    return require('./build/tools.js').esbuild();
  } catch (e) {
    return null;
  }
})();
if (esbuild && !process.env.SR_READABLE) {
  // Shorter names and no comments, but still one statement to a line: no very long lines, and no text carried across lines.
  body = esbuild.transformSync(body, {
    minifySyntax: true,
    minifyIdentifiers: true,
    charset: 'ascii',
    legalComments: 'none',
    target: 'es2018',
  }).code;
  // Then drop the indentation, except inside a template (the page's styles), where spaces are part of the text.
  const acorn = require('./build/tools.js').acorn();
  const inTemplate = [];
  for (const t of acorn.tokenizer(body, { ecmaVersion: 'latest' }))
    if (t.type.label === 'template' || t.type.label === 'string') inTemplate.push([t.start, t.end]);
  let at = 0,
    k = 0,
    lines = [];
  for (const line of body.split('\n')) {
    while (k < inTemplate.length && inTemplate[k][1] <= at) k++;
    const inside = k < inTemplate.length && inTemplate[k][0] < at && at <= inTemplate[k][1]; // this line begins inside a template
    lines.push(inside ? line : line.replace(/^[ \t]+/, ''));
    at += line.length + 1;
  }
  body = lines.join('\n');
  // No line longer than those of the versions that installed without trouble: a long one is broken after a comma, which is always safe.
  for (let pass = 0; pass < 6; pass++) {
    const commas = [],
      spans = [];
    for (const t of acorn.tokenizer(body, { ecmaVersion: 'latest' })) {
      if (t.type.label === ',') commas.push(t.end);
      else if (t.type.label === 'template' || t.type.label === 'string' || t.type.label === 'regexp')
        spans.push([t.start, t.end]);
    }
    const cuts = [];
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
}
const out = head + '\n' + body.replace(/\s+$/, '') + '\n// end of Still Reading? for articles ' + v + '\n';
if (/[^\x09\x0A\x20-\x7E]/.test(out)) throw new Error('the userscript must be plain ASCII');
new Function(out); // it must parse
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'still-reading-article.user.js'), out);
console.log('built dist/still-reading-article.user.js', (out.length / 1024).toFixed(1), 'KB');
