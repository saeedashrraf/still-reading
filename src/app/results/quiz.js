/* Did it stick: three questions written by Claude, at least one from a flagged stretch when there is one,
 * and how the reader did on flagged and followed chunks. The flags are set before the questions are asked, so
 * the answers test them. Used by the results. */
import { app } from '../state.js';
import { $, core, esc, inlineHTML } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { claudeError, sampleFn } from '../help/ask-claude.js';
import { addTally } from './finish.js';
import { pushLast } from '../chat-bridge.js';

// questions of each kind (followed, flagged) needed in all before the results say what the flags mean
const MIN_EACH = 5;
// the gap in share right between followed and flagged chunks that counts as a real difference, and the gap
// below which there is none
const CLEAR_GAP = 0.2;
const NO_GAP = 0.05;

/** Offer the check questions on the results screen, when the text has enough to ask about. */
export function renderQuizIntro() {
  const { d, chunks } = app.resultData;
  const targets = core.pickQuizTargets(d.state, d.runs, chunks, d.n);
  app.quiz = null;
  if (targets.length < 2) {
    $('res-quiz').innerHTML = '';
    return;
  }
  const flagged = targets.filter((i) => d.state[i] === 'off').length;
  $('res-quiz').innerHTML =
    '<h2>Did it stick?</h2>' +
    `<p>${targets.length} quick questions, written by Claude from sentences you just read${flagged ? `, ${flagged} of them from a stretch flagged off-rhythm` : ''}. The flags were set before you answer.</p>` +
    '<p class="msg" id="quiz-msg" role="status"></p>' +
    '<div class="actions"><button class="btn ghost" id="quiz-start" type="button">Check what stuck</button></div>';
  $('quiz-start').addEventListener('click', () => startQuiz(targets));
}

// ask Claude for one question per target chunk, keep the well-formed ones, and shuffle each one's options
async function startQuiz(targets) {
  const { d, chunks } = app.resultData;
  const mine = app.resultData;
  $('quiz-start').disabled = true;
  $('quiz-msg').textContent = 'Claude is writing the questions.';
  const fail = (message) => {
    if (app.resultData === mine && $('quiz-start')) {
      $('quiz-msg').textContent = message;
      $('quiz-start').disabled = false;
    }
  };
  const sample = await sampleFn();
  if (!sample) return fail(claudeError({ code: 'unavailable' }));
  const prompt = [
    `Below is a text someone has just read, followed by ${targets.length} numbered target sentences taken from it.`,
    'For each target, write one multiple-choice question that tests whether the reader took in what that sentence says.',
    '- It must be answerable from the target sentence alone, and not from general knowledge or from other parts of the text.',
    '- Ask about the content. Do not quote the sentence.',
    '- Three options: one correct, two wrong but plausible. Each under 12 words, alike in length and form.',
    '- Reply with JSON only: an array with one object per target, in order, shaped like',
    '  [{"target":1,"question":"...","options":["...","...","..."],"answer":0}] where answer is the index of the correct option.',
    '',
    'TEXT:',
    chunks
      .slice(0, d.n)
      .filter((c) => c.kind !== 'block')
      .map((c) => c.text)
      .join(' '),
    '',
    'TARGETS:',
    targets.map((ci, k) => `${k + 1}. ${chunks[ci].text}`).join('\n'),
  ].join('\n');
  let items = [];
  try {
    const res = await sample(prompt, { modelTier: 'default' });
    app.claudeUsed = true;
    const m = res && typeof res.text === 'string' ? res.text.match(/\[[\s\S]*\]/) : null;
    const arr = m ? JSON.parse(m[0]) : [];
    const rng = core.mulberry32(core.hashString(chunks[targets[0]].text));
    arr.forEach((q, k) => {
      if (!q || typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 3) return;
      if (!q.options.every((o) => typeof o === 'string' && o.trim()) || ![0, 1, 2].includes(q.answer)) return;
      const target = Number.isInteger(q.target) && q.target >= 1 && q.target <= targets.length ? q.target - 1 : k;
      if (target >= targets.length) return;
      const order = [0, 1, 2];
      for (let a = 2; a > 0; a--) {
        const b = Math.floor(rng() * (a + 1));
        const tmp = order[a];
        order[a] = order[b];
        order[b] = tmp;
      }
      items.push({
        ci: targets[target],
        question: q.question.trim(),
        options: order.map((o) => q.options[o].trim()),
        answer: order.indexOf(q.answer),
        given: null,
      });
    });
  } catch (err) {
    return fail(err && err.code ? claudeError(err) : 'The questions came back unreadable. Try again.');
  }
  if (app.resultData !== mine) return;
  if (items.length < 2) return fail('The questions came back unreadable. Try again.');
  app.quiz = { items, at: 0 };
  renderQuizQuestion();
}

