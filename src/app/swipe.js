/* Swiping and the wheel: any swipe or wheel gesture moves exactly one chunk, however far or long it runs; a tap
 * marks a chunk or jumps to it. The page never scrolls freely while reading. initSwipe is called by main.js. */
import { app } from './state.js';
import { jumpTo, onBack, onNext, toggleNote } from './session.js';
import { page, scrollToCurrent } from './reader-view.js';

// px a pointer must travel before a press counts as a drag rather than a tap
const DRAG_START_PX = 8;
// how far the page follows a vertical drag, as a share of the thumb's travel: enough to feel it move
const FOLLOW_SHARE = 0.55;
// px of vertical travel that make a swipe a move to the next or previous chunk
const SWIPE_PX = 28;
// wheel travel (deltaY units) that makes one move
const WHEEL_STEP = 30;
// ms without wheel events after which a gesture is over and the next one may move again
const WHEEL_IDLE_MS = 160;

let drag = null;
let wheelAcc = 0;
let wheelLock = false;
let wheelTimer = 0;

/** Listen for pointer, touch and wheel gestures on the page. */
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
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_START_PX) drag.moved = true;
    // the page follows the thumb a little
    if (drag.moved && drag.touch && Math.abs(dy) > Math.abs(dx)) page.scrollTop = drag.top - dy * FOLLOW_SHARE;
  });
  page.addEventListener('pointerup', (e) => endDrag(e, false));
  page.addEventListener('pointercancel', (e) => endDrag(e, true));
  // Claim the drag, so the browser starts no scroll or fling of its own. A fling left running would swallow the
  // next tap.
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
      }, WHEEL_IDLE_MS);
      if (wheelLock) return;
      wheelAcc += e.deltaY;
      if (wheelAcc > WHEEL_STEP) {
        wheelLock = true;
        onNext();
      } else if (wheelAcc < -WHEEL_STEP) {
        wheelLock = true;
        onBack();
      }
    },
    { passive: false },
  );
}
// a drag or tap has ended: move, mark, jump, or put the page back where it was
function endDrag(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  const start = drag;
  drag = null;
  if (!app.session || app.session.done || app.session.sheet) return;
  const dy = e.clientY - start.y;
  const dx = e.clientX - start.x;
  if (cancelled) return scrollToCurrent();
  if (start.touch && start.moved) {
    if (Math.abs(dy) > Math.abs(dx) && dy <= -SWIPE_PX) return onNext();
    if (Math.abs(dy) > Math.abs(dx) && dy >= SWIPE_PX) return onBack();
    return scrollToCurrent();
  }
  if (!start.moved) {
    // a tap: mark the chunk you are on or one you have read; a chunk further down is a jump
    const chunk = start.target && start.target.closest ? start.target.closest('.chunk') : null;
    if (!chunk) return;
    const j = Number(chunk.dataset.i);
    if (j === app.session.cur || j <= app.session.maxSeen) toggleNote(j);
    else jumpTo(j);
  }
}
