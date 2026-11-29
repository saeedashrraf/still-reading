/* Swiping and the wheel: any swipe or wheel gesture moves exactly one sentence; a tap marks or jumps.
 * initSwipe is called by main.js. */
import { app } from './state.js';
import { jumpTo, onBack, onNext, toggleNote } from './session.js';
import { page, scrollToCurrent } from './reader-view.js';

/* ---------- swiping: any swipe moves the page by exactly one sentence ---------- */
let drag = null;

export function initSwipe() {
  page.addEventListener('pointerdown', (e) => {
    if (!app.session || app.session.done || app.session.sheet) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      top: page.scrollTop,
      moved: false,
      touch: e.pointerType !== 'mouse',
      target: e.target,
    };
  });
  page.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.hypot(dx, dy) > 8) drag.moved = true;
    if (drag.moved && drag.touch && Math.abs(dy) > Math.abs(dx)) page.scrollTop = drag.top - dy * 0.55; // the page follows the thumb a little
  });
  page.addEventListener('pointerup', (e) => endDrag(e, false));
  page.addEventListener('pointercancel', (e) => endDrag(e, true));
  // Claim the drag, so the browser starts no scroll or fling of its own. A fling left running would swallow the next tap.
  page.addEventListener(
    'touchmove',
    (e) => {
      if (drag && drag.moved && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  page.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!app.session || app.session.done || app.session.sheet) return;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelAcc = 0;
        wheelLock = false;
      }, 160);
      if (wheelLock) return;
      wheelAcc += e.deltaY;
      if (wheelAcc > 30) {
        wheelLock = true;
        onNext();
      } else if (wheelAcc < -30) {
        wheelLock = true;
        onBack();
      }
    },
    { passive: false },
  );
}
function endDrag(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (!app.session || app.session.done || app.session.sheet) return;
  const dy = e.clientY - d.y;
  const dx = e.clientX - d.x;
  if (cancelled) return scrollToCurrent();
  if (d.touch && d.moved) {
    if (Math.abs(dy) > Math.abs(dx) && dy <= -28) return onNext();
    if (Math.abs(dy) > Math.abs(dx) && dy >= 28) return onBack();
    return scrollToCurrent();
  }
  if (!d.moved) {
    // a tap: mark the sentence you are on or one you have read; a sentence further down is a jump
    const el = d.target && d.target.closest ? d.target.closest('.chunk') : null;
    if (!el) return;
    const j = Number(el.dataset.i);
    if (j === app.session.cur || j <= app.session.maxSeen) toggleNote(j);
    else jumpTo(j);
  }
}

// Mouse wheel and trackpad: one sentence per gesture, however long the gesture runs on.
let wheelAcc = 0;
let wheelLock = false;
let wheelTimer = 0;
