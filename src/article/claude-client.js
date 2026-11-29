/* Claude, with the reader's own key: the article reader's client, made from the one it shares with the feed
 * reader (src/reader/claude-client.js). Its own: a 60-second wait in the userscript manager, the newest Haiku
 * tried first, the model that answered remembered for this page only, an empty key stored as ''.
 * The tests answer for Claude (window.__srClaude). */
import { GMX, claudeError, ext, keyWhere, makeClaudeClient } from '../reader/claude-client.js';

export { GMX, claudeError, ext, keyWhere };
// ms the userscript manager waits for Anthropic before giving up; a long answer can take most of a minute
const WAIT_MS = 60000;
// the most tokens an answer may have when the caller does not say: room for a paragraph or two
const DEFAULT_MAX_TOKENS = 1200;
let okModel = '';
const client = makeClaudeClient({
  keyName: 'still-reading-feed:key', // the same key as the feed reader
  gmTimeout: WAIT_MS,
  // names change: try in turn, remember the one that answers
  models: ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-sonnet-5-5'],
  remembered: () => okModel,
  remember: (model) => {
    okModel = model;
  },
  deleteEmpty: false,
});
export const getKey = client.getKey;
export const setKey = client.setKey;
/** Asks Claude; resolves with { text, model }. */
export const claude = (content, max) => client.ask(content, max || DEFAULT_MAX_TOKENS);
