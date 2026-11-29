// Citations in the running text of a paper: "[3]", "(Smith et al., 2011)". Used by paper.js, and through it
// by the Claude version (stripCitations). Only paper.js imports it, so it is left out of the article userscript
// together with paper.js.

// "(Smith et al., 2011; Mills and D'Mello, 2015)": every part names someone and ends in a year.
function isCitation(inner) {
  return inner
    .split(';')
    .every((part) =>
      /^(?:(?:see|see also|e\.g\.,?|cf\.|also)\s+)*\p{Lu}[\p{L}'’.\- ]*(?:,| and| &| et al\.?)?[\p{L}'’.\-,& ]*[ ,](?:19|20)\d{2}[a-z]?(?:,\s*pp?\.\s*[\d–-]+)?$/u.test(
        part.trim(),
      ),
    );
}
/**
 * The text with its citation marks taken out: numbered ones ("[3]", "[4-6, 9]") and author-year ones in brackets.
 * Spacing and punctuation left around a removed mark are tidied.
 * @param {string} text
 * @returns {{ text: string, n: number }} the text, and how many marks were taken out
 */
function stripCitations(text) {
  let removed = 0;
  let out = text.replace(/\s*\[(?:\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\]/g, () => {
    removed++;
    return '';
  });
  out = out.replace(/\s*\(([^()]{4,200})\)/g, (bracketed, inner) => {
    if (isCitation(inner)) {
      removed++;
      return '';
    }
    return bracketed;
  });
  return {
    text: out
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/[,;](?=[,;.:!?])/g, '')
      .replace(/ {2,}/g, ' '),
    n: removed,
  };
}

export { stripCitations };
