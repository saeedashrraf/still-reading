// How much there is to read in a piece of text: its words, and its load in "standard words".
// Used by text/steps.js to cut and weigh reading steps; the tracker reads the load of each step.

function tokenize(text) {
  return text.match(/[\p{L}\p{N}]+(?:[’'\-.,][\p{L}\p{N}]+)*/gu) || [];
}

// Cost of one word in "standard words": an average 4.7-letter word costs about 1.
function wordCost(tok) {
  if (/\p{N}/u.test(tok)) return 1.5;
  const n = tok.replace(/[^\p{L}]/gu, '').length;
  return 0.5 + 0.1 * n + (n > 8 ? 0.05 * (n - 8) : 0);
}

function measure(text) {
  const toks = tokenize(text);
  let s = 0;
  for (const t of toks) s += wordCost(t);
  const pauses = (text.match(/[,;:()—–]/g) || []).length;
  return { words: toks.length, load: s + 0.2 * pauses + 0.5 };
}

const wordCount = (s) => tokenize(s).length;

export { tokenize, measure, wordCount };