// the question being asked, or answered with its feedback
function renderQuizQuestion() {
  const { d, chunks } = app.resultData;
  const item = app.quiz.items[app.quiz.at];
  let h = `<h2>Did it stick?</h2><p class="which note">Question ${app.quiz.at + 1} of ${app.quiz.items.length}</p><p class="q">${esc(item.question)}</p><div class="opts">`;
  item.options.forEach((o, k) => {
    const cls = item.given === null ? '' : k === item.answer ? ' right' : k === item.given ? ' wrong' : '';
    const mark = item.given === null ? '' : k === item.answer ? ' (correct)' : k === item.given ? ' (your answer)' : '';
    h += `<button class="btn opt${cls}" type="button" data-k="${k}"${item.given === null ? '' : ' disabled'}>${esc(o)}${mark}</button>`;
  });
  h += '</div>';
  if (item.given !== null) {
    const off = d.state[item.ci] === 'off';
    h += `<div class="quiz-fb${off ? ' off' : ''}"><p>${item.given === item.answer ? 'Right.' : 'Not this time.'} This came from sentence ${item.ci + 1}, which ${off ? 'was flagged off-rhythm' : 'you followed'}. <span class="tag${off ? ' off' : ''}">inferred</span></p><blockquote>${inlineHTML(chunks[item.ci].text)}</blockquote></div>`;
    h += `<div class="actions"><button class="btn ghost" id="quiz-next" type="button">${app.quiz.at === app.quiz.items.length - 1 ? 'See the result' : 'Next question'}</button></div>`;
  }
  $('res-quiz').innerHTML = h;
  for (const option of $('res-quiz').querySelectorAll('.opt')) {
    option.addEventListener('click', () => {
      if (item.given === null) {
        item.given = Number(option.dataset.k);
        renderQuizQuestion();
      }
    });
  }
  if ($('quiz-next'))
    $('quiz-next').addEventListener('click', () => {
      if (app.quiz.at === app.quiz.items.length - 1) renderQuizEnd();
      else {
        app.quiz.at++;
        renderQuizQuestion();
      }
    });
}

// the score on followed and flagged chunks, this time and in all, and what it says about the flags
function renderQuizEnd() {
  const { d } = app.resultData;
  const now = { onRight: 0, onTotal: 0, offRight: 0, offTotal: 0 };
  for (const item of app.quiz.items) {
    const off = d.state[item.ci] === 'off';
    now[off ? 'offTotal' : 'onTotal']++;
    if (item.given === item.answer) now[off ? 'offRight' : 'onRight']++;
  }
  const store = loadStore();
  store.quiz = addTally(store.quiz, now);
  saveStore(store);
  pushLast();
  const all = store.quiz;
  let h = '<h2>Did it stick?</h2>';
  h += `<p>Sentences you followed: ${now.onRight} of ${now.onTotal} right.${now.offTotal ? ` Sentences flagged off-rhythm: ${now.offRight} of ${now.offTotal} right.` : ''}</p>`;
  if (all.onTotal + all.offTotal > now.onTotal + now.offTotal) {
    h += `<p>All checks in this browser: followed ${all.onRight} of ${all.onTotal}${all.offTotal ? `, flagged ${all.offRight} of ${all.offTotal}` : ''}.</p>`;
  }
  let read;
  if (all.onTotal < MIN_EACH || all.offTotal < MIN_EACH)
    read = 'Too few questions yet to say whether the flags mean anything for you. It needs at least five of each kind.';
  else {
    const diff = all.onRight / all.onTotal - all.offRight / all.offTotal;
    read =
      diff >= CLEAR_GAP
        ? 'So far you miss more from the stretches it flags. For you, the flags mean something.'
        : diff <= NO_GAP
          ? 'So far you do just as well on flagged stretches. For you, the flags may not mean much.'
          : 'So far there is a small difference, which could still be chance.';
  }
  $('res-quiz').innerHTML = h + `<p>${read}</p>`;
}
