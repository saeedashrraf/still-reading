/* Another wording from Claude: the prompts for Simpler, Explain and Rewrite, sending them, and the sheets that
 * show the request and the answer. From Help the reader sees and may edit the request before it is sent; from
 * the probe and the results it is sent at once. Used by Help, the probe and the results' stretches. */
import { app } from '../state.js';
import { $, clamp, esc } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { openSheet } from '../probes.js';
import { ASK, TIER_WORD, claudeError, modelOf, sampleFn, setTier, tierFor, tierRowHTML } from './ask-claude.js';

// chunks before the passage sent with it, so Claude knows what it refers to
const CONTEXT_CHUNKS = 3;
// a Simpler answer for a paragraph may have one sentence more than the passage, within these bounds
const SIMPLER_MIN_SENTENCES = 2;
const SIMPLER_MAX_SENTENCES = 6;

/**
 * Open a sheet that sends a request at once and shows the answer as it arrives.
 * @param {number[]} idx the chunks to rework, in order
 * @param {string} scope 'explain' to explain them, anything else ('stretch', say) to say them more simply
 * @param {() => void} after what Back to the text does
 */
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

/**
 * Open the Simpler, Explain or Rewrite sheet: choose the paragraph or the one sentence, see the request and the
 * model it goes to, change either if you like, then send. Nothing is sent until the reader presses Send.
 * @param {number} at the current chunk
 * @param {number[]} para the chunks of its paragraph
 * @param {'simpler'|'explain'|'rewrite'} kind0 the choice the sheet opens on
 * @param {() => void} after what Back to the text does
 */
export function openAsk(at, para, kind0, after) {
  const ctl = new AbortController();
  const many = para.length > 1;
  // the sheet's choices, the request, the answers so far (by tier and request) and which send is the latest
  const sheet = {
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
  const idxNow = () => (sheet.scope === 'paragraph' ? para : [at]);
  const tierNow = () => tierFor(sheet.kind, ASK[sheet.kind].tier);
  const seg = (attr, id, label, on) =>
    `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
  const paintOpts = () => {
    let h = '';
    if (many)
      h += `<div class="row" role="group" aria-label="What to rework">${seg('scope', 'paragraph', 'The paragraph', sheet.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', sheet.scope === 'sentence')}</div>`;
    h += `<div class="row" role="group" aria-label="What to do with it">${Object.keys(ASK)
      .map((k) => seg('ask', k, ASK[k].label, sheet.kind === k))
      .join('')}</div>`;
    h += tierRowHTML(tierNow());
    $('sheet-opts').innerHTML = h;
    $('sheet-opts').hidden = false;
  };
  const fresh = () => {
    sheet.prompt = helpPrompt(sheet.kind, app.session.chunks, idxNow(), sheet.scope);
  };
  const compose = (note) => {
    sheet.run++;
    $('sheet-title').textContent =
      ASK[sheet.kind].label + ': ' + (sheet.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
    $('sheet-body').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-fig').innerHTML = '';
    paintOpts();
    $('sheet-prompt').innerHTML =
      `<p class="msg" id="ask-msg" role="status">${esc(note || '')}</p>` +
      '<label for="ask-prompt">This is what will be sent to Claude. You can change it.</label>' +
      '<textarea id="ask-prompt" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn cta" type="button" id="ask-send">Send to Claude</button><button class="btn ghost" type="button" id="ask-reset">Reset the prompt</button></div>';
    $('ask-prompt').value = sheet.prompt;
    $('sheet-prompt').hidden = false;
  };
  const showAnswer = (answer, streaming) => {
    $('sheet-prompt').hidden = true;
    $('sheet-title').textContent = ASK[sheet.kind].title;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.add('reading');
    $('sheet-body').textContent = answer.text;
    if (streaming) return;
    $('sheet-fig').innerHTML =
      `<div class="zoombar"><button type="button" id="ask-edit">Edit the prompt</button><span id="ask-model">${answer.model ? 'Answered by ' + esc(answer.model) + '.' : "Sent to Claude's " + esc(TIER_WORD[answer.tier]) + ' model. This view did not report its name.'}</span></div>`;
    $('sheet-fig').hidden = false;
  };
  const send = () => {
    const text = $('ask-prompt').value.trim();
    if (!text) {
      $('ask-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
      return;
    }
    sheet.prompt = text;
    const tier = tierNow();
    const key = tier + '\n' + text;
    // the same request, to the same class of model, was already answered here
    if (sheet.done.has(key)) return showAnswer(sheet.done.get(key));
    const mine = ++sheet.run;
    $('sheet-prompt').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-title').textContent = ASK[sheet.kind].title;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.remove('reading');
    $('sheet-body').textContent = ASK[sheet.kind].wait;
    app.session.rephrased.add(at);
    app.session.events.push({ type: sheet.kind === 'simpler' ? 'rephrase' : sheet.kind, at, n: idxNow().length });
    askText(
      text,
      tier,
      (t) => {
        if (live() && mine === sheet.run && t) showAnswer({ text: t }, true);
      },
      ctl.signal,
    )
      .then((answer) => {
        if (!live()) return;
        answer.tier = tier;
        if (answer.text) sheet.done.set(key, answer);
        if (mine !== sheet.run) return;
        if (!answer.text) return compose('Claude sent back nothing. Change the prompt or the model and send again.');
        showAnswer(answer);
      })
      .catch((err) => {
        if (live() && mine === sheet.run) compose(claudeError(err) + ' Change the prompt or the model and send again.');
      });
  };
  $('sheet-opts').onclick = (e) => {
    const choice = e.target.closest('.seg');
    if (!choice || !live()) return;
    if (choice.dataset.tier) {
      setTier(sheet.kind, choice.dataset.tier);
      return paintOpts(); // the prompt stays as you left it
    }
    if (choice.dataset.scope) {
      sheet.scope = choice.dataset.scope;
      loadStore().helpScope = sheet.scope;
      saveStore();
    } else sheet.kind = choice.dataset.ask;
    fresh(); // a new choice writes the prompt again
    compose();
  };
  $('sheet-prompt').onclick = (e) => {
    if (!live()) return;
    if (e.target.id === 'ask-send') send();
    else if (e.target.id === 'ask-reset') {
      fresh();
      $('ask-prompt').value = sheet.prompt;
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
    .slice(Math.max(0, from - CONTEXT_CHUNKS), from)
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
              : '- At most ' + clamp(idx.length + 1, SIMPLER_MIN_SENTENCES, SIMPLER_MAX_SENTENCES) + ' sentences.',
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
// Send a request for text. Resolves to { text, model }; onText receives the text as it grows.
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
/**
 * Rework chunks with no request shown first, as for the stretch the reader drifted through.
 * @param {object[]} chunks the session's chunks
 * @param {number[]} idx the chunks to rework, in order
 * @param {string} scope 'explain' to explain them; anything else asks for Simpler
 * @param {(text: string) => void} onText receives the answer as it grows
 * @param {AbortSignal} signal stops the request
 * @returns {Promise<string>} the answer
 */
export async function rephrase(chunks, idx, scope, onText, signal) {
  const kind = scope === 'explain' ? 'explain' : 'simpler';
  return (await askText(helpPrompt(kind, chunks, idx, scope), ASK[kind].tier, onText, signal)).text;
}
