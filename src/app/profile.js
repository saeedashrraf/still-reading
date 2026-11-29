/* The reading profile: how you read and what you mark, measured and described by Claude, for you and for
 * Claude; copying it and deleting everything. Used by the views, memory and main.js at start-up. */
import { app } from './state.js';
import { $, core, esc, plural } from './util.js';
import { MIN_NOTES, loadStore, saveStore, storageLine } from './store.js';
import { claudeError, sampleFn } from './help/ask-claude.js';
import { copyText, saveFile, say } from './notes.js';

let profileBusy = false;
// the latest notes and texts Claude reads to describe the reader: enough for a pattern, short enough for one call
const PROFILE_NOTES = 60;
const PROFILE_TEXTS = 12;
// sentences read without marking, sent beside the notes for contrast
const PROFILE_PASSED = 40;
// characters of Claude's description kept
const PROFILE_MAX_CHARS = 1500;

// the profile as the reader would copy it into their Claude preferences, in the first person
function profileText() {
  const memory = loadStore();
  const lines = core.measuredProfile(memory.history || [], memory.quiz || null);
  let t =
    'How I read, measured by Still Reading?:\n' +
    lines
      .map(
        (l) =>
          '- ' +
          l
            .replace(/^You read/, 'I read')
            .replace(/^You asked/, 'I asked')
            .replace(/your pace/g, 'my pace')
            .replace(/you mark/g, 'I mark')
            .replace(/you pass/g, 'I pass')
            .replace(/you followed/g, 'I followed'),
      )
      .join('\n');
  if (memory.profile && memory.profile.text)
    t +=
      '\n\nWhat I pay attention to, written from ' +
      memory.profile.count +
      ' of my reading notes:\n' +
      memory.profile.text;
  return t + '\n';
}

/** Draw the reading profile on the start page, with its buttons and the choice to delete everything. */
export function renderProfile() {
  const memory = loadStore();
  const hist = memory.history || [];
  const notes = memory.notes || [];
  const box = $('profile');
  let h = '<h2>Your reading profile</h2>';
  if (!hist.length) {
    box.innerHTML =
      h +
      '<p class="note">Nothing yet. After a few texts this shows your pace, where you tend to fade and what you mark, and Claude writes to fit it.</p>';
    return;
  }
  h +=
    '<ul>' +
    core
      .measuredProfile(hist, memory.quiz || null)
      .map((l) => `<li>${esc(l)} <span class="tag">recorded</span></li>`)
      .join('') +
    '</ul>';
  if (memory.profile && memory.profile.text) {
    h += `<p class="profile-text">${esc(memory.profile.text)}</p><p class="note">Written by Claude from ${memory.profile.count} of your notes. <span class="tag off">inferred</span></p>`;
  } else if (notes.length < MIN_NOTES) {
    h += `<p class="note">You have ${notes.length} ${plural(notes.length, 'note', 'notes')}. From ${MIN_NOTES} on, Claude can describe what you pay attention to.</p>`;
  }
  h += `<p class="msg" id="profile-msg" role="status">${profileBusy ? 'Claude is reading your notes.' : ''}</p><div class="actions">`;
  if (notes.length >= MIN_NOTES)
    h += `<button class="btn ghost needs-claude" id="profile-write" type="button"${profileBusy ? ' disabled' : ''}>${memory.profile ? 'Update from my notes' : 'Describe what I pay attention to'}</button>`;
  h += '<button class="btn ghost" id="profile-copy" type="button">Copy profile</button>';
  if (notes.length)
    h +=
      '<button class="btn ghost" id="notes-all-copy" type="button">Copy all notes</button><button class="btn ghost needs-downloads" id="notes-all-save" type="button">Save all notes</button>';
  h += '</div>';
  h += `<label class="check" for="use-profile"><input type="checkbox" id="use-profile"${memory.useProfile === false ? '' : ' checked'}> <span>Use this profile when I ask Claude here</span></label>`;
  h += `<p class="note">${storageLine()} Copy the profile into your Claude preferences and the normal chat can write to fit it too.</p>`;
  h += '<div id="wipe"><button class="link" id="wipe-ask" type="button">Delete my notes and profile</button></div>';
  box.innerHTML = h;
  $('wipe-ask').addEventListener('click', () => {
    $('wipe').innerHTML =
      '<p class="msg">This removes every note, your pace and your profile, here and in your account for this page. It cannot be undone.</p>' +
      '<div class="actions"><button class="btn ghost" id="wipe-yes" type="button">Delete everything</button><button class="btn ghost" id="wipe-no" type="button">Keep it</button></div>';
    $('wipe-no').addEventListener('click', renderProfile);
    $('wipe-yes').addEventListener('click', () => {
      const layout = app.mem.layout;
      app.mem = layout ? { layout } : {};
      app.chat = [];
      saveStore();
      renderProfile();
    });
    $('wipe-yes').focus();
  });
  if ($('profile-write')) $('profile-write').addEventListener('click', writeProfile);
  $('profile-copy').addEventListener('click', () => copyText(profileText(), 'profile-msg'));
  if ($('notes-all-copy')) {
    $('notes-all-copy').addEventListener('click', () =>
      copyText(core.allNotesMarkdown(loadStore().notes || []), 'profile-msg'),
    );
    $('notes-all-save').addEventListener('click', () =>
      saveFile(
        'reading-notes-' + core.dayStamp(Date.now()) + '.md',
        core.allNotesMarkdown(loadStore().notes || []),
        'profile-msg',
      ),
    );
  }
  $('use-profile').addEventListener('change', (e) => {
    loadStore().useProfile = e.target.checked;
    saveStore();
  });
}

