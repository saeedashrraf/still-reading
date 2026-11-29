/* Pictures, videos and video frames: which elements of the page count as media (a frame only when it is a video
 * player from a known host), and how the reader draws a video or picture block. Pictures and frames load lazily;
 * starting a video stops the voice and leaves the sentence untimed. */
import { close } from './main.js';
import { state } from './state.js';
import { btn, el } from './view.js';
import { listenStop } from './voice.js';

// Pictures and videos are kept. A frame is kept only when it is a video player from a known host; any other frame is
// skipped.
const VIDEO_FRAME =
  /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/|dailymotion\.com\/embed\/|players\.brightcove\.net\/|cdn\.jwplayer\.com\/players\/|content\.jwplatform\.com\/players\/|streamable\.com\/e\/|embed\.ted\.com\/|rumble\.com\/embed\/|player\.twitch\.tv\/)/i;
/** The full address a frame loads, or '' when it has none that parses. @param {Element} e an iframe @returns {string} */
export const frameSrc = (e) => {
  const u = e.getAttribute('src') || e.getAttribute('data-src') || '';
  try {
    return new URL(u, location.href).href;
  } catch (x) {
    return '';
  }
};
/** Whether an element of the page is a picture, a video, or a video player frame from a known host.
 *  @param {Element} e @returns {boolean} */
export const isMedia = (e) =>
  e.tagName === 'IMG' || e.tagName === 'VIDEO' || (e.tagName === 'IFRAME' && VIDEO_FRAME.test(frameSrc(e)));
/** Draws a video block: in a player of the reader's own, in the page's player frame, or as a way back to the
 *  video on the page. @param {object} b a 'video' or 'frame' block from extract() @returns {HTMLElement} */
export function videoFigure(b) {
  const f = el('figure', 'vid');
  if (b.type === 'frame') {
    const fr = el('iframe');
    fr.src = b.src;
    fr.loading = 'lazy';
    fr.title = b.title || 'Video';
    fr.allow = 'fullscreen; encrypted-media; picture-in-picture';
    fr.allowFullscreen = true;
    fr.referrerPolicy = 'strict-origin-when-cross-origin';
    f.appendChild(fr);
  } else if (b.src) {
    const v = el('video');
    v.controls = true;
    v.playsInline = true;
    v.preload = 'metadata';
    if (b.poster) v.poster = b.poster;
    v.src = b.src;
    v.addEventListener('play', () => {
      if (state.speaking) listenStop();
      if (state.session) state.session.away = true;
    }); // watching is not reading: this sentence is not timed
    f.appendChild(v);
  } else {
    // the page plays it through its own player, which cannot be moved in here
    const out = btn('vid-out', 'Video', () => {
      const at = b.from;
      close();
      try {
        at.scrollIntoView({ block: 'center' });
      } catch (e) {
        /* the video has left the page: stay where the page was */
      }
    });
    if (b.poster)
      out.style.backgroundImage =
        'linear-gradient(rgba(21,24,29,.45),rgba(21,24,29,.45)),url("' + b.poster.replace(/["\\\n]/g, '') + '")';
    out.appendChild(el('small', '', "It plays in the page's own player. Tap to close the reader at the video."));
    f.appendChild(out);
  }
  if (b.text) f.appendChild(el('figcaption', '', b.text));
  return f;
}
/** Draws a picture block. @param {object} b an 'img' block from extract() @returns {HTMLElement} */
export function imageFigure(b) {
  const f = el('figure');
  const im = el('img');
  im.src = b.src;
  im.alt = b.alt;
  im.loading = 'lazy';
  im.referrerPolicy = 'no-referrer-when-downgrade';
  f.appendChild(im);
  if (b.text) f.appendChild(el('figcaption', '', b.text));
  return f;
}
