/* Claude, with the reader's own key (the same code as the feed reader). The key is kept in the extension's or the
 * userscript manager's storage, never in the page's; requests go to api.anthropic.com only, through the
 * extension's background script, the userscript manager, or fetch. The tests answer for Claude (window.__srClaude). */

/* ---------- Claude, with the reader's own key (the same code as the feed reader) ---------- */
export const ext =
  typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
export const GMX = typeof GM !== 'undefined' && GM ? GM : null;
const gmXhr = (GMX && GMX.xmlHttpRequest) || (typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null);
const KEYNAME = 'still-reading-feed:key';
let memKey = '',
  okModel = '';
// The key never goes into the page's own storage, where the site could read it.
export const keyWhere = ext
  ? "this extension's storage"
  : GMX && GMX.setValue
    ? "your userscript manager's storage"
    : 'memory only, until this page is closed';
export function getKey() {
  return new Promise((done) => {
    try {
      if (ext) return ext.get(KEYNAME, (r) => done((r && r[KEYNAME]) || ''));
      if (GMX && GMX.getValue)
        return Promise.resolve(GMX.getValue(KEYNAME, '')).then(
          (v) => done(v || ''),
          () => done(memKey),
        );
    } catch (e) {
      /* fall through */
    }
    done(memKey);
  });
}
export function setKey(v) {
  memKey = v;
  try {
    if (ext) {
      if (v) ext.set({ [KEYNAME]: v });
      else ext.remove(KEYNAME);
    } else if (GMX && GMX.setValue) GMX.setValue(KEYNAME, v || '');
  } catch (e) {
    /* kept in memory only */
  }
}
const API = 'https://api.anthropic.com/v1/messages';
function send(body, key) {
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
        chrome.runtime.sendMessage({ type: 'sr-claude', key, body }, (r) => done(r || { status: 0, text: '' }));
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
        timeout: 60000,
        onload: (r) => done({ status: r.status, text: r.responseText || '' }),
        onerror: () => done({ status: 0, text: '' }),
        ontimeout: () => done({ status: 0, text: 'timeout' }),
      });
    });
  }
  return fetch(API, { method: 'POST', headers, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, text: await r.text() }))
    .catch(() => ({ status: 0, text: '' }));
}
// names change: try in turn, remember the one that answers
const MODELS = ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-sonnet-5-5'];
export async function claude(content, max) {
  const key = await getKey();
  if (!key) throw { code: 'nokey' };
  const order = okModel ? [okModel].concat(MODELS.filter((m) => m !== okModel)) : MODELS;
  for (const model of order) {
    const last = await send({ model, max_tokens: max || 1200, messages: [{ role: 'user', content }] }, key);
    let j = null;
    try {
      j = JSON.parse(last.text);
    } catch (e) {
      j = null;
    }
    if (last.status === 200 && j && Array.isArray(j.content)) {
      const out = j.content
        .filter((c) => c && c.type === 'text')
        .map((c) => c.text)
        .join('')
        .trim();
      if (!out) throw { code: 'empty' };
      okModel = model;
      return { text: out, model };
    }
    const type = j && j.error && j.error.type;
    if (last.status === 404 || type === 'not_found_error') continue;
    throw {
      code:
        last.status === 401
          ? 'key'
          : last.status === 429 || last.status === 529
            ? 'busy'
            : last.status === 0
              ? 'net'
              : 'api',
      message: j && j.error && j.error.message,
    };
  }
  throw { code: 'model' };
}
export function claudeError(e) {
  const c = e && e.code;
  if (c === 'key') return 'Anthropic did not accept the key.';
  if (c === 'busy') return 'Claude is busy or your key has hit its limit. Wait a minute, then try again.';
  if (c === 'net') return 'Could not reach Anthropic from this browser.';
  if (c === 'model') return 'None of the Claude models this reader knows are available to your key.';
  if (c === 'empty') return 'Claude sent back nothing.';
  return 'Anthropic answered with an error' + (e && e.message ? ': ' + String(e.message).slice(0, 160) : '.');
}
