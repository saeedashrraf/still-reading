// How much there is to read in a piece of text: its words, and its load in "standard words".
// Used by text/steps.js to cut and weigh chunks; the tracker reads the load of each chunk.

// The cost of words, in standard words: a word costs a base plus a share per letter, so that an average 4.7-letter
// word costs about 1; each letter past LONG_WORD_LETTERS costs a little more; a word with a digit costs a fixed
// amount (numbers are read slowly whatever their length).
const WORD_BASE_COST = 0.5;
const LETTER_COST = 0.1;
const LONG_WORD_LETTERS = 8;
const LONG_LETTER_COST = 0.05;
const NUMBER_COST = 1.5;
// Each pause mark (comma, colon, bracket, dash) adds a little, and so does starting a new chunk at all.
const PAUSE_COST = 0.2;
const CHUNK_COST = 0.5;

/**
 * The words of a text: runs of letters and digits, kept whole across inner apostrophes, hyphens, dots and commas
 * ("don't", "3.5", "1,000").
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  return text.match(/[\p{L}\p{N}]+(?:[’'\-.,][\p{L}\p{N}]+)*/gu) || [];
}

// The cost of one word, in standard words.
function wordCost(word) {
  if (/\p{N}/u.test(word)) return NUMBER_COST;
  const letters = word.replace(/[^\p{L}]/gu, '').length;
  const past = letters - LONG_WORD_LETTERS;
  return WORD_BASE_COST + LETTER_COST * letters + (past > 0 ? LONG_LETTER_COST * past : 0);
}

/**
 * The words in a text and its load: the cost of its words, plus a little for each pause mark (comma, dash,
 * bracket) and for the text as a whole.
 * @param {string} text
 * @returns {{ words: number, load: number }} load in standard words
 */
function measure(text) {
  const words = tokenize(text);
  let cost = 0;
  for (const word of words) cost += wordCost(word);
  const pauses = (text.match(/[,;:()—–]/g) || []).length;
  return { words: words.length, load: cost + PAUSE_COST * pauses + CHUNK_COST };
}

/**
 * The number of words in a text, as tokenize counts them.
 * @param {string} s
 * @returns {number}
 */
const wordCount = (s) => tokenize(s).length;

export { tokenize, measure, wordCount };
