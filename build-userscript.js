// Bundles the feed reader into one userscript, for phone browsers that take userscripts but not unpacked extensions.
const fs = require('fs');
const path = require('path');
const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'extension', 'manifest.json'), 'utf8')).version;
const head = `// ==UserScript==
// @name         Still Reading? for X and Facebook
// @namespace    still-reading
// @version      ${v}
// @description  Shows the X and Facebook feeds as a plain reading column, and asks when posts go by faster than they can be read.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://mobile.twitter.com/*
// @match        https://www.facebook.com/*
// @match        https://m.facebook.com/*
// @match        https://web.facebook.com/*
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
// plain ASCII only: nothing a download, a copy and paste or a userscript manager can drop or re-encode
const out =
  head +
  '\n' +
  asciiSafe(
    fs.readFileSync(path.join(__dirname, 'extension', 'core.js'), 'utf8') +
      '\n' +
      fs.readFileSync(path.join(__dirname, 'extension', 'feed.js'), 'utf8'),
  );
if (/[^\x09\x0A\x20-\x7E]/.test(out)) throw new Error('the userscript must be plain ASCII');
new Function(out); // it must parse
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'still-reading-feed.user.js'), out);
console.log('built dist/still-reading-feed.user.js', (out.length / 1024).toFixed(1), 'KB');
