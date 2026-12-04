/* The inside of the Translate sheet, the same in the article and feed readers: two languages to choose, a line
 * saying what will be downloaded, a progress bar, the button, and the translation. Each program puts it in its own
 * sheet and styles its classes (tr, tr-langs, tr-note, tr-bar, tr-out). It knows nothing of the program around it:
 * the text, the saved pair and the translator are handed in. */
import { LANGUAGES, firstPair, packNote, routeFor, sources, targetsFor, translateError } from './translate.js';

/**
 * @param {object} o
 * @param {(tag: string, cls?: string, text?: string) => HTMLElement} o.el the program's element maker
 * @param {string} o.text what to translate
 * @param {string} o.pageLanguage the page's lang attribute, or ''
 * @param {{ from?: string, to?: string } | null} o.saved the pair chosen last time
 * @param {(pair: { from: string, to: string }) => void} o.onPair called when the pair is chosen or changed
 * @param {ReturnType<import('./translate-engine.js').makeTranslator>} o.translator
 * @param {(route: string[], pair: { from: string, to: string }) => void} [o.onReady] given by a program that
 *   translates in its own text as the reader goes: called once the packs are here, in place of translating o.text
 * @param {string} [o.label] the button's words once the packs are here; 'Translate' when left out
 * @param {boolean} [o.wait] do not start by itself even when the saved pair's packs are here
 * @returns {HTMLElement} the panel; it starts at once when the saved pair's packs are already here
 */
export function translatePanel(o) {
  const { el, translator } = o;
  const pair = firstPair(o.pageLanguage, navigator.language, o.saved);
  const box = el('div', 'tr');
  const select = (id, label) => {
    const wrap = el('label', '', label);
    const s = el('select');
    s.id = id;
    wrap.appendChild(s);
    return [wrap, s];
  };
  const [fromWrap, from] = select('tr-from', 'From');
  const [toWrap, to] = select('tr-to', 'To');
  const langs = el('div', 'tr-langs');
  langs.append(fromWrap, toWrap);
  const note = el('p', 'tr-note');
  note.id = 'tr-note';
  const bar = el('div', 'tr-bar');
  bar.id = 'tr-bar';
  bar.hidden = true;
  const fill = el('div');
  bar.appendChild(fill);
  const out = el('p', 'tr-out');
  out.id = 'tr-out';
  out.hidden = true;
  const label = o.label || 'Translate';
  const go = el('button', 'btn cta', label);
  go.type = 'button';
  go.id = 'tr-go';
  go.dataset.id = 'tr-go';
  box.append(langs, note, bar, out, go);

  const options = (s, codes, chosen) => {
    s.textContent = '';
    for (const code of codes) {
      const option = el('option', '', LANGUAGES[code]);
      option.value = code;
      option.selected = code === chosen;
      s.appendChild(option);
    }
  };
  let busy = false;
  const route = () => routeFor(from.value, to.value);
  const describe = async () => {
    const r = route();
    const ready = !!(r && r.length) && (await translator.isReady(r));
    if (busy) return ready;
    note.textContent = packNote(from.value, to.value, ready, translator.registry());
    go.textContent = ready ? label : 'Download and translate';
    go.disabled = !(r && r.length);
    return ready;
  };
  const run = async () => {
    const r = route();
    if (busy || !r || !r.length) return;
    busy = true;
    o.onPair({ from: from.value, to: to.value }); // also when the pair first offered was never changed
    go.disabled = true;
    from.disabled = to.disabled = true;
    try {
      if (!(await translator.isReady(r))) {
        bar.hidden = false;
        go.textContent = 'Downloading';
      }
      await translator.prepare(r, (share) => {
        fill.style.width = Math.round(share * 100) + '%';
      });
      bar.hidden = true;
      if (o.onReady) {
        busy = false;
        from.disabled = to.disabled = false;
        await describe();
        o.onReady(r, { from: from.value, to: to.value });
        return;
      }
      go.textContent = 'Translating';
      const [answer] = await translator.translate(r, [o.text]);
      out.textContent = answer;
      out.lang = to.value;
      out.hidden = false;
      busy = false;
      await describe();
    } catch (e) {
      busy = false;
      bar.hidden = true;
      await describe();
      note.textContent = translateError(e);
    }
    from.disabled = to.disabled = false;
  };
  const changed = () => {
    out.hidden = true;
    o.onPair({ from: from.value, to: to.value });
    describe();
  };
  from.addEventListener('change', () => {
    options(to, targetsFor(from.value), to.value);
    changed();
  });
  to.addEventListener('change', changed);
  go.addEventListener('click', run);

  options(from, sources(), pair.from);
  options(to, targetsFor(pair.from), pair.to);
  describe().then((ready) => {
    if (ready && !o.wait && o.saved && o.saved.from === from.value && o.saved.to === to.value) run();
  });
  return box;
}
