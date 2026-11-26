/* Claude, with the reader's own key: the article reader's client, made from the one it shares with the feed
 * reader (src/reader/claude-client.js). Its own: a 60-second wait in the userscript manager, the newest Haiku
 * tried first, the model that answered remembered for this page only, an empty key stored as ''.
 * The tests answer for Claude (window.__srClaude). */
import { GMX, claudeError, ext, keyWhere, makeClaudeClient } from '../reader/claude-client.js';

export { GMX, claudeError, ext, keyWhere };
let okModel = '';
const client = makeClaudeClient({
  keyName: 'still-reading-feed:key', // the same key as the feed reader
  gmTimeout: 60000,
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
export const claude = (content, max) => client.ask(content, max || 1200);
