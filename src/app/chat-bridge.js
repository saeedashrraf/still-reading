/* The bridge to a chat with Claude: answers sent from a chat arrive in the inbox on the start page, and the
 * last reading goes out where the chat's Claude can read it. Used by memory, the views, results, notes and quiz. */
import { app } from './state.js';
import { $, core, DEFAULTS, esc } from './util.js';
import { loadStore, saveStore } from './store.js';
import { startSession } from './session.js';

// characters of each sentence sent to the chat: enough to recognise it
const SENTENCE_CHARS = 300;
// rushed sentences sent at most
const MAX_RUSHED = 12;
// inbox items remembered as read
const MAX_READ_IDS = 40;

/** Draw the inbox on the start page: the answers sent from a chat, when the reader's account is in use. */
export function renderInbox() {
  const box = $('inbox');
  if (app.syncState !== 'account') {
    box.innerHTML = '';
    return;
  }
  let h = '<h2>From your chat</h2>';
  if (!app.inboxItems.length) {
    box.innerHTML =
      h +
      '<p class="note">Nothing waiting. In a chat with Claude, say “send it to the reader” and the answer appears here.</p>';
    return;
  }
  const read = loadStore().inboxRead || [];
  const mu = loadStore().pace && Number.isFinite(loadStore().pace.mu) ? loadStore().pace.mu : DEFAULTS.priorMu;
  app.inboxItems
    .slice()
    .reverse()
    .forEach((item) => {
      const secs = core.expectedSeconds(core.segment(item.text), mu);
      const when = item.t
        ? new Date(item.t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '';
      h +=
        `<div class="inbox-item"><h3>${esc(item.title || 'From your chat')}</h3><p class="meta">About ${core.fmtClock(secs)} to read${when ? ', sent ' + esc(when) : ''}${read.includes(item.id) ? ', already read' : ''}</p>` +
        `<div class="actions"><button class="btn cta" type="button" data-inbox-read="${esc(item.id)}">Read</button><button class="btn ghost" type="button" data-inbox-drop="${esc(item.id)}">Remove</button></div></div>`;
    });
  box.innerHTML = h;
}

/** Make the inbox's Read and Remove buttons work. */
export function initChatBridge() {
  $('inbox').addEventListener('click', (e) => {
    const readButton = e.target.closest('[data-inbox-read]');
    const dropButton = e.target.closest('[data-inbox-drop]');
    if (readButton) {
      const item = app.inboxItems.find((x) => String(x.id) === readButton.dataset.inboxRead);
      if (!item) return;
      const m = loadStore();
      m.inboxRead = (m.inboxRead || [])
        .filter((x) => x !== item.id)
        .concat([item.id])
        .slice(-MAX_READ_IDS);
      saveStore();
      startSession(item.text, item.title || '', true, 'chat');
    } else if (dropButton && app.remote) {
      app.inboxItems = app.inboxItems.filter((x) => String(x.id) !== dropButton.dataset.inboxDrop);
      renderInbox();
      app.remote.inbox.set({ items: JSON.parse(JSON.stringify(app.inboxItems)) }).catch(() => {});
    }
  });
}

/** Send what the last reading showed to the database, where Claude in the reader's chat can read it. */
export function pushLast() {
  if (!app.remote || !app.resultData) return;
  const result = app.resultData;
  const text = (i) => result.chunks[i].text.slice(0, SENTENCE_CHARS);
  const rushed = [];
  for (const run of result.d.runs)
    for (let i = run.from; i <= run.to && rushed.length < MAX_RUSHED; i++) rushed.push(text(i));
  const missed = app.quiz
    ? app.quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => text(it.ci))
    : [];
  app.remote.last
    .set({
      title: result.title,
      source: result.source,
      at: result.stamp,
      sentences: result.d.n,
      followed: result.d.on,
      offRhythm: result.d.off,
      predictedSeconds: Math.round(result.predicted),
      tookSeconds: Math.round(result.secs),
      marked: result.notes.map((n) => ({ sentence: n.src, note: n.note || '' })),
      rushed,
      reworded: result.rephrased.map(text),
      drawn: result.figured.map(text),
      shortened: result.shortened,

      missed,
    })
    .catch(() => {});
}
