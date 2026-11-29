/* The results screen: the headline, the trace, stretches worth a second look, what it suspected and what the
 * reader said, how to read it and every chunk. Every sentence it shows is a fixed template filled with recorded
 * or modelled values. Used by finish and by main.js on resize. */
import { app } from '../state.js';
import { $, core, esc, fmtS, inlineHTML, plural } from '../util.js';
import { legendHTML, mostRushed, renderTrace, sentenceDetail, timed } from './trace-chart.js';
import { rephrase } from '../help/rephrase.js';
import { claudeError } from '../help/ask-claude.js';
import { renderNotes } from '../notes.js';
import { renderMini } from './replay.js';
import { renderQuizIntro } from './quiz.js';

// answers of each kind (asked on suspicion, asked at random) needed before the verdict says anything
const MIN_EACH = 5;
// the gap in share of "somewhere else" between suspected and random questions that counts as a real
// difference, and the gap below which there is none
const CLEAR_GAP = 0.2;
const NO_GAP = 0.05;
// timed chunks needed before the predicted and actual times are shown
const MIN_TIMED_FOR_TIMES = 3;
// a stretch's first chunk longer than this many characters is cut at a word before SNIPPET_CHARS - 2, with "…"
const SNIPPET_CHARS = 90;
// the pace is shown rounded to this many words a minute
const WPM_ROUNDING = 5;

// whether the suspicions line up with the answers, once there are enough of each kind
function verdict(tally) {
  const sus = tally.susOff + tally.susOn;
  const calm = tally.calmOff + tally.calmOn;
  if (sus < MIN_EACH || calm < MIN_EACH)
    return 'Too few answers to mean anything yet. Around twenty of each kind starts to tell you something.';
  const diff = tally.susOff / sus - tally.calmOff / calm;
  if (diff >= CLEAR_GAP) return 'So far its suspicions line up with your answers.';
  if (diff <= NO_GAP)
    return 'So far its suspicions are no better than asking at random. For you, the signal may not be there.';
  return 'So far there is a small difference, which could still be chance.';
}

