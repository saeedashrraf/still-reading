/* A figure of a sentence or a paragraph, described by Claude and drawn here: asking for it, drawing it, and
 * the Draw sheet with its kinds, prompt and zoom. Used by the Help menu. */
import { app } from '../state.js';
import { $, core, esc } from '../util.js';
import { openSheet } from '../probes.js';
import { attachZoom } from './zoom.js';
import { drawDiagram } from './diagram.js';
import { FIG_KINDS, figurePrompt } from './figure-kinds.js';
import { claudeError, modelOf, sampleFn, setTier, tierFor, tierRowHTML } from './ask-claude.js';

/* ---------- a figure of a sentence or a paragraph, described by Claude and drawn here ---------- */
const figNum = (v) =>
  Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100);
function figureHTML(f, scope) {
  const item = (x) => `<li><b>${esc(x.label)}</b>${x.note ? `<span>${esc(x.note)}</span>` : ''}</li>`;
  let h = '<figure class="fig">';
  if (f.kind === 'flow') h += `<ol class="fig-flow">${f.items.map(item).join('')}</ol>`;
  else if (f.kind === 'parts')
    h += `<div class="fig-whole">${esc(f.whole)}</div><ul class="fig-parts">${f.items.map(item).join('')}</ul>`;
  else if (f.kind === 'table')
    h += `<div class="fig-table"><table><thead><tr>${f.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${f.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  else if (f.kind === 'bars') {
    const max = Math.max(...f.items.map((x) => x.value));
    h += `<div class="fig-bars">${f.items.map((x) => `<span>${esc(x.label)}</span><span class="track"><span class="bar" style="display:block;width:${((100 * x.value) / max).toFixed(1)}%"></span></span><span class="val">${esc(figNum(x.value))}${f.unit ? (/^[%°]/.test(f.unit) ? '' : ' ') + esc(f.unit) : ''}</span>`).join('')}</div>`;
  } else if (f.kind === 'diagram') h += `<div class="fig-diagram">${f.svg}</div>`;
  else
    h += `<div class="fig-compare">${f.sides.map((sd) => `<div class="fig-side"><h3>${esc(sd.title)}</h3><ul>${sd.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  return h + '</figure>';
}
async function figureSpec(prompt, signal, retry, tier) {
  const sample = await sampleFn();
  if (!sample) throw { code: 'unavailable' };
  const text = retry
    ? prompt +
      '\n\nYour last reply was a Mermaid diagram that could not be drawn (' +
      String(retry).slice(0, 200) +
      '). Send it again in correct Mermaid, or choose a simpler form.'
    : prompt;
  const res = await sample(text, { modelTier: tier || 'default', signal });
  app.claudeUsed = true;
  const f = core.parseFigure(res && typeof res.text === 'string' ? res.text : '');
  if (f) f.model = modelOf(res);
  return f;
}
// A figure ready to show. A diagram that will not draw is asked for once more, with the reason.
async function figureReady(prompt, signal, tier) {
  let f = await figureSpec(prompt, signal, null, tier);
  for (let tries = 0; f && f.kind === 'diagram'; tries++) {
    try {
      f.svg = await drawDiagram(f.code);
      return f;
    } catch (err) {
      if (tries >= 1 || signal.aborted) throw { message: 'the diagram Claude described could not be drawn' };
      f = await figureSpec(prompt, signal, (err && err.message) || 'syntax error', tier);
    }
  }
  return f;
}

// Draw: choose what to draw and in which form, see the request and change it if you like, then send it.
// It starts on the whole paragraph (the sentence, when it stands alone) and on "Best fit". Nothing is sent until you press Send.
export function openFigure(at, para, after) {
  const ctl = new AbortController();
  const F = {
    scope: para.length > 1 ? 'paragraph' : 'sentence',
    kind: 'auto',
    more: false,
    prompt: '',
    done: new Map(),
    run: 0,
    zoom: null,
  };
  app.session.sheet = { type: 'figure' };
  openSheet('', '', [
    {
      id: 'fig-close',
      label: 'Back to the text',
      run: () => {
        ctl.abort();
        after();
      },
    },
  ]);
  const live = () => app.session && app.session.sheet && app.session.sheet.type === 'figure' && !ctl.signal.aborted;
  const kindNow = () => FIG_KINDS.find((k) => k.id === F.kind);
  const idxNow = () => (F.scope === 'paragraph' ? para : [at]);
  const paintOpts = () => {
    const seg = (attr, id, label, on) =>
      `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
    let h = '';
    if (para.length > 1)
      h += `<div class="row" role="group" aria-label="What to draw">${seg('scope', 'paragraph', 'The paragraph', F.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', F.scope === 'sentence')}</div>`;
    const shown = FIG_KINDS.filter((k) => F.more || k.top || k.id === F.kind);
    h +=
      `<div class="row${F.more ? ' wrap' : ''}" role="group" aria-label="Kind of figure">${shown.map((k) => seg('kind', k.id, k.label, F.kind === k.id)).join('')}` +
      `<button class="seg" type="button" data-more="1" aria-expanded="${F.more}">${F.more ? 'Fewer kinds' : `More kinds (${FIG_KINDS.length - FIG_KINDS.filter((k) => k.top).length})`}</button></div>`;
    h += tierRowHTML(tierFor('draw', 'default'));
    $('sheet-opts').innerHTML = h;
    $('sheet-opts').hidden = false;
  };
  const compose = (note) => {
    F.run++;
    F.zoom = null;
    $('sheet-title').textContent = 'Draw ' + (F.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
    $('sheet-body').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-fig').innerHTML = '';
    paintOpts();
    $('sheet-prompt').innerHTML =
      `<p class="msg" id="fig-msg" role="status">${esc(note || '')}</p>` +
      '<label for="fig-prompt">This is what will be sent to Claude. You can change it. The reply has to stay in the JSON forms it names, or the page cannot draw it.</label>' +
      '<textarea id="fig-prompt" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn cta" type="button" id="fig-send">Send to Claude</button><button class="btn ghost" type="button" id="fig-reset">Reset the prompt</button></div>';
    $('fig-prompt').value = F.prompt;
    $('sheet-prompt').hidden = false;
  };
  const fresh = () => {
    F.prompt = figurePrompt(app.session.chunks, idxNow(), kindNow());
  };
  const showFig = (f) => {
    const k = kindNow();
    if (!f)
      return compose(
        'Claude did not send back something that could be drawn. Change the kind or the prompt and send again.',
      );
    if (f.kind === 'none')
      return compose(
        (F.kind === 'auto'
          ? 'Claude found nothing here that a figure would make clearer.'
          : 'Claude could not show this as: ' + k.label + '.') + (f.why ? ' ' + f.why : ''),
      );
    $('sheet-prompt').hidden = true;
    $('sheet-body').hidden = true;
    $('sheet-title').textContent = f.title || 'This ' + F.scope + ' as a figure';
    $('sheet-fig').innerHTML =
      `<div class="zoombox" id="fig-zoombox"><div class="zoominner" id="fig-zoominner">${figureHTML(f, F.scope)}</div></div>` +
      '<div class="zoombar"><button type="button" id="z-out" aria-label="Zoom out">−</button><button type="button" id="z-in" aria-label="Zoom in">+</button><button type="button" id="z-reset">Reset</button><button type="button" id="fig-edit">Edit the prompt</button><span>Pinch to zoom, drag to move.</span></div>' +
      `<p class="by" style="color:var(--muted);font-size:0.84rem;margin:8px 0 0">Claude's reading of this ${F.scope}, drawn here. It can leave things out.${f.model ? ' Answered by ' + esc(f.model) + '.' : ''}</p>`;
    $('sheet-fig').hidden = false;
    F.zoom = attachZoom($('fig-zoombox'), $('fig-zoominner'));
  };
  const send = () => {
    const text = $('fig-prompt').value.trim();
    if (!text) {
      $('fig-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
      return;
    }
    F.prompt = text;
    const tier = tierFor('draw', 'default');
    const key = tier + '\n' + text;
    if (F.done.has(key)) return showFig(F.done.get(key)); // the same request, to the same class of model, was already answered in this sheet
    const mine = ++F.run;
    $('sheet-prompt').hidden = true;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.remove('reading');
    $('sheet-body').textContent =
      F.kind === 'auto'
        ? 'Claude is working out the best way to show it.'
        : 'Claude is drawing it as: ' + kindNow().label + '.';
    figureReady(text, ctl.signal, tier)
      .then((f) => {
        if (!live()) return;
        if (f && f.kind !== 'none') {
          app.session.figured.add(at);
          app.session.events.push({ type: 'figure', at, n: idxNow().length, kind: f.kind === 'diagram' ? f.type : f.kind });
          F.done.set(key, f);
        }
        if (mine === F.run) showFig(f);
      })
      .catch((err) => {
        if (live() && mine === F.run) compose(claudeError(err) + ' Change the kind or the prompt and send again.');
      });
  };
  $('sheet-opts').onclick = (e) => {
    const b = e.target.closest('.seg');
    if (!b || !live()) return;
    if (b.dataset.more) {
      F.more = !F.more;
      return paintOpts();
    }
    if (b.dataset.tier) {
      setTier('draw', b.dataset.tier);
      return paintOpts();
    }
    if (b.dataset.scope) F.scope = b.dataset.scope;
    else F.kind = b.dataset.kind;
    fresh(); // a new choice writes the prompt again
    compose();
  };
  $('sheet-prompt').onclick = (e) => {
    if (!live()) return;
    if (e.target.id === 'fig-send') send();
    else if (e.target.id === 'fig-reset') {
      fresh();
      $('fig-prompt').value = F.prompt;
      $('fig-msg').textContent = '';
    }
  };
  $('sheet-fig').onclick = (e) => {
    if (!live() || !F.zoom) return;
    if (e.target.id === 'z-in') F.zoom.in();
    else if (e.target.id === 'z-out') F.zoom.out();
    else if (e.target.id === 'z-reset') F.zoom.reset();
    else if (e.target.id === 'fig-edit') compose();
  };
  fresh();
  compose();
}
