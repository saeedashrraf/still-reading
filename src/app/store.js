/* Memory: the reader's settings, notes and profile in this browser, mirrored to the reader's private space in
 * the page's database when there is one (and the chat bridge's inbox from it). loadStore and saveStore are used
 * by every module that keeps a setting; initStore is called first by main.js. */
import { app } from './state.js';
import { renderNotes } from './notes.js';
import { renderInbox } from './chat-bridge.js';
import { renderProfile } from './profile.js';

const KEY = 'still-reading:v1';
/** Notes needed before Claude is asked what the reader pays attention to: fewer show no pattern. */
export const MIN_NOTES = 8;

/**
 * Read the memory kept in this browser, then, when the page has a database and a signed-in reader, load the
 * newer of the two copies and listen for answers sent from a chat. The second part runs in the background.
 */
export function initStore() {
  try {
    app.mem = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    app.mem = {};
  }
  (async () => {
    try {
      if (!(window.claude && typeof window.claude.use === 'function')) return;
      const use = (name) => Promise.resolve(window.claude.use(name)).catch(() => null);
      use('downloads').then((downloads) => {
        app.downloads = downloads || null;
        document.documentElement.classList.toggle('has-downloads', !!app.downloads);
      });
      const [db, user] = await Promise.all([use('db'), use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      const state = db.doc('data/users/' + uid + '/state');
      const notes = db.doc('data/users/' + uid + '/notes');
      const [stateSnap, notesSnap] = await Promise.all([state.get(), notes.get()]);
      app.remote = {
        state,
        notes,
        inbox: db.doc('data/users/' + uid + '/inbox'),
        last: db.doc('data/users/' + uid + '/last'),
      };
      app.syncState = 'account';
      // answers sent from a chat arrive here, live while the page is open
      app.remote.inbox.onSnapshot(
        (snap) => {
          const inbox = snap && snap.exists ? snap.data() : null;
          app.inboxItems =
            inbox && Array.isArray(inbox.items)
              ? JSON.parse(JSON.stringify(inbox.items)).filter((x) => x && typeof x.text === 'string' && x.text.trim())
              : [];
          if (app.current === 'home') renderInbox();
        },
        () => {},
      );
      const saved = stateSnap.exists ? stateSnap.data() : null;
      if (saved && (saved.rev || 0) > (app.mem.rev || 0)) {
        const items =
          notesSnap.exists && notesSnap.data() && Array.isArray(notesSnap.data().items) ? notesSnap.data().items : [];

        app.mem = JSON.parse(JSON.stringify(Object.assign({}, saved, { notes: items })));

        saveLocal();
      } else if (app.mem.rev) pushRemote();
      onStoreChanged();
    } catch (e) {
      /* stay on this browser's storage */
    }
  })();
}
let remoteBusy = false;
let remoteDirty = false;
/**
 * The memory: settings, pace, notes, history and profile. Change it in place, then call saveStore.
 * @returns {object}
 */
export const loadStore = () => app.mem;
function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(app.mem));
  } catch (e) {
    /* storage unavailable: the page works without it */
  }
}
async function pushRemote() {
  if (!app.remote) return;
  if (remoteBusy) {
    remoteDirty = true;
    return;
  } // one write at a time: the latest state goes out when this one is done
  remoteBusy = true;
  try {
    const copy = JSON.parse(JSON.stringify(app.mem));
    const notes = copy.notes || [];
    delete copy.notes;
    await app.remote.state.set(copy);
    await app.remote.notes.set({ items: notes, rev: copy.rev || 0 });
  } catch (e) {
    const code = e && e.code;
    if (code !== 'unavailable' && code !== 'resource_exhausted') {
      app.remote = null;
      app.syncState = 'local';
      onStoreChanged();
    }
  }
  remoteBusy = false;
  if (remoteDirty) {
    remoteDirty = false;
    pushRemote();
  }
}
/** Keep the memory: stamp it with the time, write it to this browser, and send it to the database if there is one. */
export function saveStore() {
  app.mem.rev = Date.now();
  saveLocal();
  pushRemote();
}
/**
 * The sentence telling the reader where their notes and profile are kept.
 * @returns {string}
 */
export const storageLine = () =>
  app.syncState === 'account'
    ? 'Your notes and profile are kept with your account for this page.'
    : 'Your notes and profile are kept in this browser only.';
// redraw what shows the memory, after it has come from the database or the database was lost
function onStoreChanged() {
  if (app.current === 'home') {
    renderProfile();
    renderInbox();
  } else if (app.current === 'results' && app.resultData) renderNotes();
}
