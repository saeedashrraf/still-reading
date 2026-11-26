// Citations in the running text of a paper: "[3]", "(Smith et al., 2011)". Used by paper.js, and through it
// by the Claude version (stripCitations), so it is left out of the article userscript with paper.js.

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
function stripCitations(text) {
  let n = 0;
  let out = text.replace(/\s*\[(?:\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\]/g, () => {
    n++;
    return '';
  });
  out = out.replace(/\s*\(([^()]{4,200})\)/g, (m, inner) => {
    if (isCitation(inner)) {
      n++;
      return '';
    }
    return m;
  });
  return {
    text: out
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/[,;](?=[,;.:!?])/g, '')
      .replace(/ {2,}/g, ' '),
    n,
  };
}

export { stripCitations };
