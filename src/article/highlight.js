/* The highlight on the current chunk: its changing colour (hue), the timed sweep word by word, and the fill that
 * follows the voice when it reports its words. The timing itself is worked out in src/reader/highlight.js; this
 * file splits the chunk into word spans and gives them their delays. */
import { hlSpeedFrom, saidWords, sweepTimings, voiceMsPerWord } from '../reader/highlight.js';
import { measuredWpm } from '../reader/thread.js';
import { voice } from './settings.js';
import { ASSUMED_WPM, state } from './state.js';
import { translatedTo, translationOf } from './translate.js';
import { el } from './view.js';

/** The speed of the word-by-word sweep chosen under Aa, as a share of reading pace. @returns {number} */
export const hlSpeed = () => hlSpeedFrom(voice.hlSpeed);
/** Highlighter colours that keep ink text readable; pink and strong blue mean other things here. */
export const HUES = ['#FFE14D', '#9BE8B4', '#9AD4FF', '#FFC08A', '#D6B8FF'];
/** Paints the current chunk: still; a timed sweep, word by word; or, while listening, ready to follow the voice.
 *  Does nothing unless something that changes it has changed since the last paint. */
export function paintWords() {
  const follow = state.speaking && voice.follow !== false;
  const mode =
    state.session.cur < 0
      ? ''
      : follow
        ? state.session.voiceWords
          ? 'voice'
          : 'timed'
        : voice.sweep === true
          ? 'sweep'
          : '';
  const lit = state.session.cur >= 0 ? state.session.chunks[state.session.cur] : null;
  // while translating, the current chunk is shown in the other language once its translation is there
  const other = translationOf(lit);
  const shown = lit ? other || lit.text : '';
  const key = [state.session.cur, mode, hlSpeed(), voice.rate || 1, other ? translatedTo() : ''].join('|');
  if (key !== state.session.paintKey) {
    if (state.session.cur !== state.session.painted) state.session.hue = (state.session.hue + 1) % HUES.length;
    for (const k of new Set([state.session.painted, state.session.cur])) {
      const old = state.session.chunks[k];
      if (old) {
        if (old.el.firstElementChild || old.el.textContent !== old.text) old.el.textContent = old.text;
        old.el.classList.remove('sweep', 'voiced');
        old.el.removeAttribute('lang');
      }
    }
    if (lit && other) {
      lit.el.textContent = shown;
      lit.el.lang = translatedTo();
    }
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (lit && lit.kind === 'text' && mode && !(mode !== 'voice' && calm)) {
      const words = shown.split(' ');
      lit.el.textContent = '';
      // at reading pace: the reader's measured pace once there is one, the voice's pace while listening; longer
      // words take longer
      const wpm = measuredWpm(state.session.tracker, ASSUMED_WPM);
      const gap = follow ? voiceMsPerWord(voice.rate || 1) : 60000 / (wpm * hlSpeed()),
        total = shown.length + 1;
      const slots =
        mode !== 'voice'
          ? sweepTimings(
              words.map((w) => w.length + 1),
              total,
              gap,
              follow,
            )
          : [];
      words.forEach((w, k) => {
        const span = el('span', 'w', k < words.length - 1 ? w + ' ' : w);
        if (mode !== 'voice') {
          span.style.animationDelay = slots[k].delay + 'ms';
          span.style.animationDuration = slots[k].duration + 'ms';
        } /* the rest of the slot is the pause before the next word */
        lit.el.appendChild(span);
      });
      lit.el.classList.add(mode === 'voice' ? 'voiced' : 'sweep');
    }
    state.session.painted = state.session.cur;
    state.session.paintKey = key;
  }
}
/** While listening, marks the words of chunk i the voice has said so far.
 *  @param {number} i the chunk being read aloud
 *  @param {number} share how far through the chunk's text the voice is, 0 to 1 */
export function voiceFill(i, share) {
  const spans = [...state.session.chunks[i].el.querySelectorAll('.w')];
  const said = saidWords(
    spans.map((w) => w.textContent.length),
    share,
    state.session.chunks[i].text.length,
  );
  spans.forEach((w, k) => w.classList.toggle('said', said[k]));
}
