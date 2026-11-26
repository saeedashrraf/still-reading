/* Getting more posts: move the site's own page down so that it loads them. */
import { A } from './sites.js';
import { endNote, root } from './view.js';
import { harvest } from './harvest.js';
import { feed } from './state.js';

/* ---------- getting more posts: move the site's own page down so that it loads them ---------- */
let pumping = false;
export function pump() {
  if (pumping || root.hidden || feed.hold) return;
  pumping = true;
  const want = feed.posts.length + 6;
  let steps = 0;
  const id = setInterval(() => {
    window.scrollBy(0, Math.round(window.innerHeight * 0.9));
    harvest();
    steps++;
    if (feed.posts.length >= want || steps >= 14) {
      clearInterval(id);
      pumping = false;
      if (feed.posts.length < want && steps >= 14)
        endNote.textContent =
          A.name + ' has not loaded more posts. Scroll again in a moment, or switch to the original layout.';
    }
  }, 280);
}
