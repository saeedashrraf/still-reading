/* Sheets: the card that slides up from the bottom, the "Still reading?" question (the feed reader's probe), the
 * summary of the visit, and moving to a post. Time spent on a sheet is not counted as time on a post. */
import core from '../core/index.js';
import { el, scroller, sheetEl } from './view.js';
import { setShowing } from './harvest.js';
import { tick } from './track.js';
import { COOLDOWN, SKIM_COOLDOWN, feed, now } from './state.js';

// a post you move to is scrolled to this share of the column's height from the top
const POST_LEAD = 0.2;

/**
 * Opens a sheet, in place of any open one, and focuses its first button.
 * @param {string} title @param {string} body a line under the title, or ''
 * @param {{ id: string, label: string, primary?: boolean, run: () => void }[]} buttons id: the data-id the tests use
 * @param {HTMLElement} [list] shown between the line and the buttons
 */
export function openSheet(title, body, buttons, list) {
  sheetEl.textContent = '';
  const card = el('div', 'card');
  const inn = el('div', 'in');
  const h = el('h2', '', title);
  h.id = 'srf-title';
  sheetEl.setAttribute('aria-labelledby', 'srf-title');
  inn.appendChild(h);
  if (body) inn.appendChild(el('p', '', body));
  if (list) inn.appendChild(list);
  const row = el('div', 'row' + (buttons.length === 1 ? ' one' : buttons.length > 2 ? ' many' : ''));
  buttons.forEach((b) => {
    const btn = el('button', 'btn' + (b.primary ? ' cta' : ''), b.label);
    btn.type = 'button';
    btn.dataset.id = b.id;
    btn.addEventListener('click', b.run);
    row.appendChild(btn);
  });
  inn.appendChild(row);
  card.appendChild(inn);
  sheetEl.appendChild(card);
  sheetEl.hidden = false;
  const first = row.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
/** Closes the sheet and starts the current post's clock again. */
export function closeSheet() {
  sheetEl.hidden = true;
  feed.lastT = now();
  scroller.focus({ preventScroll: true });
}

/** Asks "Still reading?" after a run of posts that went by too fast; "I zoned out" offers to go back to where the
 *  run started. @param {number} k the post the run ended at */
export function ask(k) {
  const first = feed.run[0];
  const n = feed.run.length;
  feed.lastAsk = k;
  feed.run = [];
  const entry = { at: k, n, answer: null };
  feed.asked.push(entry);
  openSheet(
    'Still reading?',
    `The last ${n} posts each went by in less than a third of the time it takes to read them.`,
    [
      {
        id: 'skim',
        label: 'Skimming on purpose',
        run: () => {
          entry.answer = 'skim';
          feed.cooldown = SKIM_COOLDOWN;
          closeSheet();
        },
      },
      {
        id: 'zoned',
        label: 'I zoned out',
        primary: true,
        run: () => {
          entry.answer = 'zoned';
          feed.cooldown = COOLDOWN;
          openSheet('What now?', `It started ${n} posts back.`, [
            {
              id: 'back',
              label: 'Back to where it started',
              primary: true,
              run: () => {
                closeSheet();
                goTo(first);
              },
            },
            { id: 'stop', label: 'Stop for now', run: openStop },
          ]);
        },
      },
    ],
  );
}

// The visit so far, for "Stop for now".
function openStop() {
  const judged = feed.posts.filter((p) => p.state === 'read' || p.state === 'fast');
  const read = judged.filter((p) => p.state === 'read').length;
  const secs = (now() - feed.started) / 1000;
  openSheet(
    'This visit',
    `${core.fmtClock(secs)} here. ${judged.length} posts went by, and ${read} of them stayed on screen long enough to be read. Closing the tab is up to you.`,
    [
      { id: 'resume', label: 'Keep reading', run: closeSheet },
      {
        id: 'original',
        label: 'Original layout',
        run: () => {
          closeSheet();
          setShowing(false);
        },
      },
    ],
  );
}

/** Scrolls to post i, kept within the column, near the top of the view. @param {number} i */
export function goTo(i) {
  const p = feed.posts[Math.max(0, Math.min(feed.posts.length - 1, i))];
  if (!p) return;
  scroller.scrollTop = Math.max(0, p.el.offsetTop - scroller.clientHeight * POST_LEAD);
  tick();
}
