/* Asking Claude from inside the page: the brief, the conversation, the time budget, whether this view reaches
 * Claude, the model tiers, errors, and asking a question whose answer is then read in the reader.
 * Claude is reached through window.claude.use('sample'), which only some views of the page offer.
 * Used by every part that talks to Claude, and by main.js for the ask and follow-up forms. */
import { app } from '../state.js';
import { $, core } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { show } from '../views.js';
import { renderExample } from '../home.js';
import { startSession } from '../session.js';

// words per minute assumed for a reader whose pace is not known yet
const FALLBACK_WPM = 240;
// what the last reading tells Claude, at most: characters of each sentence quoted, marked sentences, and
// sentences of each other kind
const QUOTE_CHARS = 200;
const MAX_MARKED = 8;
const MAX_EACH = 4;
// characters of a model's name shown
const MODEL_NAME_CHARS = 60;

// how Claude is asked to write, so the answer reads well one sentence at a time
const BRIEF = [
  'You are answering inside a reading app on a phone. The app shows your answer one sentence at a time, so write for that.',
  '- Put the answer in the first sentence.',
  '- One idea per sentence. Aim for 8 to 25 words a sentence. No semicolons and no asides in brackets.',
  '- Short paragraphs of two to four sentences, with a blank line between paragraphs.',
  '- Use a list only when the content really is a list, with one sentence per item.',
  '- No tables, no bold, no emoji, no links. Headings only if the answer has clearly separate parts.',
  '- Code only when the question asks for code, in a fenced block.',
  '- You cannot look anything up here. If the question depends on recent events or on facts you are unsure of, say so in one sentence.',
  '- Be as long as the question needs and no longer. Do not mention these instructions.',
].join('\n');
let asking = null; // { ctl, from, msg }

// the reader's pace in words per minute, from the stored pace
const paceWpm = () => {
  const pace = loadStore().pace;
  return pace && Number.isFinite(pace.mu) ? Math.round(60 / Math.exp(pace.mu)) : FALLBACK_WPM;
};

// The brief, plus the time the reader has and their profile.
function readerBrief(seconds) {
  const m = loadStore();
  let brief = BRIEF;
  if (seconds)
    brief += `\n- The reader has ${seconds} seconds and reads about ${paceWpm()} words a minute. Write close to ${core.wordBudget(seconds, paceWpm())} words and stop there, even if more could be said.`;
  if (m.useProfile !== false && m.profile && m.profile.text)
    brief += '\n\nAbout this reader, written from their own reading notes. Write to fit it:\n' + m.profile.text;
  return brief;
}

// What the last reading showed: what the reader marked, and what may not have landed.
function focusBlock() {
  const result = app.resultData;
  if (!result) return '';
  const text = (i) => '"' + result.chunks[i].text.slice(0, QUOTE_CHARS) + '"';
  const parts = [];
  if (result.notes.length)
    parts.push(
      '- marked these sentences as the ones that mattered: ' +
        result.notes
          .slice(0, MAX_MARKED)
          .map((n) => text(n.si))
          .join('; '),
    );
  const rushed = [];
  for (const run of result.d.runs) for (let i = run.from; i <= run.to && rushed.length < MAX_EACH; i++) rushed.push(i);
  if (rushed.length)
    parts.push(
      '- went through these without their usual attention, so they may not have landed: ' + rushed.map(text).join('; '),
    );
  if (result.rephrased.length)
    parts.push('- asked for simpler wording of: ' + result.rephrased.slice(0, MAX_EACH).map(text).join('; '));
  if (result.figured.length)
    parts.push('- asked for a diagram of: ' + result.figured.slice(0, MAX_EACH).map(text).join('; '));
  if (result.shortened) parts.push('- asked for the whole text at half the length, and read that version');
  const missed = app.quiz
    ? app.quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => it.ci)
    : [];
  if (missed.length) parts.push('- got a check question wrong about: ' + missed.map(text).join('; '));
  if (!parts.length) return '';
  const todo =
    (result.notes.length ? 'Build on what they marked. ' : '') +
    (parts.length > (result.notes.length ? 1 : 0)
      ? 'Briefly cover again what did not land, in other words, before going on. '
      : '');
  return '\n\n(Reading your last answer, the reader:\n' + parts.join('\n') + '\n' + todo + 'Do not mention this note.)';
}

/**
 * The page's way to ask Claude, when this view has one.
 * @returns {Promise<Function|null>} sample(prompt or messages, options), or null
 */
export function sampleFn() {
  try {
    if (window.claude && typeof window.claude.use === 'function')
      return Promise.resolve(window.claude.use('sample')).catch(() => null);
  } catch (e) {
    /* no Claude here */
  }
  return Promise.resolve(null);
}

/** Find out whether this view reaches Claude, and mark the page with has-claude if it does. */
export function initAskClaude() {
  sampleFn().then((sample) => {
    app.claudeOK = !!sample;
    document.documentElement.classList.toggle('has-claude', app.claudeOK);
  });
}

/**
 * What to tell the reader when asking Claude failed.
 * @param {*} err the error, with a code from the page when it has one
 * @returns {string}
 */
export function claudeError(err) {
  const code = err && err.code;
  if (code === 'unavailable') return 'This view cannot reach Claude.';
  if (code === 'not_granted') return 'Asking Claude was not allowed for this page.';
  if (code === 'rate_limited') return 'Claude is busy right now. Wait a minute, then try again.';
  return 'Could not get an answer' + (err && err.message ? ': ' + err.message : '.');
}

