// Still Reading? for articles. On a page that holds a long article it offers a "Read" button; tapping it lays the
// article out as the reader: one sentence lit at a time, a click a step, and a question when the pace stops
// following the text. The article is read from the page already open in this browser. Nothing is sent anywhere,
// except when the reader chooses "Open in Claude", which opens claude.ai in a new tab with the passage in the link.
(function () {
  'use strict';
  if (window.top !== window.self || window.__srArticle) return;
  const C = (typeof SRCore !== 'undefined' && SRCore) || window.SRCore;
  if (!C) return;
  if (/(^|\.)(x\.com|twitter\.com|facebook\.com|claude\.ai)$/.test(location.hostname)) return;

  const now = () => (window.__srNow ? window.__srNow() : performance.now());
  const clean = (s) => String(s || '').replace(/[ ​﻿]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = (s) => (s.match(/\S+/g) || []).length;

  /* ---------- finding the article in the page ---------- */
  const JUNK = /(^|[\s_-])(comment|comments|share|sharing|social|related|promo|newsletter|subscribe|subscription|advert|ad|ads|cookie|consent|footer|sidebar|breadcrumb|byline-tools|paywall|popup|modal|recirc|outbrain|taboola|tags|toolbar|most-read|trending)([\s_-]|$)/i;
  const junkEl = (e) => {
    for (let n = e; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      const t = n.tagName;
      if (t === 'NAV' || t === 'ASIDE' || t === 'FOOTER' || t === 'FORM' || t === 'BUTTON' || t === 'FIGCAPTION' && n !== e) return true;
      if (n.getAttribute('aria-hidden') === 'true' || n.hidden) return true;
      if (JUNK.test((typeof n.className === 'string' ? n.className : '') + ' ' + n.id)) return true;
    }
    return false;
  };
  const linkShare = (e, text) => { let l = 0; for (const a of e.querySelectorAll('a')) l += clean(a.textContent).length; return text.length ? l / text.length : 0; };
  function findRoot() {
    const score = new Map();
    for (const p of document.querySelectorAll('p')) {
      const t = clean(p.textContent);
      if (t.length < 80 || junkEl(p)) continue;
      let n = p.parentElement, w = t.length;
      for (let up = 0; n && n !== document.documentElement && up < 3; up++, n = n.parentElement, w /= 2) score.set(n, (score.get(n) || 0) + w);
    }
    let best = null, top = 0;
    for (const [n, s] of score) if (s > top) { top = s; best = n; }
    return best;
  }
  const metaOf = (sel) => { const m = document.querySelector(sel); return m ? clean(m.getAttribute('content')) : ''; };
  function extract() {
    const root = findRoot();
    if (!root) return null;
    const blocks = [];
    const seen = new Set();
    const h1 = root.querySelector('h1') || document.querySelector('article h1, main h1, h1');
    const title = clean(h1 ? h1.textContent : '') || metaOf('meta[property="og:title"]') || clean(document.title);
    for (const e of root.querySelectorAll('h2, h3, h4, p, li, blockquote, pre, img')) {
      if (junkEl(e)) continue;
      if (e.tagName === 'IMG') {
        const src = e.currentSrc || e.getAttribute('src') || e.getAttribute('data-src') || '';
        const w = e.naturalWidth || Number(e.getAttribute('width')) || e.clientWidth;
        if (!/^https?:/.test(new URL(src, location.href).href) || (w && w < 200) || seen.has(src)) continue;
        seen.add(src);
        const fig = e.closest('figure'); const cap = fig && fig.querySelector('figcaption');
        blocks.push({ type: 'img', src: new URL(src, location.href).href, alt: clean(e.alt), text: clean(cap ? cap.textContent : '') });
        continue;
      }
      if ((e.tagName === 'P' || e.tagName === 'LI') && e.closest('blockquote')) continue;      // the quote carries it
      if (e.tagName === 'LI' && e.querySelector('p')) continue;
      if (e.tagName === 'BLOCKQUOTE' && e.querySelector('blockquote')) continue;
      const t = clean(e.tagName === 'PRE' ? e.innerText || e.textContent : e.textContent);
      if (!t || seen.has(t)) continue;
      const head = /^H\d$/.test(e.tagName);
      if (!head && e.tagName !== 'PRE') {
        if (t.length < 25 && !/[.!?…"”]$/.test(t)) continue;
        if (linkShare(e, t) > 0.6) continue;
      }
      if (head && t.length > 140) continue;
      seen.add(t);
      blocks.push({ type: head ? 'h' : e.tagName === 'BLOCKQUOTE' ? 'quote' : e.tagName === 'LI' ? 'li' : e.tagName === 'PRE' ? 'pre' : 'p', level: head ? Number(e.tagName[1]) : 0, text: t });
    }
    while (blocks.length && blocks[blocks.length - 1].type === 'h') blocks.pop();
    const paras = blocks.filter((b) => b.type === 'p' || b.type === 'quote' || b.type === 'li');
    const total = paras.reduce((n, b) => n + words(b.text), 0);
    return { title, by: metaOf('meta[name="author"]'), site: metaOf('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, ''), blocks, paras: paras.length, words: total };
  }
  const longEnough = (a) => !!a && a.paras >= 4 && a.words >= 220;

  /* ---------- the page it draws ---------- */
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
.launch{position:fixed;right:14px;bottom:18px;z-index:2147483646;font:600 15px/1 system-ui,sans-serif;color:#15181D;background:#FFE14D;border:2px solid #15181D;border-radius:999px;padding:12px 18px;box-shadow:0 4px 0 #15181D;cursor:pointer}
.launch small{font-weight:500;opacity:.75;margin-left:6px}
.root{position:fixed;inset:0;z-index:2147483647;background:#F5F6F7;color:#15181D;font-family:Georgia,"Iowan Old Style","Times New Roman",serif;--size:19px}
.root[data-size="0"]{--size:17px}.root[data-size="2"]{--size:22px}
.page{position:absolute;inset:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;outline:none}
.col{max-width:680px;margin:0 auto;padding:0 0 55vh}
.band{background:#15181D;color:#F5F6F7;padding:54px 56px 26px 22px}
.band .site{font:600 12px/1 system-ui,sans-serif;color:#FFE14D}
.band h1{font-size:calc(var(--size)*1.55);line-height:1.15;font-weight:700;margin:12px 0 10px}
.band .by{font:500 13px/1.3 system-ui,sans-serif;color:#C9CDD3}
.band h1.is-current{box-shadow:inset 0 -.5em 0 rgba(255,225,77,.45)}
h2{font-size:calc(var(--size)*1.15);line-height:1.2;margin:34px 22px 6px;padding-top:14px;border-top:3px solid #15181D}
h3,h4{font-size:var(--size);line-height:1.25;margin:26px 22px 4px}
.para{position:relative;font-size:var(--size);line-height:1.62;padding:10px 56px 10px 22px;color:#6B7280;transition:color .2s}
.para.is-lit{color:#15181D;background:#fff;box-shadow:inset 4px 0 0 #FFE14D}
.para.quote{font-style:italic;padding-left:36px}.para.li{padding-left:40px}.para.li::before{content:"";position:absolute;left:24px;top:calc(10px + .62em);width:7px;height:7px;background:#FFE14D;border:1px solid #15181D}
.para.pre{font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;color:#15181D}
.chunk{cursor:pointer;border-radius:3px;-webkit-tap-highlight-color:transparent}
.chunk.is-current{background:#FFE14D;color:#15181D;box-shadow:0 0 0 2px #FFE14D}
.chunk.is-read{color:#3A404A}
figure{margin:14px 0}figure img{display:block;width:100%;height:auto;background:#E3E6EA}figure figcaption{font:13px/1.4 system-ui,sans-serif;color:#6B7280;padding:6px 22px 0}
.end{font:14px/1.5 system-ui,sans-serif;color:#6B7280;padding:26px 22px}
.tabs{position:absolute;right:0;display:flex;flex-direction:column;gap:6px;z-index:3}
.tabs.top{top:10px}.tabs.mid{bottom:84px}
.tab{writing-mode:vertical-rl;font:600 12px/1 system-ui,sans-serif;padding:12px 7px;border:2px solid #15181D;border-right:0;border-radius:10px 0 0 10px;background:#F5F6F7;color:#15181D;cursor:pointer}
.tab.ink{background:#15181D;color:#F5F6F7}
.nav{position:absolute;right:12px;bottom:14px;display:flex;gap:8px;z-index:3}
.nb{font:600 14px/1 system-ui,sans-serif;padding:11px 16px;border-radius:999px;border:2px solid #15181D;background:#F5F6F7;color:#15181D;cursor:pointer}
.nb.cta{background:#FFE14D}
.place{position:absolute;left:12px;bottom:18px;font:600 12px/1 system-ui,sans-serif;background:#F5F6F7;border:1px solid #C9CDD3;border-radius:999px;padding:7px 10px;z-index:3}
.thread{position:absolute;left:0;top:0;width:4px;background:#FFE14D;z-index:3}
.sheet{position:absolute;inset:0;z-index:5;background:rgba(21,24,29,.45);display:flex;align-items:flex-end;justify-content:center}
.card{width:100%;max-width:680px;max-height:86%;overflow:auto;background:#15181D;color:#F5F6F7;border-radius:22px 22px 0 0;padding:24px 18px 18px;font-family:system-ui,sans-serif}
.card::before{content:"";display:block;width:44px;height:6px;border-radius:3px;background:#FFE14D;margin-bottom:14px}
.card h2{all:unset;display:block;font:italic 600 24px/1.2 Georgia,serif;margin-bottom:8px}
.card p{font-size:14px;line-height:1.45;color:#C9CDD3;margin-bottom:12px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.tile{text-align:left;border:1px solid #3A404A;border-radius:12px;background:#1E2229;color:#F5F6F7;padding:12px;cursor:pointer;font:italic 600 19px/1.1 Georgia,serif}
.tile small{display:block;font:500 12px/1.3 system-ui,sans-serif;color:#C9CDD3;margin-top:5px}
.tile.wide{grid-column:1/3}
.chips{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.chip{font:600 13px/1 system-ui,sans-serif;padding:9px 12px;border-radius:999px;border:1px solid #3A404A;background:transparent;color:#F5F6F7;cursor:pointer}
.chip[aria-pressed="true"]{background:#FFE14D;color:#15181D;border-color:#FFE14D}
textarea{width:100%;height:150px;font:12px/1.45 ui-monospace,monospace;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A;border-radius:10px;padding:10px;margin-bottom:10px;resize:vertical}
.acts{display:flex;flex-direction:column;gap:8px}
.btn{font:600 15px/1 system-ui,sans-serif;padding:14px;border-radius:999px;border:2px solid #F5F6F7;background:transparent;color:#F5F6F7;cursor:pointer;text-align:center;text-decoration:none;display:block}
.btn.cta{background:#FFE14D;color:#15181D;border-color:#FFE14D}
button:focus-visible,a:focus-visible,.page:focus-visible{outline:3px solid #1F4FD8;outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const btn = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', run); return b; };
  const hostEl = el('div');
  hostEl.id = 'still-reading-article';
  const shadow = hostEl.attachShadow({ mode: 'open' });
  try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); shadow.adoptedStyleSheets = [sh]; } catch (e) { const st = el('style'); st.textContent = CSS; shadow.appendChild(st); }
  const launch = btn('launch', 'Read', () => open());
  launch.hidden = true;
  const root = el('div', 'root');
  root.hidden = true;
  root.dataset.size = '1';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Still Reading? article reader');
  const page = el('div', 'page');
  page.tabIndex = 0;
  const col = el('div', 'col');
  page.appendChild(col);
  const thread = el('div', 'thread');
  const place = el('div', 'place');
  place.setAttribute('role', 'status');
  const sheetEl = el('div', 'sheet');
  sheetEl.hidden = true;
  const soundTab = btn('tab', 'Sound on', () => { sound = !sound; soundTab.textContent = sound ? 'Sound on' : 'Sound off'; soundTab.setAttribute('aria-pressed', String(sound)); });
  soundTab.setAttribute('aria-pressed', 'true');
  const tabsTop = el('div', 'tabs top');
  tabsTop.append(btn('tab ink', 'Close', () => close()), btn('tab', 'Aa', () => { root.dataset.size = String((Number(root.dataset.size) + 1) % 3); scrollToCur(); }), soundTab);
  const tabsMid = el('div', 'tabs mid');
  tabsMid.append(btn('tab ink', 'Help', () => openHelp()));
  const nav = el('div', 'nav');
  const backBtn = btn('nb', 'Back', () => step(-1));
  const nextBtn = btn('nb cta', 'Next', () => step(1));
  nav.append(backBtn, nextBtn);
  root.append(page, thread, tabsTop, tabsMid, place, nav, sheetEl);
  shadow.append(launch, root);

  /* ---------- sound ---------- */
  let audio = null, sound = true, clicks = 0;
  function click(freq) {
    clicks++;
    if (!sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.06);
    } catch (e) { /* no sound on this device */ }
  }

  /* ---------- a session ---------- */
  let art = null, S = null, prevOverflow = '';
  function build(a) {
    col.textContent = '';
    const chunks = [], paras = [];
    const band = el('div', 'band');
    const h1 = el('h1', '', a.title);
    band.append(el('div', 'site', a.site), h1);
    if (a.by) band.appendChild(el('div', 'by', a.by));
    col.appendChild(band);
    for (const b of a.blocks) {
      if (b.type === 'h') { col.appendChild(el(b.level <= 2 ? 'h2' : 'h3', '', b.text)); continue; }
      if (b.type === 'img') {
        const f = el('figure'); const im = el('img'); im.src = b.src; im.alt = b.alt; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer-when-downgrade';
        f.appendChild(im); if (b.text) f.appendChild(el('figcaption', '', b.text)); col.appendChild(f); continue;
      }
      const p = el('div', 'para ' + b.type);
      const pi = paras.length; const mine = [];
      if (b.type === 'pre') {
        const m = C.measure(b.text); const sp = el('span', 'chunk', b.text);
        chunks.push({ i: chunks.length, para: pi, text: b.text, words: m.words, load: Math.max(m.load, 1), kind: 'block', el: sp }); mine.push(chunks.length - 1); p.appendChild(sp);
      } else {
        for (const c of C.parse(b.text.replace(/^[#>|`\-*\d.\s]+(?=\S)/, (m) => (/^[#>|`\-*]/.test(m) ? '' : m))).chunks) {
          const sp = el('span', 'chunk', c.text);
          chunks.push({ i: chunks.length, para: pi, text: c.text, words: c.words, load: c.load, kind: 'text', el: sp }); mine.push(chunks.length - 1);
          p.append(sp, document.createTextNode(' '));
        }
      }
      if (!mine.length) continue;
      paras.push({ el: p, chunks: mine, text: b.text });
      col.appendChild(p);
    }
    const end = el('p', 'end', 'End of the article. Laid out by Still Reading? from the page you opened; check the original if something looks missing.');
    col.appendChild(end);
    chunks.forEach((c) => c.el.addEventListener('click', () => jump(c.i)));
    return { a, h1, chunks, paras, tracker: new C.Tracker(chunks), cur: -1, t0: now(), began: now(), asked: 0, lastAsk: -99, timed: new Set(), away: false, done: false };
  }
  function paint() {
    S.h1.classList.toggle('is-current', S.cur < 0);
    S.chunks.forEach((c) => { c.el.classList.toggle('is-current', c.i === S.cur); c.el.classList.toggle('is-read', c.i < S.cur); });
    const pi = S.cur < 0 ? -1 : S.chunks[S.cur].para;
    S.paras.forEach((p, i) => p.el.classList.toggle('is-lit', i === pi));
    place.textContent = S.cur < 0 ? 'Title · ' + S.chunks.length + ' sentences' : (S.cur + 1) + ' of ' + S.chunks.length;
    thread.style.height = (S.cur < 0 ? 0 : ((S.cur + 1) / S.chunks.length) * 100) + '%';
    backBtn.disabled = S.cur < 0;
    nextBtn.textContent = S.cur >= S.chunks.length - 1 ? 'Finish' : 'Next';
  }
  function scrollToCur() {
    if (!S) return;
    if (S.cur < 0) { page.scrollTop = 0; return; }
    const r = S.chunks[S.cur].el.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const top = page.scrollTop + (r.top - pr.top) - page.clientHeight * 0.28;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (page.scrollTo && !calm) page.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); else page.scrollTop = Math.max(0, top);
  }
  function setCur(i) { S.cur = i; S.t0 = now(); S.away = false; paint(); scrollToCur(); }
  function record(kind) {
    const i = S.cur;
    if (i < 0 || S.timed.has(i)) return;
    S.timed.add(i);
    const c = S.chunks[i];
    S.tracker.record(i, (now() - S.t0) / 1000, kind || (S.away ? 'away' : c.kind === 'block' ? 'aside' : 'read'));
  }
  function step(d) {
    if (!S || !sheetEl.hidden) return;
    if (d > 0) {
      const first = !S.timed.has(S.cur);
      record();
      if (S.cur >= S.chunks.length - 1) { click(520); return finish(); }
      click(880);
      setCur(S.cur + 1);
      if (first && S.tracker.ready && S.tracker.flagNow() && S.cur - S.lastAsk > 8) ask();
    } else if (S.cur >= 0) { click(660); setCur(S.cur - 1); }
  }
  function jump(i) {
    if (!S || !sheetEl.hidden || i === S.cur) return;
    if (i > S.cur) { record(); for (let k = S.cur + 1; k < i; k++) if (!S.timed.has(k)) { S.timed.add(k); S.tracker.record(k, 0, 'skip'); } }
    click(760); setCur(i);
  }

  /* ---------- sheets ---------- */
  function openSheet(title, body, parts) {
    const card = el('div', 'card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', title);
    card.appendChild(el('h2', '', title));
    if (body) card.appendChild(el('p', '', body));
    for (const p of parts) card.appendChild(p);
    sheetEl.textContent = ''; sheetEl.appendChild(card); sheetEl.hidden = false;
    const f = card.querySelector('button, a'); if (f) f.focus({ preventScroll: true });
  }
  function closeSheet() { sheetEl.hidden = true; sheetEl.textContent = ''; if (S) S.t0 = now(); page.focus({ preventScroll: true }); }
  const acts = (...b) => { const d = el('div', 'acts'); d.append(...b); return d; };
  function ask() {
    S.asked++; S.lastAsk = S.cur;
    const resume = S.cur;
    openSheet('Just now, where was your mind?', '', [acts(
      (() => { const b = btn('btn cta', 'On the text', () => closeSheet()); b.id = 'ans-on'; return b; })(),
      (() => { const b = btn('btn', 'Somewhere else', () => {
        const t = S.tracker.rewindTarget(resume - 1); const target = t === null ? Math.max(0, resume - 3) : t;
        openSheet('Go back to where you lost it?', 'Your pace stopped following the text about ' + (resume - target) + ' sentences ago.', [acts(
          (() => { const x = btn('btn cta', 'Take me back', () => { closeSheet(); setCur(target); }); x.id = 'rw-back'; return x; })(),
          (() => { const x = btn('btn', 'Keep going', () => closeSheet()); x.id = 'rw-stay'; return x; })())]);
      }); b.id = 'ans-off'; return b; })())]);
  }
  const ASK = {
    simpler: ['Simpler', 'Say it more simply', 'Say the passage below more simply, for a reader who is not a specialist. Keep every fact, number and name. About the same length or shorter. Plain text only.'],
    explain: ['Explain', 'What is it saying, and why', 'Explain the passage below: what it is saying and why it matters, in a short paragraph. Keep to what the passage says. Plain text only.'],
    rewrite: ['Rewrite', 'Clearer, same level', 'Rewrite the passage below so that it reads clearly. Keep every fact, number and name. Put the main point first and untangle long sentences. Plain text only.'],
    draw: ['Draw', 'A diagram, table or chart', 'Draw the passage below as one small figure that makes it easier to understand: a diagram, a table or a chart, whichever fits best. Make it as an artifact. Use only what the passage says.'],
    shorter: ['Shorten the article', 'The whole thing, in brief', 'Shorten the article below to about a quarter of its length. Keep the main claims, the numbers and who said what. Plain paragraphs, no lists.'],
  };
  const MAXQ = 6000;
  function promptFor(kind, scope) {
    let text;
    if (kind === 'shorter') text = S.paras.map((p) => p.text).join('\n\n');
    else if (S.cur < 0) text = S.a.title;
    else text = scope === 'sentence' ? S.chunks[S.cur].text : S.paras[S.chunks[S.cur].para].text;
    const head = ASK[kind][2] + '\n\nFrom: ' + S.a.title + ' (' + S.a.site + ')\n\n';
    const room = MAXQ - head.length;
    return { prompt: head + (text.length > room ? text.slice(0, room) : text), cut: text.length > room };
  }
  function openHelp() {
    if (!S) return;
    const tiles = el('div', 'tiles');
    for (const k of Object.keys(ASK)) {
      const t = btn('tile' + (k === 'shorter' ? ' wide' : ''), ASK[k][0], () => openAsk(k, 'paragraph'));
      t.id = 'help-' + k; t.appendChild(el('small', '', ASK[k][1])); tiles.appendChild(t);
    }
    openSheet('What would help here?', 'Claude opens in a new tab with the passage already typed in. You read the answer there, signed in as you.', [tiles, acts(btn('btn', 'Back to the text', closeSheet))]);
  }
  function openAsk(kind, scope) {
    const q = promptFor(kind, scope);
    const parts = [];
    if (kind !== 'shorter') {
      const chips = el('div', 'chips');
      for (const s of ['paragraph', 'sentence']) { const c = btn('chip', s === 'paragraph' ? 'The paragraph' : 'This sentence', () => openAsk(kind, s)); c.setAttribute('aria-pressed', String(s === scope)); c.dataset.scope = s; chips.appendChild(c); }
      parts.push(chips);
    }
    const ta = el('textarea'); ta.id = 'ask-prompt'; ta.value = q.prompt; ta.spellcheck = false; ta.setAttribute('aria-label', 'What will be sent to Claude');
    const go = el('a', 'btn cta', 'Open in Claude'); go.id = 'ask-send'; go.target = '_blank'; go.rel = 'noopener';
    const link = () => { go.href = 'https://claude.ai/new?q=' + encodeURIComponent(ta.value.slice(0, MAXQ)); };
    link(); ta.addEventListener('input', link);
    go.addEventListener('click', () => { S.sent = (S.sent || 0) + 1; });
    parts.push(ta, acts(go, btn('btn', 'Back to the text', closeSheet)));
    openSheet(ASK[kind][0] + (kind === 'shorter' ? '' : ': ' + (scope === 'sentence' ? 'this sentence' : 'this paragraph')),
      'This is what goes to Claude. You can change it first.' + (q.cut ? ' Only the first part fits in a link, so the text is cut short.' : ''), parts);
  }
  function finish() {
    S.done = true;
    const s = S.tracker.summary ? S.tracker.summary() : null;
    const st = s && s.state ? s.state : [];
    const on = st.filter((x) => x === 'on').length, off = st.filter((x) => x === 'off').length;
    const secs = Math.round((now() - S.began) / 1000);
    const line = on + off ? 'Your pace followed the text for ' + on + ' of ' + (on + off) + ' timed sentences.' : 'Too few sentences were timed to say how the read went.';
    openSheet('You reached the end.', line + ' ' + S.chunks.length + ' sentences in ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '. The page asked ' + S.asked + (S.asked === 1 ? ' time.' : ' times.') + ' This is a guess from timing alone.',
      [acts(btn('btn cta', 'Back to the article page', () => close()), btn('btn', 'Stay in the reader', closeSheet))]);
  }

  /* ---------- opening and closing ---------- */
  function open() {
    art = extract();
    if (!longEnough(art)) return false;
    S = build(art);
    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    root.hidden = false; launch.hidden = true;
    paint(); page.scrollTop = 0; page.focus({ preventScroll: true });
    return true;
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true; sheetEl.hidden = true; S = null;
    document.documentElement.style.overflow = prevOverflow;
    offer();
  }
  root.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'TEXTAREA') { if (e.key === 'Escape') closeSheet(); return; }
    if (e.key === 'Escape') { if (!sheetEl.hidden) closeSheet(); else close(); e.preventDefault(); }
    else if (!sheetEl.hidden) return;
    else if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k') { step(-1); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => { if (S && document.hidden) S.away = true; });
  let lastUrl = '';
  function offer() {
    if (!root.hidden) return;
    const a = extract();
    const ok = longEnough(a);
    launch.hidden = !ok;
    if (ok) { launch.textContent = 'Read'; launch.appendChild(el('small', '', Math.max(1, Math.round(a.words / 230)) + ' min')); }
  }
  function mount() {
    if (!hostEl.isConnected) (document.body || document.documentElement).appendChild(hostEl);
    if (location.href !== lastUrl) { lastUrl = location.href; offer(); }
  }
  mount();
  setTimeout(offer, 1500);                              // pages that fill in their text a moment after loading
  setInterval(mount, 1000);                             // sites that change the address without loading a new page
  window.__srArticle = {
    shadow, open, close, offer, extract,
    step, jump,
    state: () => (S ? { open: !root.hidden, cur: S.cur, n: S.chunks.length, paras: S.paras.length, asked: S.asked, sheet: !sheetEl.hidden, done: S.done, clicks, sound, sent: S.sent || 0, title: S.a.title } : { open: false, offered: !launch.hidden, clicks }),
  };
})();
