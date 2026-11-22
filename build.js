/* node build.js -> dist/index.html (one self-contained file) */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
let html = src('index.template.html');
const put = (marker, body) => {
  if (!html.includes(marker)) throw new Error('missing marker ' + marker);
  if (/<\/script/i.test(body) && marker !== '/*__CSS__*/') throw new Error('script body contains a closing script tag: ' + marker);
  html = html.split(marker).join(body);
};
put('/*__CSS__*/', src('style.css'));
put('/*__CORE__*/', src('core.js'));
put('/*__SAMPLE__*/', src('sample.js'));
put('/*__APP__*/', src('app.js'));
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
console.log('built dist/index.html', (html.length / 1024).toFixed(1) + ' KB');
