/* Another wording from Claude: the prompts for Simpler, Explain and Rewrite, sending them, and the sheets that
 * show the request and the answer. Used by the Help menu, the drift question and the results' stretches. */
import { app } from '../state.js';
import { $, clamp, esc } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { openSheet } from '../probes.js';
import { ASK, TIER_WORD, claudeError, modelOf, sampleFn, setTier, tierFor, tierRowHTML } from './ask-claude.js';

export function openExplain(idx, scope, after) {
  const ctl = new AbortController();
  app.session.sheet = { type: 'explain' };
  openSheet(
    scope === 'explain' ? 'What this is saying' : 'Another way to say it',
    scope === 'explain' ? 'Claude is explaining it.' : 'Claude is rewording it.',
    [
      {
        id: 'ex-close',
        label: 'Back to the text',
        primary: true,
        run: () => {
          ctl.abort();
          after();
        },
      },
    ],
  );
  const live = () => app.session && app.session.sheet && app.session.sheet.type === 'explain' && !ctl.signal.aborted;
  const put = (t) => {
    if (live() && t) {
      $('sheet-body').classList.add('reading');
      $('sheet-body').textContent = t;
    }
  };
  rephrase(app.session.chunks, idx, scope, put, ctl.signal)
    .then(put)
    .catch((err) => {
      if (!live()) return;
      $('sheet-body').classList.remove('reading');
      $('sheet-body').textContent = claudeError(err);
    });
}

