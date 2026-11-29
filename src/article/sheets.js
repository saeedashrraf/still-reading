/* Sheets: the panel that slides up over the text, and the ones that are not Help: the contents, "Go back to where
 * you lost it?", the probe, and the summary at the end. Stepping and listening wait while a sheet is
 * open; Escape closes it. */
import { close } from './main.js';
import { jumpTo, setCur } from './session.js';
import { now, state } from './state.js';
import { btn, el, page, sheetEl } from './view.js';
import { listenStop } from './voice.js';

// sentences to go back when the tracker cannot say where the pace went off
const FALLBACK_REWIND = 3;

/**
 * Opens a sheet over the text, in place of any open one, and focuses its first button.
 * @param {string} title
 * @param {string} body a line under the title, or ''
 * @param {HTMLElement[]} parts what goes below it
 */
export function openSheet(title, body, parts) {
  const card = el('div', 'card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', title);
  card.appendChild(el('h2', '', title));
  if (body) card.appendChild(el('p', '', body));
  for (const p of parts) card.appendChild(p);
  sheetEl.textContent = '';
  sheetEl.appendChild(card);
  sheetEl.hidden = false;
  const f = card.querySelector('button, a');
  if (f) f.focus({ preventScroll: true });
}
/** Closes the sheet and starts the current chunk's clock again, so time on the sheet is not counted as reading. */
export function closeSheet() {
  sheetEl.hidden = true;
  sheetEl.textContent = '';
  if (state.session) state.session.t0 = now();
  page.focus({ preventScroll: true });
}
/** A row of buttons for a sheet. @param {...HTMLElement} b @returns {HTMLElement} */
export const acts = (...b) => {
  const d = el('div', 'acts');
  d.append(...b);
  return d;
};
// Offers to go back to where the pace went off, as the tracker sees it, from chunk resume.
function goBack(resume) {
  const t = state.session.tracker.rewindTarget(resume - 1);
  const target = t === null ? Math.max(0, resume - FALLBACK_REWIND) : t;
  openSheet(
    'Go back to where you lost it?',
    resume - target > 0
      ? 'Your pace stopped following the text about ' + (resume - target) + ' sentences ago.'
      : 'You are at the start of where the pace changed.',
    [
      acts(
        (() => {
          const x = btn('btn cta', 'Take me back', () => {
            closeSheet();
            setCur(target);
          });
          x.id = 'rw-back';
          return x;
        })(),
        (() => {
          const x = btn('btn', 'Keep going', () => closeSheet());
          x.id = 'rw-stay';
          return x;
        })(),
      ),
    ],
  );
}
/** For "I drifted": counts it and offers to go back. */
export function drifted() {
  if (!state.session || state.session.cur < 0) return;
  if (state.speaking) listenStop();
  state.session.drifted++;
  state.session.lastAsk = state.session.cur;
  goBack(state.session.cur);
}
/** Opens the contents: the title and every heading, the one you are in marked. */
export function openToc() {
  if (!state.session) return;
  if (state.speaking) listenStop();
  const list = el('div', 'toc');
  const here = state.session.heads.filter((h) => h.at <= state.session.cur).pop();
  const top = btn('', state.session.a.title, () => {
    closeSheet();
    jumpTo(-1);
  });
  list.appendChild(top);
  for (const h of state.session.heads) {
    const b = btn('', h.text, () => {
      closeSheet();
      jumpTo(h.at);
    });
    if (h === here) b.setAttribute('aria-current', 'true');
    if (h.level > 2) b.style.marginLeft = '16px';
    list.appendChild(b);
  }
  openSheet('Contents', '', [list, acts(btn('btn', 'Back to the text', closeSheet))]);
}
/** Asks the probe, "Just now, where was your mind?"; "Somewhere else" offers to go back. */
export function ask() {
  state.session.asked++;
  state.session.lastAsk = state.session.cur;
  const resume = state.session.cur;
  openSheet('Just now, where was your mind?', '', [
    acts(
      (() => {
        const b = btn('btn cta', 'On the text', () => closeSheet());
        b.id = 'ans-on';
        return b;
      })(),
      (() => {
        const b = btn('btn', 'Somewhere else', () => {
          goBack(resume);
        });
        b.id = 'ans-off';
        return b;
      })(),
    ),
  ]);
}
/** The end of the article: how the pace went, a mark per chunk, the marked sentences and a way to copy them. */
export function finish() {
  state.session.done = true;
  const summary = state.session.tracker.summary ? state.session.tracker.summary() : null;
  const verdicts = summary && summary.state ? summary.state : [];
  const on = verdicts.filter((x) => x === 'on').length,
    off = verdicts.filter((x) => x === 'off').length;
  const secs = Math.round((now() - state.session.began) / 1000);
  const line =
    on + off
      ? 'Your pace followed the text for ' + on + ' of ' + (on + off) + ' timed sentences.'
      : 'Too few sentences were timed to say how the read went.';
  openSheet(
    'You reached the end.',
    line +
      ' ' +
      state.session.chunks.length +
      ' sentences in ' +
      Math.floor(secs / 60) +
      ':' +
      String(secs % 60).padStart(2, '0') +
      '. The page asked ' +
      state.session.asked +
      (state.session.asked === 1 ? ' time.' : ' times.') +
      ' This is a guess from timing alone.',
    (() => {
      const parts = [];
      if (verdicts.length) {
        const strip = el('div', 'strip');
        strip.setAttribute('aria-label', 'Sentence by sentence: white on pace, pink off pace, grey not timed');
        verdicts.forEach((x) => strip.appendChild(el('i', x === 'on' ? 'on' : x === 'off' ? 'off' : '')));
        parts.push(
          strip,
          el(
            'p',
            '',
            'One mark a sentence: white followed the text, pink did not, grey was not timed (heard, skipped or a break).',
          ),
        );
      }
      const marked = [...state.session.marks].sort((x, y) => x - y).map((i) => state.session.chunks[i].text);
      if (marked.length) {
        parts.push(el('p', '', 'Marked sentences (' + marked.length + '):'));
        marked.forEach((m) => parts.push(el('p', 'ans', m)));
        const cp = btn('btn', 'Copy marked sentences', () => {
          try {
            navigator.clipboard
              .writeText(state.session.a.title + '\n' + location.href + '\n\n' + marked.map((m) => '- ' + m).join('\n'))
              .then(
                () => {
                  cp.textContent = 'Copied';
                },
                () => {
                  cp.textContent = 'Could not copy here';
                },
              );
          } catch (e) {
            cp.textContent = 'Could not copy here';
          }
        });
        cp.id = 'copy-marks';
        parts.push(cp);
      }
      parts.push(
        acts(
          btn('btn cta', 'Back to the article page', () => close()),
          btn('btn', 'Stay in the reader', closeSheet),
        ),
      );
      return parts;
    })(),
  );
}