/** Draw the whole results screen from app.resultData. */
export function renderResults() {
  const { d, chunks, session, all, sessions, source, warmup } = app.resultData;
  const counted = d.on + d.off;
  let head;
  let sub;
  if (!d.ready) {
    head = 'Too short to say anything about your pace.';
    sub = `${counted} timed ${plural(counted, 'sentence', 'sentences')}. It needs at least ${warmup}.`;
  } else if (d.off === 0) {
    head = 'Your pace followed the text all the way through.';
    sub = `${counted} ${plural(counted, 'sentence', 'sentences')}, none off-rhythm.`;
  } else {
    head = `Your pace followed the text for ${d.on} of ${counted} sentences.`;
    sub =
      d.runs.length === 1
        ? `It stopped following in one stretch, ${d.runs[0].to - d.runs[0].from + 1} ${plural(d.runs[0].to - d.runs[0].from + 1, 'sentence', 'sentences')} long.`
        : `It stopped following in ${d.runs.length} stretches.`;
  }
  if (d.skipped)
    sub += ` ${d.skipped} ${plural(d.skipped, 'step was', 'steps were')} not timed (breaks, skips or code).`;
  if (d.n < chunks.length) sub += ` You stopped after sentence ${d.n} of ${chunks.length}.`;
  if (counted >= MIN_TIMED_FOR_TIMES) {
    sub += ` ${app.resultData.knownPace ? 'Predicted for you' : 'Predicted for an average reader'}: ${core.fmtClock(app.resultData.predicted)}. You took ${core.fmtClock(app.resultData.secs)}.`;
    if (app.resultData.budget) sub += ` You asked for ${core.fmtClock(app.resultData.budget)}.`;
  }
  $('res-head').textContent = head;
  $('res-sub').textContent = sub;
  $('follow-form').hidden = source !== 'ask';
  $('chat-hint').hidden = source !== 'chat';
  $('res-paper').hidden = !(source === 'paper' && app.paper);
  $('follow-msg').textContent = '';

  const trace = renderTrace($('res-trace'), d, {
    label: 'Your time per sentence against your usual time for a sentence like it.',
    onSelect: (i) => {
      $('res-detail').innerHTML = sentenceDetail(d, chunks, i, 'you');
    },
  });
  app.resTrace = trace;
  $('res-legend').innerHTML = legendHTML(d);
  if (d.runs.length) trace.select(mostRushed(d, d.runs[0]));
  else $('res-detail').innerHTML = '<p class="which">Tap a bar to read the sentence behind it.</p>';
  renderNotes();
  renderMini();
  if (!app.quiz) renderQuizIntro();

  // stretches
  let h = '<h2>Worth a second look</h2>';
  if (!d.runs.length) {
    h +=
      '<p>No stretch stood out. Either you were with the text throughout, or your lapses do not show in your timing.</p>';
  } else {
    for (const run of d.runs) {
      const len = run.to - run.from + 1;
      const where = len === 1 ? `Sentence ${run.from + 1}` : `Sentences ${run.from + 1} to ${run.to + 1}`;
      const first = chunks[run.from].text;
      const snip =
        first.length > SNIPPET_CHARS ? first.slice(0, SNIPPET_CHARS - 2).replace(/\s+\S*$/, '') + '…' : first;
      const full = chunks
        .slice(run.from, run.to + 1)
        .map((c) => (c.kind === 'block' ? esc(c.text) : inlineHTML(c.text)))
        .join(' ');
      h +=
        `<div class="stretch"><p class="where">${where}</p><p class="snip">${esc(snip)}</p><details><summary>Read ${plural(len, 'it', 'them')} again here</summary><p class="full">${full}</p></details>` +
        `<button class="seg needs-claude" type="button" data-explain="${run.from}-${run.to}">Tell me this part another way</button><p class="explain-out" hidden></p></div>`;
    }
  }
  $('res-stretches').innerHTML = h;

  // what it suspected vs what the reader said
  const asked = session.susOff + session.susOn + session.calmOff + session.calmOn;
  let said = '<h2>What it suspected and what you said</h2>';
  if (!asked && !session.self) {
    said += '<p>It did not ask this time, and you did not press “I drifted”.</p>';
  } else {
    if (asked) {
      said += `<p>It asked ${asked} ${plural(asked, 'time', 'times')}.`;
      const sus = session.susOff + session.susOn;
      const calm = session.calmOff + session.calmOn;
      if (sus)
        said += ` When it suspected a lapse, you said “somewhere else” ${session.susOff} of ${sus} ${plural(sus, 'time', 'times')}.`;
      if (calm)
        said += ` When it suspected nothing, you said “somewhere else” ${session.calmOff} of ${calm} ${plural(calm, 'time', 'times')}.`;
      said += '</p>';
    }
    if (session.self === 1)
      said += `<p>You pressed “I drifted” once. The timings ${session.selfNoticed ? 'had already moved' : 'had not moved'} by then.</p>`;
    else if (session.self)
      said += `<p>You pressed “I drifted” ${session.self} times. The timings had already moved in ${session.selfNoticed} of them.</p>`;
  }
  const tally = all || session;
  const totalAsked = tally.susOff + tally.susOn + tally.calmOff + tally.calmOn;
  if (totalAsked) {
    said +=
      `<table class="two"><caption>${sessions > 1 ? `All ${sessions} sessions in this browser` : 'This session'}</caption><thead><tr><th>It suspected</th><th class="num">You said on the text</th><th class="num">You said somewhere else</th></tr></thead><tbody>` +
      `<tr><th>a lapse</th><td class="num">${tally.susOn}</td><td class="num">${tally.susOff}</td></tr>` +
      `<tr><th>nothing</th><td class="num">${tally.calmOn}</td><td class="num">${tally.calmOff}</td></tr></tbody></table>`;
    said += `<p>${verdict(tally)}</p>`;
  }
  $('res-asked').innerHTML = said;

  // pace and what the labels mean
  let howTo =
    '<h2>How to read this</h2><p>Off-rhythm means your times stopped tracking the sentences: long ones rushed, short ones lingered over, several in a row.</p>';
  if (d.ready)
    howTo += `<p>Your pace on this text was about ${Math.round(d.wpm / WPM_ROUNDING) * WPM_ROUNDING} words a minute.</p>`;
  howTo +=
    '<p><span class="tag" style="margin-left:0">recorded</span> The seconds between your swipes or taps.</p>' +
    '<p><span class="tag" style="margin-left:0">modelled</span> How long each sentence should take you, from its length and your pace.</p>' +
    '<p><span class="tag off" style="margin-left:0">inferred</span> Which stretches were off-rhythm. Only you know whether you had drifted or were skimming on purpose.</p>';
  $('res-pace').innerHTML = howTo;

  // every sentence
  const LABEL = {
    off: 'Off-rhythm',
    on: 'Followed',
    unread: 'Not read',
    skip: 'Skipped',
    aside: 'Not timed',
    away: 'Set aside',
    pause: 'Set aside',
  };
  let rows =
    '<thead><tr><th class="num">No.</th><th>Sentence</th><th class="num">Took</th><th class="num">Usual</th><th>Reading</th></tr></thead><tbody>';
  for (let i = 0; i < d.n; i++) {
    const state = d.state[i];
    const showTime = timed(state) || state === 'pause' || state === 'away';
    rows += `<tr><td class="num">${i + 1}</td><td>${chunks[i].kind === 'block' ? '<code>' + esc(chunks[i].text) + '</code>' : inlineHTML(chunks[i].text)}</td><td class="num">${showTime && d.seconds[i] !== null ? fmtS(d.seconds[i]) : ''}</td><td class="num">${timed(state) ? fmtS(d.expected[i]) : ''}</td><td>${LABEL[state] || ''}</td></tr>`;
  }
  $('res-table').innerHTML = rows + '</tbody>';
  $('res-all').open = false;
}

/** Make "Tell me this part another way" work on the stretches. */
export function initResults() {
  // "Tell me this part another way" on a stretch in the results
  $('res-stretches').addEventListener('click', (e) => {
    const button = e.target.closest('[data-explain]');
    if (!button || !app.resultData) return;
    const [from, to] = button.dataset.explain.split('-').map(Number);
    const out = button.parentNode.querySelector('.explain-out');
    const idx = [];
    for (let j = from; j <= to; j++) idx.push(j);
    button.disabled = true;
    out.hidden = false;
    out.textContent = 'Claude is rewording it.';
    const put = (t) => {
      if (t) out.textContent = t;
    };
    rephrase(app.resultData.chunks, idx, 'stretch', put)
      .then(put)
      .catch((err) => {
        out.textContent = claudeError(err);
        button.disabled = false;
      });
  });
}
