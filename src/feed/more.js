/* Getting more posts: the site loads more only as its own page is scrolled, so the reader scrolls it, in steps,
 * behind the column, reading the posts as they come. */
import { A } from './sites.js';
import { endNote, root } from './view.js';
import { harvest } from './harvest.js';
import { feed } from './state.js';

const WANT_MORE = 6; // posts to wait for each time the column nears its end
const MAX_MOVES = 14; // moves of the site's page before giving up on more posts
const MOVE_SHARE = 0.9; // each move is this share of a screen, so the site sees every post go by
const MOVE_MS = 280; // ms between moves: time for the site to fetch and lay out what it loads

let pumping = false; // true while a round of moves is under way, so rounds do not overlap
/** Scrolls the site's page until WANT_MORE more posts have come, or says the site has stopped loading them. */
export function pump() {
  if (pumping || root.hidden || feed.hold) return;
  pumping = true;
  const want = feed.posts.length + WANT_MORE;
  let steps = 0;
  const id = setInterval(() => {
    window.scrollBy(0, Math.round(window.innerHeight * MOVE_SHARE));
    harvest();
    steps++;
    if (feed.posts.length >= want || steps >= MAX_MOVES) {
      clearInterval(id);
      pumping = false;
      if (feed.posts.length < want && steps >= MAX_MOVES)
        endNote.textContent =
          A.name + ' has not loaded more posts. Scroll again in a moment, or switch to the original layout.';
    }
  }, MOVE_MS);
}
