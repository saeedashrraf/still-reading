/* Claude with the reader's own key, for the readers that run inside other sites (the article and feed readers;
 * the Claude version asks through Claude itself). The key is kept in the extension's or the userscript manager's
 * storage, never in the page's; requests go to api.anthropic.com only, through the extension's background script,
 * the userscript manager, or fetch. Model names change, so several are tried in turn and the one that answers is
 * remembered. The tests answer for Claude (window.__srClaude). It never touches the DOM and does not know which
 * program it is in: each program makes its own client with makeClaudeClient(). Used by
 * src/article/claude-client.js and src/feed/claude.js. */

/** The extension's storage, when this runs as the browser extension; else null. */
export const ext =
  typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
/** The userscript manager (GM), when this runs as a userscript; else null. */
export const GMX = typeof GM !== 'undefined' && GM ? GM : null;
const gmXhr = (GMX && GMX.xmlHttpRequest) || (typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null);
const API = 'https://api.anthropic.com/v1/messages';
// Characters of Anthropic's own error message shown to the reader: enough to say what went wrong.
const ERROR_MESSAGE_MAX = 160;

/** Where the key is kept, in words for the reader. The key never goes into the page's own storage. */
export const keyWhere = ext
  ? "this extension's storage"
  : GMX && GMX.setValue
    ? "your userscript manager's storage"
    : 'memory only, until this page is closed';

/**
 * Sends one request to Anthropic: through the extension's background script (a content script may not call
 * another site itself), else the userscript manager, else fetch. The test hook answers first when it is set.
 * @param {object} body the Messages API request
 * @param {string} key
 * @param {number} gmTimeout milliseconds the userscript manager waits
 * @returns {Promise<{ status: number, text: string }>} status 0 when it could not get there
 */
