/* The Claude version's shared state: the variables several modules read and reassign (the session being read,
 * the result, the conversation with Claude, the memory, the open PDF). One object, so every module sees the
 * same values: write app.session, never a copy. Used by most modules in src/app. */
export const app = {
  // store.js
  mem: {},
  remote: null, // { state, notes, inbox, last }: document references in the reader's private subtree
  inboxItems: [], // answers sent here from a chat with Claude
  syncState: 'local', // 'local' | 'account'
  downloads: null,

  // sound.js
  soundCount: 0,

  // views.js
  current: 'home',

  // session.js
  session: null,
  chunkEls: [],

  // reader-view.js
  toc: [], // { text, level, first: index of the first sentence under it, el }

  // highlight.js
  sweepEl: null,
  hueEl: null,

  // help/ask-claude.js
  chat: [], // the conversation so far, as sent to Claude
  claudeUsed: false, // Claude has answered on this page load, so the reader has already allowed it
  timeBudget: 0, // seconds the reader said they have; 0 = no limit
  askedBudget: 0, // the budget the answer now being read was written for
  claudeOK: false, // true once this view is known to reach Claude

  // results/finish.js
  resultData: null,

  // results/replay.js
  resTrace: null,
  replayTimer: 0,

  // results/quiz.js
  quiz: null,

  // pdf.js
  paper: null, // { name, pages, total, data: { title, sections, stats }, read: Set }
  paperPart: undefined, // the section being read: an index, or null for the whole paper
};
