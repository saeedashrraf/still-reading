/* Pinch to zoom and drag to move inside the box that holds a figure, with buttons for a mouse or a keyboard.
 * Used by the Draw sheet (help/figure.js). */
import { clamp } from '../util.js';

// Pinch to zoom, drag to move, inside the box that holds a figure. Buttons do the same for a mouse or a keyboard.
export function attachZoom(box, inner) {
  const Z = { s: 1, x: 0, y: 0 };
  const pts = new Map();
  let start = null;
  let lastTap = 0;
  let multi = false; // two fingers have been down in this gesture: its end is not a tap
  const size = () => ({
    bw: box.clientWidth,
    bh: box.clientHeight,
    cw: inner.offsetWidth * Z.s,
    ch: inner.offsetHeight * Z.s,
  });
  const apply = () => {
    const { bw, bh, cw, ch } = size();
    Z.x = cw <= bw ? (bw - cw) / 2 : clamp(Z.x, bw - cw, 0);
    Z.y = ch <= bh ? 0 : clamp(Z.y, bh - ch, 0);
    inner.style.transform = `translate(${Z.x.toFixed(1)}px, ${Z.y.toFixed(1)}px) scale(${Z.s.toFixed(3)})`;
    box.dataset.scale = Z.s.toFixed(2);
    box.dataset.x = Z.x.toFixed(0);
    box.dataset.y = Z.y.toFixed(0);
  };
  const zoomAt = (s, px, py) => {
    s = clamp(s, 0.5, 8);
    Z.x = px - (px - Z.x) * (s / Z.s);
    Z.y = py - (py - Z.y) * (s / Z.s);
    Z.s = s;
    apply();
  };
  const local = (e) => {
    const r = box.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const begin = () => {
    const p = Array.from(pts.values());
    start =
      p.length === 2
        ? {
            s: Z.s,
            x: Z.x,
            y: Z.y,
            d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1,
            mx: (p[0].x + p[1].x) / 2,
            my: (p[0].y + p[1].y) / 2,
          }
        : p.length === 1
          ? { s: Z.s, x: Z.x, y: Z.y, px: p[0].x, py: p[0].y }
          : null;
  };
  box.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, local(e));
    try {
      box.setPointerCapture(e.pointerId);
    } catch (err) {
      /* fine without it */
    }
    if (pts.size > 1) multi = true;
    begin();
  });
  box.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, local(e));
    const p = Array.from(pts.values());
    if (p.length === 2 && start.d) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const mx = (p[0].x + p[1].x) / 2;
      const my = (p[0].y + p[1].y) / 2;
      const s = clamp(start.s * (d / start.d), 0.5, 8);
      Z.x = mx - (start.mx - start.x) * (s / start.s);
      Z.y = my - (start.my - start.y) * (s / start.s);
      Z.s = s;
      apply();
    } else if (p.length === 1 && start.px !== undefined) {
      Z.x = start.x + p[0].x - start.px;
      Z.y = start.y + p[0].y - start.py;
      apply();
    }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    const was = pts.size;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (was === 1 && !multi && start && start.px !== undefined && Math.hypot(p.x - start.px, p.y - start.py) < 6) {
      // a tap: two in a row put it back
      const t = Date.now();
      if (t - lastTap < 350) {
        Z.s = 1;
        Z.x = 0;
        Z.y = 0;
        apply();
        lastTap = 0;
      } else lastTap = t;
    }
    if (!pts.size) multi = false;
    begin();
  };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(Z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
    },
    { passive: false },
  );
  const fit = () => {
    box.style.height = Math.max(120, Math.min(inner.offsetHeight, Math.round(window.innerHeight * 0.44))) + 'px';
    apply();
  };
  fit();
  return {
    in: () => zoomAt(Z.s * 1.4, box.clientWidth / 2, box.clientHeight / 2),
    out: () => zoomAt(Z.s / 1.4, box.clientWidth / 2, box.clientHeight / 2),
    reset: () => {
      Z.s = 1;
      Z.x = 0;
      Z.y = 0;
      apply();
    },
    fit,
  };
}
