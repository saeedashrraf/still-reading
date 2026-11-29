/* Draw: a figure of a sentence or a paragraph, described by Claude as JSON (or Mermaid code) and drawn here.
 * Asking for it, drawing it, and the Draw sheet with its kinds, prompt and zoom. Nothing is sent until the
 * reader presses Send, and the reader may edit the request first. Used by the Help menu. */
import { app } from '../state.js';
import { $, core, esc } from '../util.js';
import { openSheet } from '../probes.js';
import { attachZoom } from './zoom.js';
import { drawDiagram } from './diagram.js';
import { FIG_KINDS, figurePrompt } from './figure-kinds.js';
import { claudeError, modelOf, sampleFn, setTier, tierFor, tierRowHTML } from './ask-claude.js';

// characters of the drawing error passed back to Claude when it is asked again
const ERROR_CHARS = 200;
// a value in a bar chart for showing: tenths for whole or large numbers, hundredths otherwise
const figNum = (v) =>
  Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100);
// the figure as HTML, for each kind core.parseFigure can return (a diagram arrives already drawn as SVG)
function figureHTML(figure, scope) {
  const item = (x) => `<li><b>${esc(x.label)}</b>${x.note ? `<span>${esc(x.note)}</span>` : ''}</li>`;
  let h = '<figure class="fig">';
  if (figure.kind === 'flow') h += `<ol class="fig-flow">${figure.items.map(item).join('')}</ol>`;
  else if (figure.kind === 'parts')
    h += `<div class="fig-whole">${esc(figure.whole)}</div><ul class="fig-parts">${figure.items.map(item).join('')}</ul>`;
  else if (figure.kind === 'table') {
    const head = figure.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('');
    const body = figure.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
    h += `<div class="fig-table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  } else if (figure.kind === 'bars') {
    const max = Math.max(...figure.items.map((x) => x.value));
    const unit = figure.unit ? (/^[%°]/.test(figure.unit) ? '' : ' ') + esc(figure.unit) : '';
    const bar = (x) =>
      `<span>${esc(x.label)}</span>` +
      `<span class="track"><span class="bar" style="display:block;width:${((100 * x.value) / max).toFixed(1)}%">` +
      `</span></span><span class="val">${esc(figNum(x.value))}${unit}</span>`;
    h += `<div class="fig-bars">${figure.items.map(bar).join('')}</div>`;
  } else if (figure.kind === 'diagram') h += `<div class="fig-diagram">${figure.svg}</div>`;
  else {
    const points = (side) => side.points.map((p) => `<li>${esc(p)}</li>`).join('');
    const side = (sd) => `<div class="fig-side"><h3>${esc(sd.title)}</h3><ul>${points(sd)}</ul></div>`;
    h += `<div class="fig-compare">${figure.sides.map(side).join('')}</div>`;
  }
  return h + '</figure>';
}
// ask for a figure; retry: why the last diagram could not be drawn, which is sent back with the request
async function figureSpec(prompt, signal, retry, tier) {
  const sample = await sampleFn();
  if (!sample) throw { code: 'unavailable' };
  const text = retry
    ? prompt +
      '\n\nYour last reply was a Mermaid diagram that could not be drawn (' +
      String(retry).slice(0, ERROR_CHARS) +
      '). Send it again in correct Mermaid, or choose a simpler form.'
    : prompt;
  const res = await sample(text, { modelTier: tier || 'default', signal });
  app.claudeUsed = true;
  const figure = core.parseFigure(res && typeof res.text === 'string' ? res.text : '');
  if (figure) figure.model = modelOf(res);
  return figure;
}
// A figure ready to show. A diagram that will not draw is asked for once more, with the reason.
async function figureReady(prompt, signal, tier) {
  let figure = await figureSpec(prompt, signal, null, tier);
  for (let tries = 0; figure && figure.kind === 'diagram'; tries++) {
    try {
      figure.svg = await drawDiagram(figure.code);
      return figure;
    } catch (err) {
      if (tries >= 1 || signal.aborted) throw { message: 'the diagram Claude described could not be drawn' };
      figure = await figureSpec(prompt, signal, (err && err.message) || 'syntax error', tier);
    }
  }
  return figure;
}

/**
 * Open the Draw sheet: choose what to draw and in which form, see the request and change it if you like, then
 * send it. It starts on the whole paragraph (the sentence, when it stands alone) and on "Best fit".
 * @param {number} at the current chunk
 * @param {number[]} para the chunks of its paragraph
 * @param {() => void} after what Back to the text does
 */
export function openFigure(at, para, after) {
  const ctl = new AbortController();
  // the sheet's choices, the request, the answers so far (by tier and request) and which send is the latest
  const sheet = {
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
  const kindNow = () => FIG_KINDS.find((k) => k.id === sheet.kind);
  const idxNow = () => (sheet.scope === 'paragraph' ? para : [at]);
  const paintOpts = () => {
    const seg = (attr, id, label, on) =>
      `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
    let h = '';
    if (para.length > 1)
      h += `<div class="row" role="group" aria-label="What to draw">${seg('scope', 'paragraph', 'The paragraph', sheet.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', sheet.scope === 'sentence')}</div>`;
    const shown = FIG_KINDS.filter((k) => sheet.more || k.top || k.id === sheet.kind);
    h +=
      `<div class="row${sheet.more ? ' wrap' : ''}" role="group" aria-label="Kind of figure">${shown.map((k) => seg('kind', k.id, k.label, sheet.kind === k.id)).join('')}` +
      `<button class="seg" type="button" data-more="1" aria-expanded="${sheet.more}">${sheet.more ? 'Fewer kinds' : `More kinds (${FIG_KINDS.length - FIG_KINDS.filter((k) => k.top).length})`}</button></div>`;
    h += tierRowHTML(tierFor('draw', 'default'));
    $('sheet-opts').innerHTML = h;
    $('sheet-opts').hidden = false;
  };
  const compose = (note) => {
    sheet.run++;
    sheet.zoom = null;
    $('sheet-title').textContent = 'Draw ' + (sheet.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
    $('sheet-body').hidden = true;
    $('sheet-fig').hidden = true;
    $('sheet-fig').innerHTML = '';
    paintOpts();
    $('sheet-prompt').innerHTML =
      `<p class="msg" id="fig-msg" role="status">${esc(note || '')}</p>` +
      '<label for="fig-prompt">This is what will be sent to Claude. You can change it. The reply has to stay in the JSON forms it names, or the page cannot draw it.</label>' +
      '<textarea id="fig-prompt" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn cta" type="button" id="fig-send">Send to Claude</button><button class="btn ghost" type="button" id="fig-reset">Reset the prompt</button></div>';
    $('fig-prompt').value = sheet.prompt;
    $('sheet-prompt').hidden = false;
  };
  const fresh = () => {
    sheet.prompt = figurePrompt(app.session.chunks, idxNow(), kindNow());
  };
  const showFig = (figure) => {
    const k = kindNow();
    if (!figure)
      return compose(
        'Claude did not send back something that could be drawn. Change the kind or the prompt and send again.',
      );
    if (figure.kind === 'none')
      return compose(
        (sheet.kind === 'auto'
          ? 'Claude found nothing here that a figure would make clearer.'
          : 'Claude could not show this as: ' + k.label + '.') + (figure.why ? ' ' + figure.why : ''),
      );
    $('sheet-prompt').hidden = true;
    $('sheet-body').hidden = true;
    $('sheet-title').textContent = figure.title || 'This ' + sheet.scope + ' as a figure';
    $('sheet-fig').innerHTML =
      `<div class="zoombox" id="fig-zoombox"><div class="zoominner" id="fig-zoominner">${figureHTML(figure, sheet.scope)}</div></div>` +
      '<div class="zoombar"><button type="button" id="z-out" aria-label="Zoom out">−</button><button type="button" id="z-in" aria-label="Zoom in">+</button><button type="button" id="z-reset">Reset</button><button type="button" id="fig-edit">Edit the prompt</button><span>Pinch to zoom, drag to move.</span></div>' +
      `<p class="by" style="color:var(--muted);font-size:0.84rem;margin:8px 0 0">Claude's reading of this ${sheet.scope}, drawn here. It can leave things out.${figure.model ? ' Answered by ' + esc(figure.model) + '.' : ''}</p>`;
    $('sheet-fig').hidden = false;
    sheet.zoom = attachZoom($('fig-zoombox'), $('fig-zoominner'));
  };
  const send = () => {
    const text = $('fig-prompt').value.trim();
    if (!text) {
      $('fig-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
      return;
    }
    sheet.prompt = text;
    const tier = tierFor('draw', 'default');
    const key = tier + '\n' + text;
    // the same request, to the same class of model, was already answered in this sheet
    if (sheet.done.has(key)) return showFig(sheet.done.get(key));
    const mine = ++sheet.run;
    $('sheet-prompt').hidden = true;
    $('sheet-body').hidden = false;
    $('sheet-body').classList.remove('reading');
    $('sheet-body').textContent =
      sheet.kind === 'auto'
        ? 'Claude is working out the best way to show it.'
        : 'Claude is drawing it as: ' + kindNow().label + '.';
    figureReady(text, ctl.signal, tier)
      .then((figure) => {
        if (!live()) return;
        if (figure && figure.kind !== 'none') {
          app.session.figured.add(at);
          app.session.events.push({
            type: 'figure',
            at,
            n: idxNow().length,
            kind: figure.kind === 'diagram' ? figure.type : figure.kind,
          });
          sheet.done.set(key, figure);
        }
        if (mine === sheet.run) showFig(figure);
      })
      .catch((err) => {
        if (live() && mine === sheet.run) compose(claudeError(err) + ' Change the kind or the prompt and send again.');
      });
  };
  $('sheet-opts').onclick = (e) => {
    const choice = e.target.closest('.seg');
    if (!choice || !live()) return;
    if (choice.dataset.more) {
      sheet.more = !sheet.more;
      return paintOpts();
    }
    if (choice.dataset.tier) {
      setTier('draw', choice.dataset.tier);
      return paintOpts();
    }
    if (choice.dataset.scope) sheet.scope = choice.dataset.scope;
    else sheet.kind = choice.dataset.kind;
    fresh(); // a new choice writes the prompt again
    compose();
  };
  $('sheet-prompt').onclick = (e) => {
    if (!live()) return;
    if (e.target.id === 'fig-send') send();
    else if (e.target.id === 'fig-reset') {
      fresh();
      $('fig-prompt').value = sheet.prompt;
      $('fig-msg').textContent = '';
    }
  };
  $('sheet-fig').onclick = (e) => {
    if (!live() || !sheet.zoom) return;
    if (e.target.id === 'z-in') sheet.zoom.in();
    else if (e.target.id === 'z-out') sheet.zoom.out();
    else if (e.target.id === 'z-reset') sheet.zoom.reset();
    else if (e.target.id === 'fig-edit') compose();
  };
  fresh();
  compose();
}
