/* Holding a word: a press of half a second on a word in the text shows its translation in a small bubble beside it,
 * with a button that saves the pair to the words to learn. Also the list of saved words, for a sheet. The same in
 * the article and feed readers, which style its classes (wb, wb-word, wb-mean, wl, wl-row) and say what translating
 * and saving mean. */
import { cleanWord, wordsText } from './words.js';

const HOLD_MS = 400; // how long a press has to last; shorter is a tap
const SLIP_PX = 10; // a finger that moves further than this is scrolling, not holding
const BUBBLE_GAP_PX = 10; // between the word and the bubble
const NO_SETUP = 'Turn on Translate once first, to choose the two languages.';
const FAILED = 'This word could not be translated.';

/**
 * The word under a point, inside an element of plain text.
 * @param {Element} target @param {number} x @param {number} y viewport coordinates
 * @returns {{ word: string, box: DOMRect } | null}
 */
export function wordAt(target, x, y) {
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const found of node.data.matchAll(/\S+/g)) {
      range.setStart(node, found.index);
      range.setEnd(node, found.index + found[0].length);
      for (const box of range.getClientRects()) {
        if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
          const word = cleanWord(found[0]);
          return word ? { word, box } : null;
        }
      }
    }
  }
  return null;
}

/**
 * Watches an element for held words.
 * @param {object} o
 * @param {Element} o.on the element whose text can be held
 * @param {Element} o.layer where the bubble is put (it is placed by viewport coordinates)
 * @param {(tag: string, cls?: string, text?: string) => HTMLElement} o.el the program's element maker
 * @param {(target: Element) => Element | null} o.textOf the piece of text a press landed in, or null to ignore it
 * @param {(word: string) => Promise<string | null>} o.translate the word's meaning; null when no languages are
 *   chosen or their pack is not here yet
 * @param {(word: string) => boolean} o.isSaved @param {(word: string, meaning: string) => void} o.onSave
 */
export function holdWords(o) {
  let timer = 0;
  let start = null;
  let bubble = null;
  let swallow = false; // the click and the menu that follow a hold are not for the page
  const close = () => {
    if (bubble) bubble.remove();
    bubble = null;
  };
  const cancel = () => {
    clearTimeout(timer);
    timer = 0;
  };
  const show = ({ word, box }) => {
    close();
    bubble = o.el('div', 'wb');
    bubble.id = 'wb';
    const mean = o.el('span', 'wb-mean', '…');
    const save = o.el('button', 'wb-save', 'Save');
    save.type = 'button';
    save.hidden = true;
    bubble.append(o.el('span', 'wb-word', word), mean, save);
    o.layer.appendChild(bubble);
    const mine = bubble;
    // above the word when there is room, else below; kept inside the screen. Done again once the meaning is in,
    // because the bubble grows with it.
    const place = () => {
      mine.style.left = '0px';
      const size = mine.getBoundingClientRect();
      const above = box.top - size.height - BUBBLE_GAP_PX;
      mine.style.top = (above > BUBBLE_GAP_PX ? above : box.bottom + BUBBLE_GAP_PX) + 'px';
      const left = box.left + box.width / 2 - size.width / 2;
      mine.style.left = Math.max(8, Math.min(window.innerWidth - size.width - 8, left)) + 'px';
    };
    place();
    Promise.resolve()
      .then(() => o.translate(word))
      .then(
        (meaning) => meaning || NO_SETUP,
        () => FAILED,
      )
      .then((meaning) => {
        if (bubble !== mine) return;
        if (meaning === NO_SETUP || meaning === FAILED) {
          mean.textContent = meaning;
          place();
          return;
        }
        mean.textContent = meaning;
        mean.dataset.done = '1';
        save.hidden = false;
        if (o.isSaved(word)) save.textContent = 'Saved';
        place();
        save.addEventListener('click', () => {
          o.onSave(word, meaning);
          save.textContent = 'Saved';
        });
      });
  };
  let held = null;
  const fire = () => {
    cancel();
    const found = held ? wordAt(held, start.x, start.y) : null;
    if (!found) return;
    swallow = true;
    show(found);
    // the browser may have begun selecting the word for its own menu
    const selection = document.getSelection ? document.getSelection() : null;
    if (selection && selection.removeAllRanges) selection.removeAllRanges();
  };
  o.on.addEventListener('pointerdown', (e) => {
    cancel();
    if (bubble && !(e.target.closest && e.target.closest('.wb'))) close();
    const text = e.isPrimary !== false && e.button === 0 ? o.textOf(e.target) : null;
    if (!text) return;
    start = { x: e.clientX, y: e.clientY };
    held = text;
    timer = setTimeout(fire, HOLD_MS);
  });
  o.on.addEventListener('pointermove', (e) => {
    if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLIP_PX) cancel();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) o.on.addEventListener(type, cancel);
  const stop = (e) => {
    // a phone's own long press asks for its menu before the hold is over: that is the hold
    if (e.type === 'contextmenu' && timer) fire();
    if (!swallow) return;
    if (e.type === 'click') swallow = false;
    e.preventDefault();
    e.stopPropagation();
  };
  o.on.addEventListener('click', stop, true);
  o.on.addEventListener('contextmenu', stop, true);
  o.on.addEventListener('scroll', close, true);
  return { close };
}

/**
 * The saved words as a list for a sheet, newest first, each with a button that takes it out, and a button that
 * copies them all (a word, a tab, its meaning on each line).
 * @param {object} o
 * @param {(tag: string, cls?: string, text?: string) => HTMLElement} o.el
 * @param {import('./words.js').LearnWord[]} o.words
 * @param {(entry: import('./words.js').LearnWord) => void} o.onRemove
 * @returns {HTMLElement}
 */
export function wordList(o) {
  const box = o.el('div', 'wl');
  box.id = 'wl';
  if (!o.words.length) {
    box.appendChild(o.el('p', 'wl-none', 'Hold a word in the text to see what it means, then save it here.'));
    return box;
  }
  for (const entry of o.words) {
    const row = o.el('div', 'wl-row');
    const out = o.el('button', 'wl-out', 'Remove');
    out.type = 'button';
    out.addEventListener('click', () => {
      o.onRemove(entry);
      row.remove();
    });
    row.append(o.el('b', '', entry.word), o.el('span', '', entry.meaning), out);
    box.appendChild(row);
  }
  const copy = o.el('button', 'btn', 'Copy all');
  copy.type = 'button';
  copy.id = 'wl-copy';
  copy.addEventListener('click', () => {
    const done = () => (copy.textContent = 'Copied');
    try {
      navigator.clipboard.writeText(wordsText(o.words)).then(done, () => (copy.textContent = 'Could not copy'));
    } catch (e) {
      copy.textContent = 'Could not copy';
    }
  });
  box.appendChild(copy);
  return box;
}
