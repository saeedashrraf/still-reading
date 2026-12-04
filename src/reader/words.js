/* Words to learn: the list a reader builds by holding a word and saving its translation. This file only keeps the
 * list in order; where it is stored is each program's business. No DOM. */

/** How many words the list keeps; the oldest go first. */
export const MAX_WORDS = 500;

/**
 * @typedef {object} LearnWord
 * @property {string} word as it stood in the text, without the punctuation around it
 * @property {string} meaning its translation
 * @property {string} from the language of the word @property {string} to the language of the meaning
 * @property {number} at when it was saved, in milliseconds
 */

/** The same word in the same pair of languages, whatever its capitals. */
const same = (a, b) => a.word.toLowerCase() === b.word.toLowerCase() && a.from === b.from && a.to === b.to;
/**
 * The word a reader meant: the text without the punctuation, quotes and brackets around it.
 * @param {string} text @returns {string}
 */
export function cleanWord(text) {
  return String(text || '')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}
/** Whether the list has this word for this pair. @param {LearnWord[]} list @param {LearnWord} entry */
export const hasWord = (list, entry) => (list || []).some((w) => same(w, entry));
/**
 * The list with a word added at the front; a word already there moves to the front with its new meaning.
 * @param {LearnWord[]} list @param {LearnWord} entry @returns {LearnWord[]} a new list
 */
export function addWord(list, entry) {
  if (!entry.word || !entry.meaning) return list || [];
  return [entry, ...(list || []).filter((w) => !same(w, entry))].slice(0, MAX_WORDS);
}
/** The list without a word. @param {LearnWord[]} list @param {LearnWord} entry @returns {LearnWord[]} */
export const removeWord = (list, entry) => (list || []).filter((w) => !same(w, entry));
/**
 * The list as text to copy into notes or a flashcard app: one word a line, a tab, its meaning.
 * @param {LearnWord[]} list @returns {string}
 */
export const wordsText = (list) => (list || []).map((w) => w.word + '\t' + w.meaning).join('\n');
