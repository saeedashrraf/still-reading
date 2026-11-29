/* Notes: what you marked, shown after reading, turned into notes by Claude, copied or saved as a file.
 * Used by the results, the profile and memory. */
import { app } from './state.js';
import { $, core, esc } from './util.js';
import { loadStore, saveStore, storageLine } from './store.js';
import { claudeError, sampleFn } from './help/ask-claude.js';
import { pushLast } from './chat-bridge.js';

let notesBusy = false;

/**
 * Show a short message in an element, if it is on the page.
 * @param {string} id the element's id
 * @param {string} text
 */
export function say(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}
/**
 * Copy text to the clipboard and say whether it worked.
 * @param {string} text
 * @param {string} msgId the id of the element that shows the outcome
 */
export function copyText(text, msgId) {
  const fail = () => say(msgId, 'Copying is blocked here. Select the text and copy it by hand.');
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) return fail();
    navigator.clipboard.writeText(text).then(() => say(msgId, 'Copied.'), fail);
  } catch (e) {
    fail();
  }
}
/**
 * Save text as a file through the page's downloads, when it has them, and say whether it worked.
 * @param {string} filename
 * @param {string} data the file's contents
 * @param {string} msgId the id of the element that shows the outcome
 */
export function saveFile(filename, data, msgId) {
  if (!app.downloads) return;
  app.downloads.save({ filename, data }).then(
    () => say(msgId, 'Saved.'),
    (err) => {
      if (err && err.code === 'declined') return;
      say(
        msgId,
        err && err.code === 'rate_limited'
          ? 'Another save is still open. Finish that one first.'
          : 'The file could not be saved here. Copy the notes instead.',
      );
    },
  );
}

/** Draw the notes on the results screen, with the buttons to have Claude write them, copy them or save them. */
export function renderNotes() {
  const { notes, title, stamp } = app.resultData;
  const box = $('res-notes');
  if (!notes.length) {
    box.innerHTML =
      '<h2>Your notes</h2><p class="note">You marked nothing this time. While reading, tap the sentence you are on, or one you have read, to mark it.</p>';
    return;
  }
  const written = notes.every((n) => n.note);
  let h = '<h2>Your notes</h2><ul class="notes-list">';
  for (const n of notes) {
    h += `<li><p class="n">${esc(n.note || n.src)}</p><p class="src">${n.note ? `From sentence ${n.si + 1}: ${esc(n.src)}` : `Sentence ${n.si + 1}, as written`}</p></li>`;
  }
  h += `</ul><p class="msg" id="notes-msg" role="status">${notesBusy ? 'Claude is turning your marks into notes.' : ''}</p><div class="actions">`;
  if (!written)
    h += `<button class="btn cta needs-claude" id="notes-write" type="button"${notesBusy ? ' disabled' : ''}>Turn marks into notes</button>`;
  h +=
    '<button class="btn ghost" id="notes-copy" type="button">Copy notes</button><button class="btn ghost needs-downloads" id="notes-save" type="button">Save as a file</button></div>';
  h += `<p class="note">${storageLine()}</p>`;
  box.innerHTML = h;
  if ($('notes-write')) $('notes-write').addEventListener('click', writeNotes);
  $('notes-copy').addEventListener('click', () => copyText(core.notesMarkdown(title, stamp, notes), 'notes-msg'));
  $('notes-save').addEventListener('click', () =>
    saveFile(core.notesFilename(title, stamp), core.notesMarkdown(title, stamp, notes), 'notes-msg'),
  );
}

/**
 * Ask Claude, in one call, to turn every marked sentence into a note that makes sense on its own, and keep them.
 * @returns {Promise<void>}
 */
export async function writeNotes() {
  if (notesBusy || !app.resultData || !app.resultData.notes.length) return;
  const mine = app.resultData;
  const { notes, chunks, title } = mine;
  notesBusy = true;
  renderNotes();
  const done = (msg) => {
    notesBusy = false;
    if (app.resultData === mine && app.current === 'results') {
      renderNotes();
      if (msg) say('notes-msg', msg);
    }
  };
  const sample = await sampleFn();
  if (!sample) return done(claudeError({ code: 'unavailable' }));
  const prompt = [
    'A reader marked the sentences below while reading. Turn each marked sentence into one note the reader can keep.',
    '- One note per marked sentence, in the same order.',
    '- Each note must make sense without the text: replace words like "it", "this" and "they" with what they refer to, using the context given.',
    '- Keep the fact, number or instruction that makes the sentence worth keeping. Add nothing that is not in the text.',
    '- At most 22 words each. Plain text.',
    '- Reply with JSON only: an array of strings, one per marked sentence.',
    '',
    'TITLE OR QUESTION: ' + (title || '(none)'),
    '',
    'MARKED SENTENCES, each with what came just before it:',
    notes
      .map(
        (n, k) =>
          `${k + 1}. before: ${
            chunks
              .slice(Math.max(0, n.si - 2), n.si)
              .map((c) => c.text)
              .join(' ') || '(start of the text)'
          }\n   marked: ${chunks[n.si].text}`,
      )
      .join('\n'),
  ].join('\n');
  try {
    const res = await sample(prompt, { modelTier: 'default' });
    app.claudeUsed = true;
    const m = res && typeof res.text === 'string' ? res.text.match(/\[[\s\S]*\]/) : null;
    const arr = m ? JSON.parse(m[0]) : null;
    if (!Array.isArray(arr) || arr.length !== notes.length || !arr.every((x) => typeof x === 'string' && x.trim())) {
      return done(
        'The notes came back unreadable, so your marked sentences are kept as written. Try again if you like.',
      );
    }
    const byId = new Map((loadStore().notes || []).map((n) => [n.id, n]));
    notes.forEach((n, k) => {
      n.note = arr[k].trim();
      const stored = byId.get(n.id);
      if (stored) stored.note = n.note;
    });
    saveStore();
    pushLast();
    done('');
  } catch (err) {
    done(
      err && err.code
        ? claudeError(err)
        : 'The notes came back unreadable, so your marked sentences are kept as written.',
    );
  }
}
