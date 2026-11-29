/* Photos and videos full screen inside the reader. A plain video file plays here; a video the site streams only
 * its own player can fetch, so that player runs underneath and its picture is mirrored here. */
import { A } from './sites.js';
import { el, scroller, viewer } from './view.js';
import { setShowing } from './harvest.js';
import { feed, now } from './state.js';

// px a finger must travel sideways for a swipe to the next or previous photo, so a tap is not a swipe
const SWIPE_PX = 40;
// ms to wait for a picture from the site's player before saying none is coming
const NO_PICTURE_MS = 4000;

let viewerClose = null; // what to tidy when the viewer closes, such as pausing the site's player
// Opens the viewer with a label, what to show, an optional footer, and what to do on closing.
function openViewer(label, stageChild, foot, onClose) {
  closeViewer();
  viewer.textContent = '';
  const top = el('div', 'top');
  const lab = el('span', '', label);
  const x = el('button', 'btn', 'Close');
  x.type = 'button';
  x.dataset.id = 'v-close';
  x.addEventListener('click', closeViewer);
  top.append(lab, x);
  const stage = el('div', 'stage');
  stage.appendChild(stageChild);
  viewer.append(top, stage);
  if (foot) viewer.appendChild(foot);
  viewer.hidden = false;
  viewerClose = onClose || null;
  x.focus({ preventScroll: true });
  return { lab, stage };
}
/** Closes the viewer, tidies what it opened, and starts the current post's clock again. */
export function closeViewer() {
  if (viewer.hidden) return;
  const fn = viewerClose;
  viewerClose = null;
  if (fn) {
    try {
      fn();
    } catch (e) {
      /* the site's player has gone: nothing to tidy */
    }
  }
  viewer.hidden = true;
  viewer.textContent = '';
  viewer.__keys = null;
  feed.lastT = now();
  scroller.focus({ preventScroll: true });
}

/** Shows a post's photos full screen, from photo k; a swipe, the arrow keys or the buttons go through them.
 *  @param {import('./state.js').Post} p @param {number} k */
export function openPhotos(p, k) {
  const n = p.images.length;
  const im = el('img');
  im.alt = '';
  const foot = el('div', 'foot');
  const show = (j) => {
    k = (j + n) % n;
    im.onerror = () => {
      im.onerror = null;
      im.src = p.images[k].src;
    }; // the large version is a guess: fall back to the one that loaded
    im.src = p.images[k].full || p.images[k].src;
    v.lab.textContent = (p.author || 'Photo') + (n > 1 ? ', photo ' + (k + 1) + ' of ' + n : '');
  };
  if (n > 1) {
    const prev = el('button', 'btn', 'Previous');
    prev.type = 'button';
    prev.dataset.id = 'v-prev';
    prev.addEventListener('click', () => show(k - 1));
    const next = el('button', 'btn', 'Next');
    next.type = 'button';
    next.dataset.id = 'v-next';
    next.addEventListener('click', () => show(k + 1));
    foot.append(prev, next);
  }
  const v = openViewer('', im, n > 1 ? foot : null);
  let x0 = null;
  v.stage.addEventListener('pointerdown', (e) => {
    x0 = e.clientX;
  });
  v.stage.addEventListener('pointerup', (e) => {
    if (x0 !== null && n > 1 && Math.abs(e.clientX - x0) > SWIPE_PX) show(k + (e.clientX < x0 ? 1 : -1));
    x0 = null;
  });
  viewer.__keys = (e) => {
    if (e.key === 'ArrowRight') show(k + 1);
    else if (e.key === 'ArrowLeft') show(k - 1);
  };
  show(k);
}

/** The post as it stands on the site right now, if the site still has it loaded.
 *  @param {import('./state.js').Post} p @returns {Element | null} */
export function liveNode(p) {
  if (p.node && p.node.isConnected) return p.node;
  for (const node of A.posts()) {
    let q = null;
    try {
      q = A.read(node);
    } catch (e) {
      q = null;
    }
    if (q && q !== 'later' && q.key === p.key) {
      p.node = node;
      return node;
    }
  }
  return null;
}

/** Plays a post's video full screen, or says why it cannot be played here. @param {import('./state.js').Post} p */
export function openVideo(p) {
  const foot = el('div', 'foot');
  const note = el('p', '', '');
  foot.appendChild(note);
  if (p.url) {
    const l = el('a', '', 'Open on ' + A.name);
    l.href = p.url;
    l.target = '_blank';
    l.rel = 'noopener';
    foot.appendChild(l);
  }
  const v = el('video');
  v.playsInline = true;
  v.autoplay = true;
  v.dataset.id = 'v-video';
  const label = (p.author || 'Video') + ', video';
  if (p.video.src) {
    // a plain file: this page can play it by itself
    v.src = p.video.src;
    v.controls = true;
    if (p.video.poster) v.poster = p.video.poster;
    openViewer(label, v, foot, () => v.pause());
    return;
  }
  // A stream only the site's own player can fetch: let that player run underneath, and show its picture here.
  const node = liveNode(p);
  const orig = node && node.querySelector('video');
  const capture = orig && (orig.captureStream || orig.mozCaptureStream);
  const showInSite = () => {
    closeViewer();
    setShowing(false);
    if (node) node.scrollIntoView({ block: 'center' });
  };
  const addSiteBtn = () => {
    if (!node) return;
    const b = el('button', 'btn', 'Show it in the original layout');
    b.type = 'button';
    b.dataset.id = 'v-site';
    b.addEventListener('click', showInSite);
    foot.appendChild(b);
  };
  if (!capture) {
    const msg = el('p', '', '');
    msg.style.cssText = 'max-width:24rem;padding:0 18px;text-align:center;font-size:1.05rem;line-height:1.5';
    msg.textContent = !node
      ? A.name + ' has unloaded this post, so its video cannot be played from here.'
      : !orig
        ? A.name + ' has not started its player for this video yet.'
        : 'This browser cannot show ' + A.name + "'s video stream inside the reader.";
    addSiteBtn();
    openViewer(label, msg, foot);
    return;
  }
  const wasMuted = orig.muted;
  node.scrollIntoView({ block: 'center' }); // sites pause videos that are off their own screen
  orig.muted = false;
  const start = () =>
    orig.play().catch(() => {
      orig.muted = true;
      note.textContent = 'Playing without sound: the browser wants a tap on the video first.';
      return orig.play().catch(() => {});
    });
  v.muted = true; // the sound comes from the site's player; this element only shows the picture
  try {
    v.srcObject = capture.call(orig);
  } catch (e) {
    v.srcObject = null;
  }
  note.textContent = 'Played by ' + A.name + "'s own player, shown here. Tap the picture to pause.";
  v.addEventListener('click', () => {
    if (orig.paused) {
      orig.muted = false;
      start();
    } else orig.pause();
  });
  addSiteBtn();
  openViewer(label, v, foot, () => {
    orig.pause();
    orig.muted = wasMuted;
    v.srcObject = null;
  });
  Promise.resolve(start()).then(() => v.play().catch(() => {}));
  setTimeout(() => {
    if (!viewer.hidden && viewerClose && !v.videoWidth)
      note.textContent = 'Nothing is coming through from ' + A.name + "'s player. Try the original layout.";
  }, NO_PICTURE_MS);
}
