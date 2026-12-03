/* The on-device translator's files: downloads one, keeps it, and remembers which language packs are here.
 * Where they are kept: as the extension, in the extension's own cache, one copy for every site; as a userscript,
 * in the site's own storage (IndexedDB), so each site downloads its copy; a site that refuses that keeps them until
 * the page is closed. Downloads go through the extension's background script, the userscript manager, or fetch,
 * like the Claude client's requests. Used by translate-engine.js. */

const ext = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
const GMX = typeof GM !== 'undefined' && GM ? GM : null;
const gmXhr = (GMX && GMX.xmlHttpRequest) || (typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null);
const DB_NAME = 'still-reading-translate'; // the IndexedDB database of downloaded files, and its one store
const STORE = 'files';
const READY_KEY = 'still-reading:packs'; // the storage key of the list of packs already downloaded
const DOWNLOAD_TIMEOUT_MS = 180000; // a pack's largest file is about 13 MB on the way; slow phone networks need time

/** An error with a code the readers can put into words. @param {string} code @param {string} [detail] */
export const fail = (code, detail) => Object.assign(new Error(detail || code), { code });

// ---- keeping files (userscript: this site's IndexedDB; a site that refuses it keeps them until the page closes)
const memory = new Map();
let dbPromise = null;
const openDb = () =>
  dbPromise ||
  (dbPromise = new Promise((done) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => done(request.result);
      request.onerror = () => done(null);
    } catch (e) {
      done(null);
    }
  }));
const inStore = async (mode, run) => {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((done) => {
    try {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => done(request.result);
      request.onerror = () => done(undefined);
    } catch (e) {
      done(undefined);
    }
  });
};
const kept = async (key) => memory.get(key) || (await inStore('readonly', (store) => store.get(key)));
const keep = async (key, value) => {
  if (await openDb()) await inStore('readwrite', (store) => store.put(value, key));
  else memory.set(key, value);
};

// ---- downloading
const fromBase64 = (text) => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
};
/**
 * One file as bytes, from where it is kept or else downloaded and kept.
 * @param {string} url @param {(loaded: number) => void} [onBytes] bytes so far, where the route can tell
 * @returns {Promise<ArrayBuffer>} rejects with code 'net'
 */
export async function fileBytes(url, onBytes) {
  if (ext && chrome.runtime && chrome.runtime.sendMessage) {
    // the background script downloads and keeps it: a page may not call other sites itself
    const reply = await new Promise((done) => {
      try {
        chrome.runtime.sendMessage({ type: 'sr-file', url }, (r) => done(r || null));
      } catch (e) {
        done(null);
      }
    });
    if (!reply || !reply.ok) throw fail('net', url);
    return fromBase64(reply.base64);
  }
  const had = await kept(url);
  if (had) return had.slice(0);
  let bytes;
  if (gmXhr) {
    bytes = await new Promise((done, failed) => {
      gmXhr({
        method: 'GET',
        url,
        responseType: 'arraybuffer',
        timeout: DOWNLOAD_TIMEOUT_MS,
        onprogress: (e) => onBytes && e && onBytes(e.loaded || 0),
        onload: (r) => (r.status === 200 && r.response ? done(r.response) : failed(fail('net', url))),
        onerror: () => failed(fail('net', url)),
        ontimeout: () => failed(fail('net', url)),
      });
    });
  } else {
    bytes = await fetch(url, { credentials: 'omit' })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(fail('net', url))))
      .catch(() => Promise.reject(fail('net', url)));
  }
  await keep(url, bytes);
  return bytes.slice(0);
}

// ---- the list of packs already here
/** The packs already downloaded. @returns {Promise<string[]>} */
export const readyList = async () => {
  if (ext) return new Promise((done) => ext.get(READY_KEY, (o) => done((o && o[READY_KEY]) || [])));
  return (await kept(READY_KEY)) || [];
};
/** Remembers that these packs are downloaded. @param {string[]} packs */
export const addReady = async (packs) => {
  const list = [...new Set([...(await readyList()), ...packs])];
  if (ext) ext.set({ [READY_KEY]: list });
  else await keep(READY_KEY, list);
};
