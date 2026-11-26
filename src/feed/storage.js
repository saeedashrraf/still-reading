/* Saved settings and kept posts: the browser's extension storage, or the page's own storage
 * when the feed reader runs as a plain userscript. */
/* ---------- storage: the browser's extension storage, or the page's own when run as a plain script ---------- */
export const ext =
  typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
const KEY = 'still-reading-feed:v1';
export let saved = { on: true, kept: [], sound: true };
export function loadSaved() {
  return new Promise((done) => {
    const take = (v) => {
      if (v && typeof v === 'object') saved = Object.assign(saved, v);
      if (!Array.isArray(saved.kept)) saved.kept = [];
      done();
    };
    try {
      if (ext) return ext.get(KEY, (r) => take(r && r[KEY]));
      take(JSON.parse(localStorage.getItem(KEY) || 'null'));
    } catch (e) {
      done();
    }
  });
}
export function save() {
  try {
    if (ext) ext.set({ [KEY]: saved });
    else localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (e) {
    /* storage full or blocked: carry on without it */
  }
}
