/* The full text of a post the site has cut short: open it on the site, read the rest, come back. */
import core from '../core/index.js';
import { A } from './sites.js';
import { MU, OVERHEAD, renderText, stepTo } from './posts.js';
import { closeMini, showAlt } from './rework.js';
import { harvest } from './harvest.js';
import { liveNode } from './media.js';
import { feed } from './state.js';

// Fetching the rest: look for the full text every LOOK_MS, LOOKS times (six seconds); then wait up to
// BACK_WAITS x BACK_MS (five seconds) for the site to come back to the feed, and SETTLE_MS more before reading it.
const LOOK_MS = 200;
const LOOKS = 30;
const BACK_MS = 100;
const BACK_WAITS = 50;
const SETTLE_MS = 500;

function readSafe(node) {
  try {
    const q = A.read(node);
    return q && q !== 'later' ? q : null;
  } catch (e) {
    return null;
  }
}
function setText(p, text) {
  p.text = text;
  p.more = false;
  p.alts = {};
  if (feed.mini && feed.mini.p === p) closeMini();
  showAlt(p, null);
  const m = core.measure(text);
  p.words = m.words;
  p.expected = OVERHEAD + Math.exp(MU) * m.load;
  renderText(p);
  if (feed.at && feed.posts[feed.at.pi] === p) stepTo(feed.at.pi, Math.min(feed.at.si, p.steps.length - 1), null);
}
export function expandPost(p, line, btn) {
  const fail = (why) => {
    btn.disabled = false;
    btn.textContent = 'Show the full post';
    line.lastChild.textContent = why;
  };
  const node = liveNode(p);
  const link = node && A.moreSel && node.querySelector(A.moreSel);
  if (!link)
    return fail(
      node
        ? ' ' + A.name + ' offers no way to open the rest of this post from here.'
        : ' ' +
            A.name +
            ' has unloaded this post. Scroll back to it in the original layout, or open it on ' +
            A.name +
            '.',
    );
  const home = location.pathname;
  const before = p.text.length;
  feed.hold = true; // the site may switch to the post's own page for a moment: leave the feed as it is meanwhile
  btn.disabled = true;
  btn.textContent = 'Getting the rest…';
  link.click();
  let tries = 0;
  const id = setInterval(() => {
    tries++;
    let full = '';
    for (const n of A.posts()) {
      const q = readSafe(n);
      if (q && q.key === p.key && !q.more && q.text.length >= before) {
        full = q.text;
        break;
      }
    }
    if (!full && tries < LOOKS) return;
    clearInterval(id);
    if (location.pathname !== home) history.back();
    let waits = 0;
    const backId = setInterval(() => {
      if (location.pathname === home || ++waits > BACK_WAITS) {
        clearInterval(backId);
        feed.path = location.pathname;
        setTimeout(() => {
          feed.hold = false;
          harvest();
        }, SETTLE_MS);
      }
    }, BACK_MS);
    if (!full) return fail(' The rest did not arrive. Try again, or open it on ' + A.name + '.');
    setText(p, full);
    line.remove();
  }, LOOK_MS);
}
