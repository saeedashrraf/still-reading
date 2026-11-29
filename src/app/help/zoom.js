/* Pinch to zoom and drag to move inside the box that holds a figure, with buttons for a mouse or a keyboard.
 * A double tap puts the figure back. The box's data-scale, data-x and data-y show the view, for the tests.
 * Used by the Draw sheet (help/figure.js). */
import { clamp } from '../util.js';

// the smallest and largest scale a figure can be zoomed to
const MIN_SCALE = 0.5;
const MAX_SCALE = 8;
// a press that moves less than this many px is a tap; two taps within DOUBLE_TAP_MS ms put the figure back
const TAP_PX = 6;
const DOUBLE_TAP_MS = 350;
// how much one wheel notch, and one press of + or -, zooms by
const WHEEL_ZOOM = 1.15;
const BUTTON_ZOOM = 1.4;
// the box's height: the figure's own, but at least MIN_BOX_PX and at most this share of the window's height
const MIN_BOX_PX = 120;
const MAX_BOX_SHARE = 0.44;

/**
 * Make a figure zoomable and movable inside its box, and size the box to the figure.
 * @param {HTMLElement} box the box, which clips the figure
 * @param {HTMLElement} inner the figure, which is moved and scaled
 * @returns {{ in: () => void, out: () => void, reset: () => void, fit: () => void }} the buttons' actions, and
 *   fit to size the box again
 */
export function attachZoom(box, inner) {
  const view = { s: 1, x: 0, y: 0 }; // scale, and the figure's offset in px
  const pointers = new Map();
  let start = null;
  let lastTap = 0;
  let multi = false; // two fingers have been down in this gesture: its end is not a tap
  const size = () => ({
    bw: box.clientWidth,
    bh: box.clientHeight,
    cw: inner.offsetWidth * view.s,
    ch: inner.offsetHeight * view.s,
  });
  const apply = () => {
    const { bw, bh, cw, ch } = size();
    view.x = cw <= bw ? (bw - cw) / 2 : clamp(view.x, bw - cw, 0);
    view.y = ch <= bh ? 0 : clamp(view.y, bh - ch, 0);
    inner.style.transform = `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.s.toFixed(3)})`;
    box.dataset.scale = view.s.toFixed(2);
    box.dataset.x = view.x.toFixed(0);
    box.dataset.y = view.y.toFixed(0);
  };
  const zoomAt = (s, px, py) => {
    s = clamp(s, MIN_SCALE, MAX_SCALE);
    view.x = px - (px - view.x) * (s / view.s);
    view.y = py - (py - view.y) * (s / view.s);
    view.s = s;
    apply();
  };
  const local = (e) => {
    const rect = box.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const begin = () => {
    const p = Array.from(pointers.values());
    start =
      p.length === 2
        ? {
            s: view.s,
            x: view.x,
            y: view.y,
            d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1,
            mx: (p[0].x + p[1].x) / 2,
            my: (p[0].y + p[1].y) / 2,
          }
        : p.length === 1
          ? { s: view.s, x: view.x, y: view.y, px: p[0].x, py: p[0].y }
          : null;
  };
  box.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, local(e));
    try {
      box.setPointerCapture(e.pointerId);
    } catch (err) {
      /* fine without it */
    }
    if (pointers.size > 1) multi = true;
    begin();
  });
  box.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !start) return;
    pointers.set(e.pointerId, local(e));
    const p = Array.from(pointers.values());
    if (p.length === 2 && start.d) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const mx = (p[0].x + p[1].x) / 2;
      const my = (p[0].y + p[1].y) / 2;
      const s = clamp(start.s * (d / start.d), MIN_SCALE, MAX_SCALE);
      view.x = mx - (start.mx - start.x) * (s / start.s);
      view.y = my - (start.my - start.y) * (s / start.s);
      view.s = s;
      apply();
    } else if (p.length === 1 && start.px !== undefined) {
      view.x = start.x + p[0].x - start.px;
      view.y = start.y + p[0].y - start.py;
      apply();
    }
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const was = pointers.size;
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    const still = start && start.px !== undefined && Math.hypot(p.x - start.px, p.y - start.py) < TAP_PX;
    if (was === 1 && !multi && still) {
      // a tap: two in a row put it back
      const t = Date.now();
      if (t - lastTap < DOUBLE_TAP_MS) {
        view.s = 1;
        view.x = 0;
        view.y = 0;
        apply();
        lastTap = 0;
      } else lastTap = t;
    }
    if (!pointers.size) multi = false;
    begin();
  };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(view.s * (e.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM), p.x, p.y);
    },
    { passive: false },
  );
  const fit = () => {
    const most = Math.round(window.innerHeight * MAX_BOX_SHARE);
    box.style.height = Math.max(MIN_BOX_PX, Math.min(inner.offsetHeight, most)) + 'px';
    apply();
  };
  fit();
  return {
    in: () => zoomAt(view.s * BUTTON_ZOOM, box.clientWidth / 2, box.clientHeight / 2),
    out: () => zoomAt(view.s / BUTTON_ZOOM, box.clientWidth / 2, box.clientHeight / 2),
    reset: () => {
      view.s = 1;
      view.x = 0;
      view.y = 0;
      apply();
    },
    fit,
  };
}
