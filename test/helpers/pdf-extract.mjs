// Reads a PDF with the same library the page uses and returns the pages in the shape the core's paperFromPages
// expects (PdfPage in src/core/paper-lines.js). Rotated text is left out, as the page does.
import fs from 'fs';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
const { resolveTool } = createRequire(import.meta.url)('../../build/tools.js');
const { getDocument } = await import(pathToFileURL(resolveTool('pdfjs-dist/legacy/build/pdf.mjs')).href);
/** The pages of the PDF at `file`, as the core reads them. */
export async function pagesOf(file) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    pages.push({
      w: vp.width,
      h: vp.height,
      items: tc.items
        .filter((it) => Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01)
        .map((it) => ({
          s: it.str,
          x: it.transform[4],
          y: it.transform[5],
          h: it.height,
          w: it.width,
          eol: it.hasEOL,
        })),
    });
  }
  return pages;
}
