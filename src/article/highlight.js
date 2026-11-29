/* The highlight on the lit sentence: its changing colour (hue), the timed sweep word by word, and the fill that
 * follows the voice when it reports its words. */
import { hlSpeedFrom, saidWords, sweepTimings, voiceMsPerWord } from '../reader/highlight.js';
import { measuredWpm } from '../reader/thread.js';
import { voice } from './settings.js';
import { state } from './state.js';
import { el } from './view.js';

export const hlSpeed = () => hlSpeedFrom(voice.hlSpeed);
// highlighter colours that keep ink text readable; pink and strong blue mean other things here
export const HUES = ['#FFE14D', '#9BE8B4', '#9AD4FF', '#FFC08A', '#D6B8FF'];
/** Paints the lit sentence: still; a timed sweep, word by word; or, while listening, ready to follow the voice.
 *  Only when something that changes it has changed since the last paint. */
export function paintWords() {
  // how the lit sentence is painted: still; a timed sweep; or, while listening, following the voice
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
  const key = [state.session.cur, mode, hlSpeed(), voice.rate || 1].join('|');
  if (key !== state.session.paintKey) {
    if (state.session.cur !== state.session.painted) state.session.hue = (state.session.hue + 1) % HUES.length;
    for (const k of new Set([state.session.painted, state.session.cur])) {
      const o = state.session.chunks[k];
      if (o) {
        if (o.el.firstElementChild) o.el.textContent = o.text;
        o.el.classList.remove('sweep', 'voiced');
      }
    }
    const c = state.session.cur >= 0 ? state.session.chunks[state.session.cur] : null;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (c && c.kind === 'text' && mode && !(mode !== 'voice' && calm)) {
      const ws = c.text.split(' ');
      c.el.textContent = '';
      // at reading pace: your own measured pace once there is one, the voice's pace while listening; longer words take
      // longer
      const wpm = measuredWpm(state.session.tracker, 230);
      const gap = follow ? voiceMsPerWord(voice.rate || 1) : 60000 / (wpm * hlSpeed()),
        total = c.text.length + 1;
      const slots =
        mode !== 'voice'
          ? sweepTimings(
              ws.map((w) => w.length + 1),
              total,
              gap,
              follow,
            )
          : [];
      ws.forEach((w, k) => {
        const sp = el('span', 'w', k < ws.length - 1 ? w + ' ' : w);
        if (mode !== 'voice') {
          sp.style.animationDelay = slots[k].delay + 'ms';
          sp.style.animationDuration = slots[k].duration + 'ms';
        } /* the rest of the slot is the pause before the next word */
        c.el.appendChild(sp);
      });
      c.el.classList.add(mode === 'voice' ? 'voiced' : 'sweep');
    }
    state.session.painted = state.session.cur;
    state.session.paintKey = key;
  }
}
/** While listening: the words of step i the voice has said so far (share: how far through its text it is). */
export function voiceFill(i, share) {
  const ws = [...state.session.chunks[i].el.querySelectorAll('.w')];
  const said = saidWords(
    ws.map((w) => w.textContent.length),
    share,
    state.session.chunks[i].text.length,
  );
  ws.forEach((w, k) => w.classList.toggle('said', said[k]));
}