function send(body, key, gmTimeout) {
  if (typeof window.__srClaude === 'function') return Promise.resolve(window.__srClaude(body, key)); // tests
  const headers = {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (ext && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    return new Promise((done) => {
      try {
        chrome.runtime.sendMessage({ type: 'sr-claude', key, body }, (reply) => done(reply || { status: 0, text: '' }));
      } catch (e) {
        done({ status: 0, text: String(e) });
      }
    });
  }
  if (gmXhr) {
    return new Promise((done) => {
      gmXhr({
        method: 'POST',
        url: API,
        headers,
        data: JSON.stringify(body),
        timeout: gmTimeout,
        onload: (reply) => done({ status: reply.status, text: reply.responseText || '' }),
        onerror: () => done({ status: 0, text: '' }),
        ontimeout: () => done({ status: 0, text: 'timeout' }),
      });
    });
  }
  return fetch(API, { method: 'POST', headers, body: JSON.stringify(body) })
    .then(async (reply) => ({ status: reply.status, text: await reply.text() }))
    .catch(() => ({ status: 0, text: '' }));
}

/**
 * Asks the models in turn (the remembered one first) until one answers. Throws { code } on failure:
 * 'nokey', 'empty', 'key' (401), 'busy' (429, 529), 'net' (no answer), 'api' (any other, with its message),
 * 'model' (no model name was known).
 * @param {object} o
 * @param {() => Promise<string>} o.getKey
 * @param {(body: object, key: string) => Promise<{ status: number, text: string }>} o.send
 * @param {string[]} o.models the model names, in the order to try them
 * @param {() => string} o.remembered the model that answered last time, or ''
 * @param {(model: string) => void} o.remember called with the model that answered
 * @param {string | (() => string)} content the message, or a function that makes it once there is a key
 * @param {number} max the most tokens in the answer
 * @returns {Promise<{ text: string, model: string }>}
 */
export async function askModels({ getKey, send, models, remembered, remember }, content, max) {
  const key = await getKey();
  if (!key) throw { code: 'nokey' };
  if (typeof content === 'function') content = content();
  const known = remembered();
  const order = known ? [known].concat(models.filter((m) => m !== known)) : models;
  for (const model of order) {
    const reply = await send({ model, max_tokens: max, messages: [{ role: 'user', content }] }, key);
    let parsed = null;
    try {
      parsed = JSON.parse(reply.text);
    } catch (e) {
      parsed = null;
    }
    if (reply.status === 200 && parsed && Array.isArray(parsed.content)) {
      const out = parsed.content
        .filter((c) => c && c.type === 'text')
        .map((c) => c.text)
        .join('')
        .trim();
      if (!out) throw { code: 'empty' };
      remember(model);
      return { text: out, model };
    }
    const type = parsed && parsed.error && parsed.error.type;
    if (reply.status === 404 || type === 'not_found_error') continue; // this model name is not offered: try the next
    throw {
      code:
        reply.status === 401
          ? 'key'
          : reply.status === 429 || reply.status === 529
            ? 'busy'
            : reply.status === 0
              ? 'net'
              : 'api',
      message: parsed && parsed.error && parsed.error.message,
    };
  }
  throw { code: 'model' };
}

/**
 * A client for one program: its key storage and its way of asking.
 * @param {object} o
 * @param {string} o.keyName the storage key the key is kept under
 * @param {number} o.gmTimeout milliseconds the userscript manager waits for an answer
 * @param {string[]} o.models the model names, in the order to try them
 * @param {() => string} o.remembered the model that answered last time, or ''
 * @param {(model: string) => void} o.remember keeps the model that answered
 * @param {boolean} o.deleteEmpty whether removing the key in a userscript manager deletes the value (when the
 *   manager can) instead of storing ''
 * @returns {{ getKey: () => Promise<string>, setKey: (v: string) => void,
 *   ask: (content: string | (() => string), max: number) => Promise<{ text: string, model: string }> }}
 */
export function makeClaudeClient({ keyName, gmTimeout, models, remembered, remember, deleteEmpty }) {
  let memKey = ''; // the key when there is nowhere to keep it, and the fallback when storage fails
  function getKey() {
    return new Promise((done) => {
      try {
        if (ext) return ext.get(keyName, (stored) => done((stored && stored[keyName]) || ''));
        if (GMX && GMX.getValue)
          return Promise.resolve(GMX.getValue(keyName, '')).then(
            (v) => done(v || ''),
            () => done(memKey),
          );
      } catch (e) {
        /* fall through */
      }
      done(memKey);
    });
  }
  function setKey(v) {
    memKey = v;
    try {
      if (ext) {
        if (v) ext.set({ [keyName]: v });
        else ext.remove(keyName);
      } else if (GMX && GMX.setValue) {
        if (v || !deleteEmpty) GMX.setValue(keyName, v || '');
        else if (GMX.deleteValue) GMX.deleteValue(keyName);
        else GMX.setValue(keyName, '');
      }
    } catch (e) {
      /* kept in memory only */
    }
  }
  const sendHere = (body, key) => send(body, key, gmTimeout);
  const ask = (content, max) => askModels({ getKey, send: sendHere, models, remembered, remember }, content, max);
  return { getKey, setKey, ask };
}

/**
 * The words shown when asking Claude failed.
 * @param {{ code?: string, message?: string }} e what askModels() threw
 * @returns {string}
 */
export function claudeError(e) {
  const code = e && e.code;
  if (code === 'key') return 'Anthropic did not accept the key.';
  if (code === 'busy') return 'Claude is busy or your key has hit its limit. Wait a minute, then try again.';
  if (code === 'net') return 'Could not reach Anthropic from this browser.';
  if (code === 'model') return 'None of the Claude models this reader knows are available to your key.';
  if (code === 'empty') return 'Claude sent back nothing.';
  const message = e && e.message ? ': ' + String(e.message).slice(0, ERROR_MESSAGE_MAX) : '.';
  return 'Anthropic answered with an error' + message;
}
