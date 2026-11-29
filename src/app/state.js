/* The Claude version's shared state: the variables several modules read and reassign (the session being read,
 * the result, the conversation with Claude, the memory, the open PDF). One object, so every module sees the
 * same values: write app.session, never a copy of it. Used by most modules in src/app.
 * The comment above each group names the module that owns those variables. */

/**
 * One chunk of the text, as core.parse makes it.
 * @typedef {object} Chunk
 * @property {number} i its number in the text, from 0
 * @property {number} para the number of the block (paragraph, list item, code or table) it belongs to
 * @property {string} text what it says
 * @property {number} words how many words it has
 * @property {number} load how long it should take compared with other chunks; times the reader's pace, its seconds
 * @property {'text'|'block'} kind 'block' for code or a table, which is never timed
 * @property {number} [part] for a sentence in parts: which part, from 0
 * @property {number} [parts] for a sentence in parts: how many parts
 */

/**
 * The reading session: one reading of one text, from open to finish (see session.js for how it starts).
 * @typedef {object} ReadingSession
 * @property {string} title the title, or ''
 * @property {string} text the whole text as given
 * @property {Chunk[]} chunks the text cut into chunks
 * @property {object[]} blocks the headings, paragraphs and blocks the chunks came from
 * @property {boolean} ask whether questions about attention are asked
 * @property {string} source where the text came from: 'sample', 'paste', 'ask', 'chat' or 'paper'
 * @property {object} tracker the core Tracker timing this text
 * @property {number} cur the chunk the reader is on
 * @property {number} maxSeen the furthest chunk timed or passed, or -1
 * @property {boolean} onTitle the reader is on the title, before the first chunk
 * @property {Set<number>} notes the chunks marked for notes
 * @property {object[]} events what happened: questions, answers, rewinds, Help
 * @property {object|null} sheet the sheet now open over the text, or null
 * @property {boolean} done the session has finished
 */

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
  session: null, // the ReadingSession being read, or null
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