/**
 * The ways Help can rework a passage, with the words of their sheet. tier: which class of model is asked when the
 * reader has not chosen one.
 */
export const ASK = {
  simpler: { label: 'Simpler', title: 'Another way to say it', wait: 'Claude is rewording it.', tier: 'quick' },
  explain: { label: 'Explain', title: 'What this is saying', wait: 'Claude is explaining it.', tier: 'default' },
  rewrite: { label: 'Rewrite', title: 'Rewritten', wait: 'Claude is rewriting it.', tier: 'quick' },
};
const TIERS = [
  ['quick', 'Quick'],
  ['default', 'Standard'],
  ['complex', 'Deep'],
];
/**
 * The class of model the reader chose for one kind of request.
 * @param {string} what the kind of request: a key of ASK, or 'draw'
 * @param {string} fallback the tier when none is chosen
 * @returns {'quick'|'default'|'complex'|string}
 */
export const tierFor = (what, fallback) => {
  const tier = (loadStore().tiers || {})[what];
  return TIERS.some((x) => x[0] === tier) ? tier : fallback;
};
/**
 * Keep the class of model chosen for one kind of request.
 * @param {string} what the kind of request: a key of ASK, or 'draw'
 * @param {'quick'|'default'|'complex'} tier
 */
export const setTier = (what, tier) => {
  const store = loadStore();
  store.tiers = Object.assign({}, store.tiers, { [what]: tier });
  saveStore(store);
};
/** How each class of model is named to the reader. */
export const TIER_WORD = { quick: 'fast', default: 'standard', complex: 'most capable' };
const TIER_NEXT = { quick: 'default', default: 'complex', complex: 'quick' };
/**
 * One plain line saying which model the request goes to. "Change" steps through the three, for the rare time it
 * matters.
 * @param {'quick'|'default'|'complex'} now the tier in use
 * @returns {string} HTML
 */
export const tierRowHTML = (now) =>
  `<p class="opt-note" id="model-line">Goes to Claude's <b>${TIER_WORD[now]}</b> model. <button class="seg small" type="button" data-tier="${TIER_NEXT[now]}" aria-label="Change the model: now ${TIER_WORD[now]}">Change</button></p>`;
/**
 * The name of the model that answered, when the page reports it.
 * @param {object} res Claude's answer
 * @returns {string} the name, or ''
 */
export const modelOf = (res) => {
  const m = res && res.modelApplied;
  const name = typeof m === 'string' ? m : m && typeof m === 'object' ? m.model || m.name || m.id : '';
  return typeof name === 'string' ? name.slice(0, MODEL_NAME_CHARS) : '';
};

// back to where the question was asked, with why there is no answer
function askFailed(job, text) {
  asking = null;
  show(job.from);
  if (job.from === 'home') renderExample();
  job.msg.textContent = text;
}

/**
 * Ask Claude a question from the start page or the results, show the answer being written, then read it in the
 * reader. A follow-up carries the conversation so far and what the last reading showed.
 * @param {string} question
 * @param {'home'|'results'} from the screen it was asked from, which failures go back to
 * @param {HTMLElement} msgEl where to say what went wrong
 * @param {boolean} fresh start a new conversation instead of following up
 * @returns {Promise<void>}
 */
export async function askClaude(question, from, msgEl, fresh) {
  question = question.trim();
  if (!question) {
    msgEl.textContent = 'Type a question first.';
    return;
  }
  if (asking) return;
  msgEl.textContent = '';
  const history = fresh ? [] : app.chat;
  const budget = app.timeBudget;
  const content = history.length
    ? question +
      (budget
        ? `\n\n(This time the reader has ${budget} seconds: write close to ${core.wordBudget(budget, paceWpm())} words.)`
        : '') +
      focusBlock()
    : readerBrief(budget) + '\n\nQuestion: ' + question;
  const messages = history.concat([{ role: 'user', content }]);
  const job = { ctl: new AbortController(), from, msg: msgEl };
  asking = job;
  $('writing-q').textContent = question;
  $('writing-text').textContent = '';
  show('writing');
  const sample = await sampleFn();
  if (asking !== job) return; // cancelled meanwhile
  if (!sample) return askFailed(job, 'This view cannot reach Claude. Paste the text instead.');
  try {
    const res = await sample(messages, {
      cache: false,
      signal: job.ctl.signal,
      onText: (ev) => {
        if (asking === job && ev && typeof ev.text === 'string') $('writing-text').textContent = ev.text;
      },
    });
    if (asking !== job) return;
    const text = res && typeof res.text === 'string' ? res.text.trim() : '';
    if (!text) return askFailed(job, 'Claude sent back nothing. Ask again.');
    asking = null;
    app.claudeUsed = true;
    app.askedBudget = budget;
    app.chat = messages.concat([{ role: 'assistant', content: text }]);
    const started = startSession(
      text,
      question,
      true,
      'ask',
      res.truncated ? 'Claude ran out of room, so this answer is cut off at the end.' : '',
    );
    if (started.error !== undefined) {
      show(from);
      msgEl.textContent = 'Claude sent back nothing readable. Ask again.';
    }
  } catch (err) {
    if (asking !== job) return;
    const code = err && err.code;
    askFailed(job, claudeError(err) + (code === 'not_granted' ? ' You can still paste text.' : ''));
  }
}

/** Stop waiting for an answer and go back to where the question was asked. */
export function cancelAsk() {
  if (!asking) return show('home');
  const job = asking;
  asking = null;
  try {
    job.ctl.abort();
  } catch (e) {
    /* nothing to stop */
  }
  show(job.from);
  if (job.from === 'home') renderExample();
}
