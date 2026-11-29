/* Asking Claude from inside the page: the brief, the conversation, the time budget, whether this view reaches
 * Claude, the model tiers, errors, and asking a question whose answer is then read in the reader.
 * Used by every part that talks to Claude, and by main.js for the ask and follow-up forms. */
import { app } from '../state.js';
import { $, core } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { show } from '../views.js';
import { renderExample } from '../home.js';
import { startSession } from '../session.js';

/* ---------- asking Claude from inside the page ---------- */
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

const paceWpm = () => {
  const p = loadStore().pace;
  return p && Number.isFinite(p.mu) ? Math.round(60 / Math.exp(p.mu)) : 240;
};

// The brief, plus the time the reader has and their profile.
function readerBrief(seconds) {
  const m = loadStore();
  let b = BRIEF;
  if (seconds)
    b += `\n- The reader has ${seconds} seconds and reads about ${paceWpm()} words a minute. Write close to ${core.wordBudget(seconds, paceWpm())} words and stop there, even if more could be said.`;
  if (m.useProfile !== false && m.profile && m.profile.text)
    b += '\n\nAbout this reader, written from their own reading notes. Write to fit it:\n' + m.profile.text;
  return b;
}

// What the last reading showed: what the reader marked, and what may not have landed.
function focusBlock() {
  const r = app.resultData;
  if (!r) return '';
  const text = (i) => '"' + r.chunks[i].text.slice(0, 200) + '"';
  const parts = [];
  if (r.notes.length)
    parts.push(
      '- marked these sentences as the ones that mattered: ' +
        r.notes
          .slice(0, 8)
          .map((n) => text(n.si))
          .join('; '),
    );
  const rushed = [];
  for (const run of r.d.runs) for (let i = run.from; i <= run.to && rushed.length < 4; i++) rushed.push(i);
  if (rushed.length)
    parts.push(
      '- went through these without their usual attention, so they may not have landed: ' + rushed.map(text).join('; '),
    );
  if (r.rephrased.length) parts.push('- asked for simpler wording of: ' + r.rephrased.slice(0, 4).map(text).join('; '));
  if (r.figured.length) parts.push('- asked for a diagram of: ' + r.figured.slice(0, 4).map(text).join('; '));
  if (r.shortened) parts.push('- asked for the whole text at half the length, and read that version');
  const missed = app.quiz
    ? app.quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => it.ci)
    : [];
  if (missed.length) parts.push('- got a check question wrong about: ' + missed.map(text).join('; '));
  if (!parts.length) return '';
  const todo =
    (r.notes.length ? 'Build on what they marked. ' : '') +
    (parts.length > (r.notes.length ? 1 : 0)
      ? 'Briefly cover again what did not land, in other words, before going on. '
      : '');
  return '\n\n(Reading your last answer, the reader:\n' + parts.join('\n') + '\n' + todo + 'Do not mention this note.)';
}

export function sampleFn() {
  try {
    if (window.claude && typeof window.claude.use === 'function')
      return Promise.resolve(window.claude.use('sample')).catch(() => null);
  } catch (e) {
    /* fall through */
  }
  return Promise.resolve(null);
}

export function initAskClaude() {
  sampleFn().then((s) => {
    app.claudeOK = !!s;
    document.documentElement.classList.toggle('has-claude', app.claudeOK);
  });
}

export function claudeError(err) {
  const code = err && err.code;
  if (code === 'unavailable') return 'This view cannot reach Claude.';
  if (code === 'not_granted') return 'Asking Claude was not allowed for this page.';
  if (code === 'rate_limited') return 'Claude is busy right now. Wait a minute, then try again.';
  return 'Could not get an answer' + (err && err.message ? ': ' + err.message : '.');
}

// Ask Claude to say sentences idx[0]..idx[last] of `chunks` another way. onText receives the text as it grows.
// The ways a passage can be reworked. tier: which class of model the page asks for when you have not chosen one.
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
export const tierFor = (what, fallback) => {
  const t = (loadStore().tiers || {})[what];
  return TIERS.some((x) => x[0] === t) ? t : fallback;
};
export const setTier = (what, t) => {
  const st = loadStore();
  st.tiers = Object.assign({}, st.tiers, { [what]: t });
  saveStore(st);
};
export const TIER_WORD = { quick: 'fast', default: 'standard', complex: 'most capable' };
const TIER_NEXT = { quick: 'default', default: 'complex', complex: 'quick' };
// One plain line says where the request goes. "Change" steps through the three, for the rare time it matters.
export const tierRowHTML = (now) =>
  `<p class="opt-note" id="model-line">Goes to Claude's <b>${TIER_WORD[now]}</b> model. <button class="seg small" type="button" data-tier="${TIER_NEXT[now]}" aria-label="Change the model: now ${TIER_WORD[now]}">Change</button></p>`;
// The name of the model that answered, when the platform reports it.
export const modelOf = (res) => {
  const m = res && res.modelApplied;
  const name = typeof m === 'string' ? m : m && typeof m === 'object' ? m.model || m.name || m.id : '';
  return typeof name === 'string' ? name.slice(0, 60) : '';
};

function askFailed(job, text) {
  asking = null;
  show(job.from);
  if (job.from === 'home') renderExample();
  job.msg.textContent = text;
}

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
    const r = startSession(
      text,
      question,
      true,
      'ask',
      res.truncated ? 'Claude ran out of room, so this answer is cut off at the end.' : '',
    );
    if (r.error !== undefined) {
      show(from);
      msgEl.textContent = 'Claude sent back nothing readable. Ask again.';
    }
  } catch (err) {
    if (asking !== job) return;
    const code = err && err.code;
    askFailed(job, claudeError(err) + (code === 'not_granted' ? ' You can still paste text.' : ''));
  }
}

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
