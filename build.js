/* node build.js -> dist/index.html (one self-contained file) */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { toolDir } = require('./build/tools.js');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
let html = src('index.template.html');
const put = (marker, body) => {
  if (!html.includes(marker)) throw new Error('missing marker ' + marker);
  if (/<\/script/i.test(body) && marker !== '/*__CSS__*/')
    throw new Error('script body contains a closing script tag: ' + marker);
  html = html.split(marker).join(body);
};
put('/*__CSS__*/', src('style.css'));
put('/*__CORE__*/', src('core.js'));
put('/*__SAMPLE__*/', src('sample.js'));
put('/*__APP__*/', src('app.js'));
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
// the PDF library is loaded only when someone opens a PDF, from files beside the page
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs'])
  fs.copyFileSync(path.join(toolDir('pdfjs-dist'), 'build', f), path.join(__dirname, 'dist', f));
// and the diagram library only when a diagram is first drawn
fs.copyFileSync(
  path.join(toolDir('mermaid'), 'dist', 'mermaid.min.js'),
  path.join(__dirname, 'dist', 'mermaid.min.js'),
);
console.log('built dist/index.html', (html.length / 1024).toFixed(1) + ' KB');
