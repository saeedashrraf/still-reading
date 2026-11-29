/* Which site this page is, and how each site marks up a post. The adapters read a post off the site's own page;
 * this is the part that breaks when X or Facebook change their markup, and the report (report.js) is how to see
 * what they find. The tests can set the site with window.__srSite. */
import { feed } from './state.js';

const host = location.hostname.replace(/^(www|m|mobile|web)\./, '');
/** 'x', 'facebook', or null on any other site (the feed reader then does not start). */
export const site =
  window.__srSite || (/^(x|twitter)\.com$/.test(host) ? 'x' : /^facebook\.com$/.test(host) ? 'facebook' : null);

// characters of a post's text that name it when it has no link of its own
const KEY_TEXT_CHARS = 80;
// photos read from one post: X shows at most four
const MAX_IMAGES = 4;
// px: narrower pictures in a Facebook post are avatars, icons and reactions
const MIN_IMAGE_PX = 200;
// characters: shorter blocks are names, buttons and labels, not the text of a Facebook post
const MIN_TEXT_CHARS = 40;

// an element's text as shown, with no-break spaces made plain, or ''
const txt = (el) => (el ? (el.innerText || el.textContent || '').replace(/ /g, ' ').trim() : '');

// The video in a post: a direct file can be played here; a stream (blob:) can only be mirrored from the site's own
// player.
function videoOf(a, own) {
  const v = Array.from(a.querySelectorAll('video')).filter(own || (() => true))[0];
  if (v) {
    const src = v.currentSrc || v.src || '';
    return { poster: v.poster || '', src: /^(blob:|$)/.test(src) ? '' : src, gif: /tweet_video/.test(src) };
  }
  const ph = a.querySelector('[data-testid="videoPlayer"], [data-testid="videoComponent"]');
  if (!ph) return null;
  const im = ph.querySelector('img');
  return { poster: im ? im.currentSrc || im.src : '', src: '', gif: false };
}

// Each adapter: name, as shown to the reader; moreSel, the site's own "Show more" link (X only); posts(), the posts'
// elements in order; read(node), the post as a Post, null to pass it over, or 'later' while it opens.
const ADAPTERS = {
  x: {
    name: 'X',
    moreSel: '[data-testid="tweet-text-show-more-link"]',
    posts: () => {
      const strict = document.querySelectorAll('article[data-testid="tweet"]');
      return strict.length ? strict : document.querySelectorAll('article');
    },
    read(a) {
      const timeEl = a.querySelector('time[datetime]');
      if (!timeEl) {
        skip('no time (advert?)');
        return null;
      } // adverts carry no time
      if (a.closest('[data-testid="placementTracking"]')) {
        skip('advert');
        return null;
      }
      let texts = a.querySelectorAll('[data-testid="tweetText"]');
      // the text block carries a language even if its label changes
      if (!texts.length) texts = a.querySelectorAll('div[lang]');
      const lines = txt(a.querySelector('[data-testid="User-Name"]'))
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const handle = (txt(a.querySelector('[data-testid="User-Name"]')).match(/@\w+/) || [''])[0];
      const link = timeEl.closest('a[href*="/status/"]');
      const text = txt(texts[0]);
      return {
        key: link ? link.getAttribute('href') : handle + '|' + text.slice(0, KEY_TEXT_CHARS),
        url: link ? link.href : '',
        author: lines[0] || handle,
        handle,
        time: timeEl.getAttribute('datetime'),
        text,
        quote: texts.length > 1 ? txt(texts[1]) : '',
        images: Array.from(a.querySelectorAll('[data-testid="tweetPhoto"] img'))
          .filter((im) => !im.closest('[data-testid="videoPlayer"], [data-testid="videoComponent"]'))
          .map((im) => im.currentSrc || im.src)
          .filter(Boolean)
          .slice(0, MAX_IMAGES)
          .map((src) => ({ src, full: src.replace(/([?&]name=)[^&]+/, '$1large') })),
        video: videoOf(a),
        context: txt(a.querySelector('[data-testid="socialContext"]')),
        more: !!a.querySelector('[data-testid="tweet-text-show-more-link"]'),
      };
    },
  },
  facebook: {
    name: 'Facebook',
    posts: () =>
      document.querySelectorAll(
        'div[role="feed"] div[role="article"], div[role="main"] div[role="article"][aria-posinset]',
      ),
    read(a) {
      if (a.parentElement && a.parentElement.closest('div[role="article"]')) return null; // a comment under a post
      const msg = a.querySelector(
        '[data-ad-preview="message"], [data-ad-comet-preview="message"], [data-ad-rendering-role="story_message"]',
      );
      if (msg && !a.__srOpened) {
        // long posts are cut short behind a button: open it once and read the post on the next pass
        a.__srOpened = true;
        const more = Array.from(msg.querySelectorAll('[role="button"]')).find((b) =>
          /^(see more|mehr anzeigen)$/i.test(txt(b)),
        );
        if (more) {
          more.click();
          return 'later';
        }
      }
      const own = (el) => el.closest('div[role="article"]') === a;
      let text = txt(msg);
      if (!text) {
        const cands = Array.from(a.querySelectorAll('div[dir="auto"]'))
          .filter(own)
          .map(txt)
          .filter((s) => s.length >= MIN_TEXT_CHARS);
        text = cands.sort((p, q) => q.length - p.length)[0] || '';
      }
      const author = txt(a.querySelector('[data-ad-rendering-role="profile_name"], h2, h3, h4')).split('\n')[0];
      const link = Array.from(
        a.querySelectorAll(
          'a[href*="/posts/"], a[href*="/permalink"], a[href*="story_fbid"], a[href*="/videos/"], a[href*="/reel/"], a[href*="/photo"]',
        ),
      ).filter(own)[0];
      let url = '';
      if (link) {
        try {
          const u = new URL(link.getAttribute('href'), location.origin);
          u.searchParams.delete('__cft__[0]');
          u.searchParams.delete('__tn__');
          url = u.href;
        } catch (e) {
          /* no link */
        }
      }
      return {
        key: url
          ? url.split('?')[0] + (url.includes('story_fbid') ? url : '')
          : author + '|' + text.slice(0, KEY_TEXT_CHARS),
        url,
        author,
        handle: '',
        time: '',
        text,
        quote: '',
        images: Array.from(a.querySelectorAll('img'))
          .filter((im) => own(im) && Math.max(im.naturalWidth, im.width) >= MIN_IMAGE_PX)
          .map((im) => im.currentSrc || im.src)
          .filter(Boolean)
          .slice(0, MAX_IMAGES)
          .map((src) => ({ src, full: src })),
        video: videoOf(a, own),
        context: '',
        more: false,
      };
    },
  },
};
/** The adapter for this site. */
export const A = ADAPTERS[site];
/** The feed reader's version, shown in the report. */
export const VERSION = '0.3.1';

/** Counts a post passed over, for the report. @param {string} why the reason, in a few words */
export function skip(why) {
  feed.skips[why] = (feed.skips[why] || 0) + 1;
}
