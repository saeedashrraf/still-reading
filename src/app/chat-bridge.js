/* The bridge to a chat with Claude: answers sent from a chat arrive in the inbox on the start page, and the
 * last reading goes out where the chat's Claude can read it. Used by memory, the views, results, notes and quiz. */
import { app } from './state.js';
import { $, core, DEFAULTS, esc } from './util.js';
import { loadStore, saveStore } from './store.js';
import { startSession } from './session.js';

/* ---------- the bridge to a chat with Claude: answers come in, the last reading goes out ---------- */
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
    .forEach((it) => {
      const secs = core.expectedSeconds(core.segment(it.text), mu);
      const when = it.t
        ? new Date(it.t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '';
      h +=
        `<div class="inbox-item"><h3>${esc(it.title || 'From your chat')}</h3><p class="meta">About ${core.fmtClock(secs)} to read${when ? ', sent ' + esc(when) : ''}${read.includes(it.id) ? ', already read' : ''}</p>` +
        `<div class="actions"><button class="btn cta" type="button" data-inbox-read="${esc(it.id)}">Read</button><button class="btn ghost" type="button" data-inbox-drop="${esc(it.id)}">Remove</button></div></div>`;
    });
  box.innerHTML = h;
}

export function initChatBridge() {
  $('inbox').addEventListener('click', (e) => {
    const r = e.target.closest('[data-inbox-read]');
    const d = e.target.closest('[data-inbox-drop]');
    if (r) {
      const it = app.inboxItems.find((x) => String(x.id) === r.dataset.inboxRead);
      if (!it) return;
      const m = loadStore();
      m.inboxRead = (m.inboxRead || [])
        .filter((x) => x !== it.id)
        .concat([it.id])
        .slice(-40);
      saveStore();
      startSession(it.text, it.title || '', true, 'chat');
    } else if (d && app.remote) {
      app.inboxItems = app.inboxItems.filter((x) => String(x.id) !== d.dataset.inboxDrop);
      renderInbox();
      app.remote.inbox.set({ items: JSON.parse(JSON.stringify(app.inboxItems)) }).catch(() => {});
    }
  });
}

// What the last reading showed, where the chat's Claude can read it.
export function pushLast() {
  if (!app.remote || !app.resultData) return;
  const r = app.resultData;
  const text = (i) => r.chunks[i].text.slice(0, 300);
  const rushed = [];
  for (const run of r.d.runs) for (let i = run.from; i <= run.to && rushed.length < 12; i++) rushed.push(text(i));
  const missed = app.quiz
    ? app.quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => text(it.ci))
    : [];
  app.remote.last
    .set({
      title: r.title,
      source: r.source,
      at: r.stamp,
      sentences: r.d.n,
      followed: r.d.on,
      offRhythm: r.d.off,
      predictedSeconds: Math.round(r.predicted),
      tookSeconds: Math.round(r.secs),
      marked: r.notes.map((n) => ({ sentence: n.src, note: n.note || '' })),
      rushed,
      reworded: r.rephrased.map(text),
      drawn: r.figured.map(text),
      shortened: r.shortened,
      missed,
    })
    .catch(() => {});
}