// Simpler, Explain, Rewrite: choose the paragraph or the one sentence, see the request and the model it goes to,
// change either if you like, then send. Nothing is sent until you press Send.
export function openAsk(at, para, kind0, after) {
  const ctl = new AbortController();
  const many = para.length > 1;
  const A = {
    scope: many && loadStore().helpScope !== 'sentence' ? 'paragraph' : 'sentence',
    kind: kind0,
    prompt: '',
    run: 0,
    done: new Map(),
  };
  app.session.sheet = { type: 'ask' };
  openSheet('', '', [
    {
      id: 'ex-close',
      label: 'Back to the text',
      run: () => {
        ctl.abort();
        after();
      },
    },
  ]);
  const live = () => app.session && app.session.sheet && app.session.sheet.type === 'ask' && !ctl.signal.aborted;
  const idxNow = () => (A.scope === 'paragraph' ? para : [at]);
  const tierNow = () => tierFor(A.kind, ASK[A.kind].tier);
  const seg = (attr, id, label, on) =>
    `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
  const paintOpts = () => {
    let h = '';
    if (many)
      h += `<div class="row" role="group" aria-label="What to rework">${seg('scope', 'paragraph', 'The paragraph', A.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', A.scope === 'sentence')}</div>`;
    h += `<div class="row" role="group" aria-label="What to do with it">${Object.keys(ASK)
      .map((k) => seg('ask', k, ASK[k].label, A.kind === k))
      .join('')}</div>`;
    h += tierRowHTML(tierNow());
    $('sheet-opts').innerHTML = h;
    $('sheet-opts').hidden = false;
  };
  const fresh = () => {
    A.prompt = helpPrompt(A.kind, app.session.chunks, idxNow(), A.scope);
  };
  const compose = (note) => {
    A.run++;
    $('sheet-title').textContent =
      ASK[A.kind].label + ': ' + (A.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
    $('sheet-body').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-fig').innerHTML = '';
    paintOpts();
    $('sheet-prompt').innerHTML =
      `<p class="msg" id="ask-msg" role="status">${esc(note || '')}</p>` +
      '<label for="ask-prompt">This is what will be sent to Claude. You can change it.</label>' +
      '<textarea id="ask-prompt" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn cta" type="button" id="ask-send">Send to Claude</button><button class="btn ghost" type="button" id="ask-reset">Reset the prompt</button></div>';
    $('ask-prompt').value = A.prompt;
    $('sheet-prompt').hidden = false;
  };
  const showAnswer = (r, streaming) => {
    $('sheet-prompt').hidden = true;
    $('sheet-title').textContent = ASK[A.kind].title;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.add('reading');
    $('sheet-body').textContent = r.text;
    if (streaming) return;
    $('sheet-fig').innerHTML =
      `<div class="zoombar"><button type="button" id="ask-edit">Edit the prompt</button><span id="ask-model">${r.model ? 'Answered by ' + esc(r.model) + '.' : "Sent to Claude's " + esc(TIER_WORD[r.tier]) + ' model. This view did not report its name.'}</span></div>`;
    $('sheet-fig').hidden = false;
  };
  const send = () => {
    const text = $('ask-prompt').value.trim();
    if (!text) {
      $('ask-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
      return;
    }
    A.prompt = text;
    const tier = tierNow();
    const key = tier + '\n' + text;
    if (A.done.has(key)) return showAnswer(A.done.get(key)); // the same request, to the same class of model, was already answered here
    const mine = ++A.run;
    $('sheet-prompt').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-title').textContent = ASK[A.kind].title;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.remove('reading');
    $('sheet-body').textContent = ASK[A.kind].wait;
    app.session.rephrased.add(at);
    app.session.events.push({ type: A.kind === 'simpler' ? 'rephrase' : A.kind, at, n: idxNow().length });
    askText(
      text,
      tier,
      (t) => {
        if (live() && mine === A.run && t) showAnswer({ text: t }, true);
      },
      ctl.signal,
    )
      .then((r) => {
        if (!live()) return;
        r.tier = tier;
        if (r.text) A.done.set(key, r);
        if (mine !== A.run) return;
        if (!r.text) return compose('Claude sent back nothing. Change the prompt or the model and send again.');
        showAnswer(r);
      })
      .catch((err) => {
        if (live() && mine === A.run) compose(claudeError(err) + ' Change the prompt or the model and send again.');
      });
  };
  $('sheet-opts').onclick = (e) => {
    const b = e.target.closest('.seg');
    if (!b || !live()) return;
    if (b.dataset.tier) {
      setTier(A.kind, b.dataset.tier);
      return paintOpts();
    } // the prompt stays as you left it
    if (b.dataset.scope) {
      A.scope = b.dataset.scope;
      loadStore().helpScope = A.scope;
      saveStore();
    } else A.kind = b.dataset.ask;
    fresh(); // a new choice writes the prompt again
    compose();
  };
  $('sheet-prompt').onclick = (e) => {
    if (!live()) return;
    if (e.target.id === 'ask-send') send();
    else if (e.target.id === 'ask-reset') {
      fresh();
      $('ask-prompt').value = A.prompt;
      $('ask-msg').textContent = '';
    }
  };
  $('sheet-fig').onclick = (e) => {
    if (live() && e.target.id === 'ask-edit') compose();
  };
  fresh();
  compose();
}

// The whole request for a reworking, as plain text: what the reader sees, can edit, and what is sent.
// kind: 'simpler' | 'explain' | 'rewrite'. scope 'sentence' asks for the shortest answer.
function helpPrompt(kind, chunks, idx, scope) {
  const from = idx[0];
  const to = idx[idx.length - 1];
  const before = chunks
    .slice(Math.max(0, from - 3), from)
    .map((c) => c.text)
    .join(' ');
  const passage = chunks
    .slice(from, to + 1)
    .map((c) => c.text)
    .join(' ');
  const head =
    kind === 'explain'
      ? [
          'A reader does not follow the passage below. Explain what it is saying.',
          '- Start with its point in one plain sentence.',
          '- Then explain the terms or the steps a newcomer would trip over, using what the surrounding text gives you.',
          '- One short everyday example is welcome. Do not add claims the text does not make. If the passage itself is unclear, say so.',
          scope === 'sentence'
            ? '- Two to four short sentences. Plain text only: no lists, no bold, no preamble.'
            : '- Three to six short sentences. Plain text only: no lists, no bold, no preamble.',
        ]
      : kind === 'rewrite'
        ? [
            'Rewrite the passage below so that it reads clearly. Keep it at the same level: do not simplify the ideas or the terms.',
            '- Keep every fact, number, name and technical term. Add nothing that is not in the passage.',
            '- Untangle long sentences, put the main point first, and cut words that carry nothing.',
            '- About the same length as the original, or shorter.',
            '- Plain text only: no lists, no bold, no preamble. Output only the rewritten passage.',
          ]
        : [
            'A reader lost the thread on the passage below. Say it another way so that it is easier to take in.',
            '- Plainer words and shorter sentences than the original.',
            '- Keep every fact and number. Add nothing that is not in the passage, except one everyday comparison if it truly helps.',
            scope === 'sentence'
              ? '- At most two sentences.'
              : '- At most ' + clamp(idx.length + 1, 2, 6) + ' sentences.',
            '- Plain text only: no lists, no bold, no preamble. Output only the rewording.',
          ];
  return head
    .concat([
      '',
      'What came just before, for context only:',
      before || '(this is the start of the text)',
      '',
      kind === 'explain' ? 'Passage to explain:' : kind === 'rewrite' ? 'Passage to rewrite:' : 'Passage to reword:',
      passage,
    ])
    .join('\n');
}
// Send a request for text. Resolves to { text, model }.
async function askText(prompt, tier, onText, signal) {
  const sample = await sampleFn();
  if (!sample) throw { code: 'unavailable' };
  const res = await sample(prompt, {
    modelTier: tier,
    signal,
    onText: (ev) => {
      if (ev && typeof ev.text === 'string') onText(ev.text);
    },
  });
  app.claudeUsed = true;
  return { text: res && typeof res.text === 'string' ? res.text.trim() : '', model: modelOf(res) };
}
// Used where there is no prompt to show: the stretch you drifted through, reworded in one go.
export async function rephrase(chunks, idx, scope, onText, signal) {
  const kind = scope === 'explain' ? 'explain' : 'simpler';
  return (await askText(helpPrompt(kind, chunks, idx, scope), ASK[kind].tier, onText, signal)).text;
}
