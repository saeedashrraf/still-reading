/* Kept posts: keeping a post, the list of kept posts and downloading them as notes. They are kept with the saved
 * settings (storage.js), so they stay in this browser. */
import core from '../core/index.js';
import { A } from './sites.js';
import { save, saved } from './storage.js';
import { el, shadow } from './view.js';
import { SOUND } from './sound.js';
import { refresh } from './harvest.js';
import { closeSheet, openSheet } from './sheets.js';

const KEPT_CHARS = 2000; // characters of a post's text kept, to keep the saved settings small
const PREVIEW_CHARS = 220; // characters of each kept post shown in the list

/** Keeps a post, or lets it go when it is kept. @param {import('./state.js').Post} p @param {HTMLElement} btn its Keep
 *  button */
export function toggleKeep(p, btn) {
  const i = saved.kept.findIndex((k) => k.key === p.key);
  if (i < 0) SOUND.mark();
  if (i >= 0) saved.kept.splice(i, 1);
  else
    saved.kept.push({
      key: p.key,
      url: p.url,
      author: p.author,
      handle: p.handle,
      text: p.text.slice(0, KEPT_CHARS),
      site: A.name,
      at: Date.now(),
    });
  const on = i < 0;
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? 'Kept' : 'Keep';
  p.el.classList.toggle('is-kept', on);
  save();
  refresh();
}
/** The kept posts as Markdown notes, each quoted with its author, site, day and link. @returns {string} */
export function keptMarkdown() {
  const out = ['# Kept posts', ''];
  for (const k of saved.kept) {
    out.push('> ' + k.text.replace(/\n/g, '\n> '));
    out.push(
      '',
      '— ' +
        [k.author, k.handle, k.site, new Date(k.at).toISOString().slice(0, 10)].filter(Boolean).join(', ') +
        (k.url ? ' ' + k.url : ''),
      '',
    );
  }
  return out.join('\n');
}
/** Opens the list of kept posts, with the download. */
export function openKept() {
  if (!saved.kept.length)
    return openSheet('Kept posts', 'Nothing kept yet. Keep is under every post, and kept posts stay in this browser.', [
      { id: 'close', label: 'Back to the feed', primary: true, run: closeSheet },
    ]);
  const ul = el('ul');
  for (const k of saved.kept.slice().reverse()) {
    const li = el(
      'li',
      '',
      k.text.length > PREVIEW_CHARS ? k.text.slice(0, PREVIEW_CHARS) + '…' : k.text || '(no text)',
    );
    li.appendChild(el('small', '', [k.author, k.site].filter(Boolean).join(', ')));
    ul.appendChild(li);
  }
  openSheet(
    'Kept posts',
    'These stay in this browser until you remove them.',
    [
      {
        id: 'download',
        label: 'Download as notes',
        primary: true,
        run: () => {
          const a = el('a');
          a.href = URL.createObjectURL(new Blob([keptMarkdown()], { type: 'text/markdown' }));
          a.download = 'kept-posts-' + core.dayStamp(new Date()) + '.md';
          shadow.appendChild(a);
          a.click();
          a.remove();
        },
      },
      { id: 'close', label: 'Back to the feed', run: closeSheet },
    ],
    ul,
  );
}
