/* The highlight on the lit sentence: its changing colour (hue), the timed sweep word by word, and the fill that
 * follows the voice when it reports its words. */
import { voice } from './settings.js';
import { state } from './state.js';
import { el } from './view.js';

export const hlSpeed = () => {
  const x = Number(voice.hlSpeed);
  return x >= 0.3 && x <= 1.5 ? Math.round(x * 10) / 10 : 0.7;
};
// highlighter colours that keep ink text readable; pink and strong blue mean other things here
export const HUES = ['#FFE14D', '#9BE8B4', '#9AD4FF', '#FFC08A', '#D6B8FF'];
/** Paints the lit sentence: still; a timed sweep, word by word; or, while listening, ready to follow the voice.
 *  Only when something that changes it has changed since the last paint. */
export function paintWords() {
  // how the lit sentence is painted: still; a timed sweep; or, while listening, following the voice
  const follow = state.speaking && voice.follow !== false;
  const mode =
    state.S.cur < 0 ? '' : follow ? (state.S.voiceWords ? 'voice' : 'timed') : voice.sweep === true ? 'sweep' : '';
  const key = [state.S.cur, mode, hlSpeed(), voice.rate || 1].join('|');
  if (key !== state.S.paintKey) {
    if (state.S.cur !== state.S.painted) state.S.hue = (state.S.hue + 1) % HUES.length;
    for (const k of new Set([state.S.painted, state.S.cur])) {
      const o = state.S.chunks[k];
      if (o) {
        if (o.el.firstElementChild) o.el.textContent = o.text;
        o.el.classList.remove('sweep', 'voiced');
      }
    }
    const c = state.S.cur >= 0 ? state.S.chunks[state.S.cur] : null;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (c && c.kind === 'text' && mode && !(mode !== 'voice' && calm)) {
      const ws = c.text.split(' ');
      c.el.textContent = '';
      // at reading pace: your own measured pace once there is one, the voice's pace while listening; longer words take
      // longer
      let wpm = 230;
      try {
        if (state.S.tracker.ready) {
          const x = state.S.tracker.wpm();
          if (x > 90 && x < 600) wpm = x;
        }
      } catch (e) {
        /* keep the usual pace */
      }
      const gap = follow ? 60000 / (170 * (voice.rate || 1)) : 60000 / (wpm * hlSpeed()),
        total = c.text.length + 1;
      let at = 0;
      ws.forEach((w, k) => {
        const sp = el('span', 'w', k < ws.length - 1 ? w + ' ' : w);
        if (mode !== 'voice') {
          const slot = (gap * ws.length * (w.length + 1)) / total;
          sp.style.animationDelay = Math.round(at) + 'ms';
          sp.style.animationDuration = Math.max(60, Math.round(slot * (follow ? 0.9 : 0.6))) + 'ms';
          at += slot;
        } /* the rest of the slot is the pause before the next word */
        c.el.appendChild(sp);
      });
      c.el.classList.add(mode === 'voice' ? 'voiced' : 'sweep');
    }
    state.S.painted = state.S.cur;
    state.S.paintKey = key;
  }
}
/** While listening: the words of step i the voice has said so far (share: how far through its text it is). */
export function voiceFill(i, share) {
  const ws = state.S.chunks[i].el.querySelectorAll('.w');
  let seen = 0;
  const total = state.S.chunks[i].text.length;
  for (const w of ws) {
    w.classList.toggle('said', seen <= share * total + 0.5);
    seen += w.textContent.length;
  }
}
