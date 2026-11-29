/* Claude with the reader's own key, for "Answer here" in Help. The client itself is shared with the feed reader
 * (src/reader/claude-client.js); this file sets what differs here: a longer wait, the newest Haiku tried first, the
 * model that answered remembered for this page only, and an empty key stored as ''. The key is kept in the
 * extension's or the userscript manager's storage, never in the page's own, and is sent only to api.anthropic.com.
 * The tests answer for Claude (window.__srClaude). */
import { GMX, claudeError, ext, keyWhere, makeClaudeClient } from '../reader/claude-client.js';

// for settings.js, the extension's (ext) and the userscript manager's (GMX) storage; for help.js, claudeError puts a
// failed request in words and keyWhere says, in words, where the key is kept
export { GMX, claudeError, ext, keyWhere };
// ms the userscript manager waits for Anthropic before giving up; a long answer can take most of a minute
const WAIT_MS = 60000;
// the most tokens an answer may have when the caller does not say: room for a paragraph or two
const DEFAULT_MAX_TOKENS = 1200;
let okModel = '';
const client = makeClaudeClient({
  keyName: 'still-reading-feed:key', // the same key as the feed reader
  gmTimeout: WAIT_MS,
  // model names change: they are tried in this order and the one that answers is used from then on
  models: ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-sonnet-5-5'],
  remembered: () => okModel,
  remember: (model) => {
    okModel = model;
  },
  deleteEmpty: false,
});
/** Reads the key from the extension's or the userscript manager's storage (never the page's own).
 *  @type {() => Promise<string>} resolves with the key, or '' when there is none */
export const getKey = client.getKey;
/** Stores the key in the same place; '' forgets it. @type {(key: string) => void} */
export const setKey = client.setKey;
/**
 * Asks Claude with the reader's key; the request goes to api.anthropic.com only.
 * @param {string} content the whole prompt
 * @param {number} [max] the most tokens the answer may have
 * @returns {Promise<{ text: string, model: string }>} the answer and the model that gave it; rejects with an error
 *   that has a code ('nokey', 'key', ...) for claudeError() to put in words
 */
export const claude = (content, max) => client.ask(content, max || DEFAULT_MAX_TOKENS);