// ask Claude what the reader marks and what they pass over, from their latest notes
async function writeProfile() {
  if (profileBusy) return;
  const memory = loadStore();
  const notes = (memory.notes || []).slice(-PROFILE_NOTES);
  if (notes.length < MIN_NOTES) return;
  profileBusy = true;
  renderProfile();
  const done = (msg) => {
    profileBusy = false;
    if (app.current === 'home') {
      renderProfile();
      if (msg) say('profile-msg', msg);
    }
  };
  const sample = await sampleFn();
  if (!sample) return done(claudeError({ code: 'unavailable' }));
  const passed = [];
  for (const h of (memory.history || []).slice(-PROFILE_TEXTS)) for (const p of h.passed || []) passed.push(p);
  const prompt = [
    'Below are sentences one reader chose to mark while reading (MARKED), and a sample of sentences from the same texts that they read without marking (PASSED).',
    'Write a short profile that a writer could follow to write for this reader.',
    '- First, in two or three sentences: what kind of statement this reader marks, and what kind they pass over. Say only what the examples support. If the pattern is weak, say that it is weak.',
    '- Then at most five instructions for writing to this reader, one sentence each, each starting with a verb, each on its own line starting with "- ".',
    '- Do not name a topic as a preference unless at least three marked sentences share it.',
    '- Plain text, no headings, no preamble. At most 130 words.',
    '',
    'MARKED:',
    notes.map((n) => '- ' + n.src).join('\n'),
    '',
    'PASSED:',
    passed
      .slice(-PROFILE_PASSED)
      .map((p) => '- ' + p)
      .join('\n') || '(none recorded)',
  ].join('\n');
  try {
    const res = await sample(prompt, { modelTier: 'default' });
    app.claudeUsed = true;
    const text = res && typeof res.text === 'string' ? res.text.trim() : '';
    if (!text) return done('Claude sent back nothing. Try again.');
    loadStore().profile = { text: text.slice(0, PROFILE_MAX_CHARS), count: notes.length, t: Date.now() };

    saveStore();
    done('');
  } catch (err) {
    done(claudeError(err));
  }
}
