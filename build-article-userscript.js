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
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==
`;
const out = head + '\n' + fs.readFileSync(path.join(__dirname, 'extension', 'core.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'extension', 'article.js'), 'utf8');
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'still-reading-article.user.js'), out);
console.log('built dist/still-reading-article.user.js', (out.length / 1024).toFixed(1), 'KB');
