// Reads a PDF with the same library the page uses and returns the pages in the shape core.js expects.
import { getDocument } from '/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'fs';
export async function pagesOf(file) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    pages.push({ w: vp.width, h: vp.height, items: tc.items.filter((it) => Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01).map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], h: it.height, w: it.width, eol: it.hasEOL })) });
  }
  return pages;
}
