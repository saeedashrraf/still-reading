// The built content script of the article reader (extension/article.js) and its manifest, read as text: no HTML
// strings, no address but claude.ai, api.anthropic.com and the two hosts of the translator's files, no localStorage or
// cookies (the translator's language packs are kept in the site's IndexedDB when run as a userscript), and the manifest
// loading it everywhere but the feed sites and Claude. Needs no browser.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { dir } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async () => {
  const src = fs.readFileSync(path.join(dir, 'article.js'), 'utf8');
  check(
    !/innerHTML|outerHTML|insertAdjacentHTML|eval\(|document\.write/.test(src),
    'the script should build its page without HTML strings',
  );
  check(
    (src.match(/https?:\/\/[a-z0-9.-]+/g) || []).every(
      (u) =>
        u === 'https://claude.ai' ||
        u === 'https://api.anthropic.com' ||
        u === 'https://cdn.jsdelivr.net' ||
        u === 'https://storage.googleapis.com',
    ),
    "the only addresses in the script should be claude.ai, api.anthropic.com and the translator's two hosts",
  );
  check(
    (src.match(/fetch\(/g) || []).length === 2 &&
      /fetch\(API,/.test(src) &&
      /fetch\(url, \{ credentials: ['"]omit['"] \}\)/.test(src) &&
      !/XMLHttpRequest\(|sendBeacon|WebSocket/.test(src) &&
      !/localStorage|sessionStorage|document\.cookie/.test(src),
    "the script should send only to Anthropic, download only the translator's files, and use no localStorage or cookies",
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const cs = manifest.content_scripts.find((c) => c.js.includes('article.js'));
  check(
    cs &&
      cs.js[cs.js.length - 1] === 'article.js' &&
      cs.exclude_matches.some((m) => m.includes('x.com')) &&
      cs.exclude_matches.some((m) => m.includes('claude.ai')),
    'the manifest should load the article reader everywhere but the feed sites and Claude',
  );
};
