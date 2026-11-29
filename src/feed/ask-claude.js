/* Asking Claude about a post: the sheet of choices, opening Claude itself with the request filled in (the reader's
 * subscription, in a tab or an Android app), and entering an API key. The key is stored by claude.js in extension
 * or userscript-manager storage, never in the page's own, and is sent only to api.anthropic.com. */
import { save, saved } from './storage.js';
import { CLAUDE_WINDOW, KINDS, claudeUrl, getKey, keyWhere, promptFor, setKey } from './claude.js';
import { el, shadow } from './view.js';
import { paintMini, runClaude, showAlt } from './rework.js';
import { closeSheet, openSheet } from './sheets.js';
import { feed } from './state.js';

// On Android, Claude can open in another app, so that the phone's own split screen or pop-up window can show it beside
// the feed.
const ANDROID = window.__srAndroid !== undefined ? !!window.__srAndroid : /Android/i.test(navigator.userAgent);
// where Claude can open, and the Android app that opens each
const PLACES = ANDROID ? ['tab', 'app', 'chrome'] : ['tab'];
const PLACE_NAME = { tab: 'a browser tab', app: 'the Claude app', chrome: 'Chrome' };
const PLACE_PKG = { app: 'com.anthropic.claude', chrome: 'com.android.chrome' };
// a pasted key shorter than this is a slip, not an Anthropic key
const MIN_KEY_LENGTH = 20;
// px: the popup's left edge stands this far left of the screen's right edge (its width and a margin)
const POPUP_FROM_RIGHT_PX = 460;
// px: the screen width assumed when the browser does not give one
const ASSUMED_SCREEN_PX = 1200;
const placeNow = () => (PLACES.includes(saved.claudeIn) ? saved.claudeIn : 'tab');
// An Android link that asks one particular app to open the address.
const intentUrl = (url, pkg) =>
  'intent://' + url.replace(/^https:\/\//, '') + '#Intent;scheme=https;package=' + pkg + ';end';

/** With the reader's Claude subscription: opens Claude itself with the request filled in (and on the clipboard).
 *  Nothing is sent from this page; the answer is read there, or brought back with a paste.
 *  @param {import('./state.js').Post} p @param {string} kind a key of KINDS */
export function sendToClaude(p, kind) {
  const url = claudeUrl(kind, p);
  const place = placeNow();
  let ok = false;
  if (place === 'tab') {
    // a small window beside the feed on a computer (440 by 720 px, at the right edge); a new tab on a phone
    try {
      ok = !!window.open(
        url,
        CLAUDE_WINDOW,
        'popup=yes,width=440,height=720,left=' +
          Math.max(0, (window.screen ? window.screen.availWidth : ASSUMED_SCREEN_PX) - POPUP_FROM_RIGHT_PX) +
          ',top=60',
      );
    } catch (e) {
      ok = false;
    }
  } else {
    // hand the address to the other app; this page stays where it is
    try {
      const a = el('a');
      a.href = intentUrl(url, PLACE_PKG[place]);
      a.dataset.id = 'intent';
      shadow.appendChild(a);
      a.click();
      a.remove();
      ok = true;
    } catch (e) {
      ok = false;
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(promptFor(kind, p)).catch(() => {});
  } catch (e) {
    /* no clipboard here */
  }
  closeSheet();
  showAlt(
    p,
    null,
    ok
      ? 'Opened in ' +
          (place === 'tab' ? 'Claude' : PLACE_NAME[place]) +
          '. Press send there and read the answer there. If the box is empty, the request is on your clipboard.'
      : 'The browser did not open Claude by itself. Use the link and press send there.',
  );
  p.altEl.className = 'alt';
  const l = el('a', '', ok ? 'Open it again' : 'Open Claude');
  if (place === 'tab') {
    l.href = url;
    l.target = CLAUDE_WINDOW;
  } else l.href = intentUrl(url, PLACE_PKG[place]);
  l.dataset.id = 'claude-link';
  l.style.cssText = 'margin-left:8px;color:inherit';
  p.altEl.appendChild(l);
  // optional: bring the answer back to read it here. Nothing waits for it unless you ask.
  const bring = el('button', '', 'Bring the answer here');
  bring.type = 'button';
  bring.dataset.id = 'bring';
  bring.addEventListener('click', () => {
    feed.mini = { p, kind, steps: [], si: -1 };
    paintMini('paste', '');
  });
  p.altEl.appendChild(bring);
  // asked from the small window: that window now waits for this answer
  if (feed.mini && feed.mini.p === p) bring.click();
}
/** Opens the sheet of what Claude can do with a post, by key or by subscription as last chosen.
 *  @param {import('./state.js').Post} p */
export function openClaude(p) {
  // the key is only looked at here, to offer "Forget my key"; it is read from extension or userscript-manager storage
  getKey().then((key) => {
    const byKey = saved.claudeMode === 'key';
    const b = Object.keys(KINDS).map((k) => ({
      id: k,
      label: KINDS[k].label,
      primary: k === 'summary',
      run: () => runClaude(p, k),
    }));
    b.push({
      id: 'mode',
      label: byKey ? 'Use my Claude subscription instead' : 'Use an API key instead',
      run: () => {
        saved.claudeMode = byKey ? 'app' : 'key';
        save();
        openClaude(p);
      },
    });
    if (!byKey && PLACES.length > 1) {
      const now = placeNow();
      b.push({
        id: 'place',
        label: 'Opens in: ' + PLACE_NAME[now] + ' (change)',
        run: () => {
          saved.claudeIn = PLACES[(PLACES.indexOf(now) + 1) % PLACES.length];
          save();
          openClaude(p);
        },
      });
    }
    if (byKey && key)
      b.push({
        id: 'forget',
        label: 'Forget my key',
        run: () => {
          setKey('');
          closeSheet();
        },
      });
    b.push({ id: 'close', label: 'Back to the feed', run: closeSheet });
    openSheet(
      'Ask Claude about this post',
      byKey
        ? "These send the text of this one post to Anthropic with your own API key, and show Claude's version in a small window over the feed."
        : 'Opens Claude in a small window, or on a phone in ' +
            PLACE_NAME[placeNow()] +
            ', with this post and your request filled in. You press send there, so it runs on your Claude subscription, and you read the answer there.' +
            (ANDROID
              ? ' Opening it in another app lets the phone show it in split screen or a pop-up window over the feed.'
              : ''),
      b,
    );
  });
}
/** Asks for the reader's Anthropic key and stores it with setKey() (extension or userscript-manager storage, never
 *  the page's own), then runs then(). @param {() => void} then */
export function openKey(then) {
  const input = el('input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.placeholder = 'sk-ant-…';
  input.setAttribute('aria-label', 'Anthropic API key');
  openSheet(
    'Connect Claude',
    'This needs an Anthropic API key from your own Anthropic Console account. Use is billed to that account. The key is kept in ' +
      keyWhere +
      ' and is sent only to api.anthropic.com.',
    [
      {
        id: 'savekey',
        label: 'Save key',
        primary: true,
        run: () => {
          const v = input.value.trim();
          if (v.length < MIN_KEY_LENGTH) {
            input.value = '';
            input.placeholder = 'That does not look like a key';
            return;
          }
          setKey(v);
          closeSheet();
          then();
        },
      },
      { id: 'close', label: 'Cancel', run: closeSheet },
    ],
    input,
  );
  input.focus({ preventScroll: true });
}
