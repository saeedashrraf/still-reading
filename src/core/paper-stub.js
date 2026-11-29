// Stands in for paper.js in the article userscript, which does not open PDFs: build/build.mjs swaps the two.
// The names are there so the core's exports keep their shape; the article reader uses none of them.

/** Not available in the article userscript. */
const paperFromPages = undefined;
/** Not available in the article userscript. */
const paperText = undefined;
/** Not available in the article userscript. */
const stripCitations = undefined;

export { paperFromPages, paperText, stripCitations };
