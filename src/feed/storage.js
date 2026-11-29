/* Saved settings and kept posts: in the browser's extension storage, or in the page's own storage when the feed
 * reader runs as a plain userscript. The Anthropic key is never kept here: claude.js keeps it in extension or
 * userscript-manager storage only. */

/** The extension's storage, when this runs as the browser extension; else null. */
export const ext =
  typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
const KEY = 'still-reading-feed:v1'; // the storage key of the saved settings and kept posts
/** The saved settings and kept posts: on, sound, kept, and once chosen claudeMode ('key' or 'app'), claudeIn (where
 *  Claude opens) and model (the one that last answered). */
export let saved = { on: true, kept: [], sound: true };
/** Reads what was saved into saved. @returns {Promise<void>} resolves when done, even when nothing could be read */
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
/** Saves saved as it is now. */
export function save() {
  try {
    if (ext) ext.set({ [KEY]: saved });
    else localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (e) {
    /* storage full or blocked: carry on without it */
  }
}
