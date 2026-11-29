/* Did it stick: three questions written by Claude, at least one from a flagged stretch when there is one,
 * and how you did on flagged and followed sentences. Used by the results. */
import { app } from '../state.js';
import { $, core, esc, inlineHTML } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { claudeError, sampleFn } from '../help/ask-claude.js';
import { addTally } from './finish.js';
import { pushLast } from '../chat-bridge.js';

/* ---------- did it stick: three questions, at least one from a flagged stretch when there is one ---------- */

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

async function startQuiz(targets) {
  const { d, chunks } = app.resultData;
  const mine = app.resultData;
  $('quiz-start').disabled = true;
  $('quiz-msg').textContent = 'Claude is writing the questions.';
  const fail = (t) => {
    if (app.resultData === mine && $('quiz-start')) {
      $('quiz-msg').textContent = t;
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
      const t = Number.isInteger(q.target) && q.target >= 1 && q.target <= targets.length ? q.target - 1 : k;
      if (t >= targets.length) return;
      const order = [0, 1, 2];
      for (let a = 2; a > 0; a--) {
        const b = Math.floor(rng() * (a + 1));
        const tmp = order[a];
        order[a] = order[b];
        order[b] = tmp;
      }
      items.push({
        ci: targets[t],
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

function renderQuizQuestion() {
  const { d, chunks } = app.resultData;
  const it = app.quiz.items[app.quiz.at];
  let h = `<h2>Did it stick?</h2><p class="which note">Question ${app.quiz.at + 1} of ${app.quiz.items.length}</p><p class="q">${esc(it.question)}</p><div class="opts">`;
  it.options.forEach((o, k) => {
    const cls = it.given === null ? '' : k === it.answer ? ' right' : k === it.given ? ' wrong' : '';
    const mark = it.given === null ? '' : k === it.answer ? ' (correct)' : k === it.given ? ' (your answer)' : '';
    h += `<button class="btn opt${cls}" type="button" data-k="${k}"${it.given === null ? '' : ' disabled'}>${esc(o)}${mark}</button>`;
  });
  h += '</div>';
  if (it.given !== null) {
    const off = d.state[it.ci] === 'off';
    h += `<div class="quiz-fb${off ? ' off' : ''}"><p>${it.given === it.answer ? 'Right.' : 'Not this time.'} This came from sentence ${it.ci + 1}, which ${off ? 'was flagged off-rhythm' : 'you followed'}. <span class="tag${off ? ' off' : ''}">inferred</span></p><blockquote>${inlineHTML(chunks[it.ci].text)}</blockquote></div>`;
    h += `<div class="actions"><button class="btn ghost" id="quiz-next" type="button">${app.quiz.at === app.quiz.items.length - 1 ? 'See the result' : 'Next question'}</button></div>`;
  }
  $('res-quiz').innerHTML = h;
  for (const b of $('res-quiz').querySelectorAll('.opt')) {
    b.addEventListener('click', () => {
      if (it.given === null) {
        it.given = Number(b.dataset.k);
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

function renderQuizEnd() {
  const { d } = app.resultData;
  const s = { onRight: 0, onTotal: 0, offRight: 0, offTotal: 0 };
  for (const it of app.quiz.items) {
    const off = d.state[it.ci] === 'off';
    s[off ? 'offTotal' : 'onTotal']++;
    if (it.given === it.answer) s[off ? 'offRight' : 'onRight']++;
  }
  const store = loadStore();
  store.quiz = addTally(store.quiz, s);
  saveStore(store);
  pushLast();
  const t = store.quiz;
  let h = '<h2>Did it stick?</h2>';
  h += `<p>Sentences you followed: ${s.onRight} of ${s.onTotal} right.${s.offTotal ? ` Sentences flagged off-rhythm: ${s.offRight} of ${s.offTotal} right.` : ''}</p>`;
  if (t.onTotal + t.offTotal > s.onTotal + s.offTotal) {
    h += `<p>All checks in this browser: followed ${t.onRight} of ${t.onTotal}${t.offTotal ? `, flagged ${t.offRight} of ${t.offTotal}` : ''}.</p>`;
  }
  let read;
  if (t.onTotal < 5 || t.offTotal < 5)
    read = 'Too few questions yet to say whether the flags mean anything for you. It needs at least five of each kind.';
  else {
    const diff = t.onRight / t.onTotal - t.offRight / t.offTotal;
    read =
      diff >= 0.2
        ? 'So far you miss more from the stretches it flags. For you, the flags mean something.'
        : diff <= 0.05
          ? 'So far you do just as well on flagged stretches. For you, the flags may not mean much.'
          : 'So far there is a small difference, which could still be chance.';
  }
  $('res-quiz').innerHTML = h + `<p>${read}</p>`;
}
