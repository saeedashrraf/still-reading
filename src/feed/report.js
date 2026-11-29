/* When nothing shows: a report of what the feed reader can see on the page (counts of the elements the adapters
 * look for, why posts were passed over, the last error), to send for a fix. It holds no text of any post. */
import { A, VERSION, site } from './sites.js';
import { saved } from './storage.js';
import { el, shadow } from './view.js';
import { harvest, setShowing } from './harvest.js';
import { feed } from './state.js';

const BROWSER_CHARS = 110; // characters of the browser's name and version: enough to tell which browser

/** The report, as plain lines. @returns {string} */
export function report() {
  const q = (sel) => document.querySelectorAll(sel).length;
  const lines = [
    'Still Reading? feed ' + VERSION,
    'site: ' + A.name + ', page: ' + location.pathname,
    'browser: ' + navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, BROWSER_CHARS),
  ];
  if (site === 'x')
    lines.push(
      `article: ${q('article')}`,
      `tweet articles: ${q('article[data-testid="tweet"]')}`,
      `tweet texts: ${q('[data-testid="tweetText"]')}`,
      `times: ${q('time[datetime]')}`,
      `timeline cells: ${q('[data-testid="cellInnerDiv"]')}`,
      `spinners: ${q('[role="progressbar"]')}`,
      `login form: ${q('input[autocomplete="username"], a[href="/login"], a[href="/i/flow/login"]')}`,
    );
  else
    lines.push(
      `feeds: ${q('div[role="feed"]')}`,
      `articles: ${q('div[role="article"]')}`,
      `numbered articles: ${q('div[role="article"][aria-posinset]')}`,
      `message blocks: ${q('[data-ad-preview="message"], [data-ad-comet-preview="message"], [data-ad-rendering-role="story_message"]')}`,
      `login form: ${q('input[name="email"], form[action*="login"]')}`,
    );
  lines.push(
    'posts read: ' + feed.posts.length,
    'passed over: ' +
      (Object.keys(feed.skips)
        .map((k) => k + ' ' + feed.skips[k])
        .join(', ') || 'none'),
    'last error: ' + (feed.lastErr || 'none'),
    'reader on: ' + (saved.on && feed.showing),
  );
  return lines.join('\n');
}
/** Looks for posts once more; when there are still none, shows the report with a way to copy it. */
export function openReport() {
  harvest();
  if (feed.posts.length) return setShowing(true);
  const text = report();
  const box = el('div', 'card');
  box.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:2147483600;max-height:70vh;box-shadow:0 -4px 24px rgba(0,0,0,.3);background:#FFFFFF;color:#15181D;font:400 15px/1.45 "Segoe UI",system-ui,-apple-system,Arial,sans-serif';
  box.dataset.id = 'report';
  const pre = el('pre', '', text);
  pre.style.cssText =
    'white-space:pre-wrap;overflow-wrap:anywhere;font:400 13px/1.5 ui-monospace,Menlo,Consolas,monospace;margin:0 0 14px;color:#15181D';
  const row = el('div', 'row');
  const copy = el('button', 'btn cta', 'Copy this report');
  copy.type = 'button';
  copy.addEventListener('click', () => {
    const done = () => {
      copy.textContent = 'Copied';
    };
    try {
      navigator.clipboard.writeText(text).then(done, () => {
        getSelection().selectAllChildren(pre);
      });
    } catch (e) {
      getSelection().selectAllChildren(pre);
    }
  });
  const close = el('button', 'btn', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => box.remove());
  row.append(copy, close);
  box.append(
    el('h2', '', 'The reader found no posts here'),
    el('p', '', 'This is what it can see on the page. Send it to Claude to get it fixed.'),
    pre,
    row,
  );
  const old = shadow.querySelector('[data-id="report"]');
  if (old) old.remove();
  shadow.appendChild(box);
}
