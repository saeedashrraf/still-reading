/* The page the feed reader draws over the site: its style rules, and the bar, column, bottom buttons, sheet,
 * viewer and small Claude window inside a shadow root, which keeps the site's styles out of the reader and the
 * reader's out of the site. buildView() makes them once at start-up; until then every element below is undefined. */

// the reader's style rules, adopted into its shadow root
const CSS = `
:host { all: initial; }
.root { --paper:#F5F6F7; --surface:#FFFFFF; --ink:#15181D; --ink-read:#666C76; --muted:#5C626C; --rule:#DADEE3; --mark:#FFE14D; --cta-ink:#15181D; --off:#C2255C; --note:#1F4FD8; --scrim:rgba(21,24,29,.32);
  --read:"Literata","Iowan Old Style","Palatino Linotype",Georgia,serif; --ui:"Atkinson Hyperlegible","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  position:fixed; inset:0; z-index:2147483600; background:var(--paper); color:var(--ink); font:400 16px/1.45 var(--ui); display:flex; flex-direction:column; color-scheme:light; }
@media (prefers-color-scheme: dark) { .root { --paper:#121418; --surface:#1B1E24; --ink:#ECEEF1; --ink-read:#8F96A1; --muted:#A3A9B3; --rule:#2C3139; --off:#FF85AD; --note:#8FB0FF; --scrim:rgba(0,0,0,.5); color-scheme:dark; } }
.root[hidden], [hidden] { display:none !important; }
* { box-sizing:border-box; }
button { font:inherit; color:inherit; cursor:pointer; }
button:focus-visible, a:focus-visible { outline:3px solid var(--note); outline-offset:2px; }
.bar { flex:none; display:flex; align-items:center; gap:10px; padding:8px 14px; border-bottom:1px solid var(--rule); }
.bar .name { font:600 1rem/1.2 var(--read); white-space:nowrap; }
.bar .stat { flex:1; min-width:0; color:var(--muted); font-size:.86rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.btn { border:1px solid var(--rule); background:var(--surface); border-radius:999px; padding:7px 13px; min-height:38px; white-space:nowrap; font-size:.92rem; }
.btn.cta { background:var(--mark); border-color:var(--mark); color:var(--cta-ink); font-weight:600; }
.scroll { flex:1; overflow-y:auto; overscroll-behavior:contain; position:relative; -webkit-overflow-scrolling:touch; }
.col { max-width:34rem; margin:0 auto; padding:8px 18px 60vh; }
.post { position:relative; padding:20px 0 18px 16px; border-bottom:1px solid var(--rule); border-left:4px solid transparent; margin-left:-20px; }
.post.is-current { border-left-color:var(--mark); }
.post.is-read:not(.is-current) .text, .post.is-read:not(.is-current) .quote { color:var(--ink-read); }
.post.is-kept { border-left-color:var(--note); }
.who { margin:0 0 6px; font-size:.92rem; color:var(--muted); overflow-wrap:anywhere; }
.who b { color:var(--ink); font-weight:600; }
.ctx { margin:0 0 4px; font-size:.84rem; color:var(--muted); }
.text { margin:0; font:400 1.14rem/1.6 var(--read); white-space:pre-wrap; overflow-wrap:anywhere; }
.quote { margin:12px 0 0; padding:2px 0 2px 12px; border-left:2px solid var(--rule); font:400 1rem/1.55 var(--read); white-space:pre-wrap; overflow-wrap:anywhere; color:var(--ink); }
.media { display:grid; gap:6px; margin:12px 0 0; grid-template-columns:1fr; }
.media.many { grid-template-columns:1fr 1fr; }
.media img { width:100%; max-height:26rem; object-fit:cover; border-radius:10px; display:block; background:var(--rule); }
.media.many img { aspect-ratio:1; }
.media button { all:unset; display:block; cursor:zoom-in; border-radius:10px; position:relative; }
.media button:focus-visible { outline:3px solid var(--note); outline-offset:2px; }
.media video { width:100%; max-height:26rem; border-radius:10px; display:block; background:#000; }
.media .vid { cursor:pointer; background:#15181D; min-height:11rem; overflow:hidden; }
.media .vid img { opacity:.82; min-height:11rem; }
.media .vid::after { content:''; position:absolute; left:50%; top:50%; width:64px; height:64px; margin:-32px 0 0 -32px; border-radius:50%; background:#FFE14D; }
.media .vid::before { content:''; position:absolute; z-index:1; left:50%; top:50%; margin:-13px 0 0 -8px; border-left:22px solid #15181D; border-top:13px solid transparent; border-bottom:13px solid transparent; }
.media .tag { position:absolute; left:8px; bottom:8px; background:rgba(21,24,29,.8); color:#fff; font-size:.78rem; padding:2px 7px; border-radius:6px; }
.viewer { position:absolute; inset:0; z-index:4; background:#0B0D10; color:#ECEEF1; display:flex; flex-direction:column; }
.viewer .top { flex:none; display:flex; align-items:center; gap:10px; padding:8px 12px; }
.viewer .top span { flex:1; font-size:.9rem; color:#A3A9B3; }
.viewer .btn { background:#1B1E24; border-color:#2C3139; color:#ECEEF1; }
.viewer .stage { flex:1; min-height:0; display:flex; align-items:center; justify-content:center; touch-action:pan-y pinch-zoom; }
.viewer .stage img, .viewer .stage video { max-width:100%; max-height:100%; object-fit:contain; display:block; }
.viewer .stage video { width:100%; }
.scroll:focus { outline:none; }
.viewer .foot { flex:none; padding:10px 14px 14px; font-size:.9rem; color:#A3A9B3; display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
.viewer .foot p { margin:0; flex:1 1 12rem; }
.viewer .foot a { color:#ECEEF1; }
.s { border-radius:3px; padding:1px 0; box-decoration-break:clone; -webkit-box-decoration-break:clone; cursor:pointer; }
.s.done { color:var(--ink-read); }
.s.cur { background:var(--mark); color:var(--cta-ink); }
.media.cur { outline:4px solid var(--mark); outline-offset:2px; border-radius:10px; }
.bottom { flex:none; display:flex; gap:8px; padding:10px 12px 12px; border-top:1px solid var(--rule); }
.bottom .btn { border-radius:12px; min-height:46px; }
.bottom .cta { flex:1; font-size:1.06rem; }
.mini { position:absolute; z-index:2; left:8px; right:8px; bottom:78px; max-height:58%; display:flex; flex-direction:column; background:var(--surface); border:1px solid var(--rule); border-top:4px solid var(--note); border-radius:14px; box-shadow:0 8px 30px rgba(0,0,0,.28); }
@media (min-width:700px) { .mini { left:auto; right:18px; width:26rem; } }
.mini .head { flex:none; display:flex; align-items:center; gap:8px; padding:10px 12px 6px; }
.mini .head b { flex:1; font:600 1rem/1.25 var(--read); }
.mini .tabs { flex:none; display:flex; gap:6px; padding:0 12px 8px; flex-wrap:wrap; }
.mini .tabs button, .mini .head button, .mini .foot button { border:1px solid var(--rule); background:var(--paper); border-radius:999px; padding:5px 11px; min-height:34px; font-size:.86rem; }
.mini .tabs button[aria-pressed="true"] { background:var(--ink); color:var(--paper); border-color:var(--ink); }
.mini .body { flex:1; min-height:3rem; overflow-y:auto; padding:4px 14px 8px; font:400 1.12rem/1.6 var(--read); overflow-wrap:anywhere; }
.mini .body.wait { font:400 .95rem/1.5 var(--ui); color:var(--muted); }
.mini .body .btn { margin:0 8px 8px 0; }
.mini .body textarea { display:block; width:100%; font:inherit; padding:10px; border:1px solid var(--rule); border-radius:10px; background:var(--paper); color:var(--ink); margin:0 0 8px; }
.mini .body.err { font:400 .95rem/1.5 var(--ui); color:var(--off); }
.mini .foot { flex:none; display:flex; align-items:center; gap:8px; padding:8px 12px 10px; border-top:1px solid var(--rule); font-size:.8rem; color:var(--muted); }
.mini .foot span { flex:1; }
.alt { margin:0 0 6px; font-size:.86rem; color:var(--note); }
.alt button { all:unset; cursor:pointer; text-decoration:underline; text-underline-offset:3px; margin-left:8px; color:var(--muted); }
.alt.err { color:var(--off); }
.card input { width:100%; font:inherit; padding:12px; border:1px solid var(--rule); border-radius:10px; background:var(--paper); color:var(--ink); margin:0 0 14px; }
.card .row.many > :last-child:nth-child(odd) { grid-column:1 / -1; }
.more button { font:inherit; border:1px solid var(--rule); background:var(--surface); color:var(--ink); border-radius:999px; padding:7px 13px; min-height:38px; margin-right:8px; }
.more { margin:10px 0 0; font-size:.9rem; color:var(--muted); }
.acts { display:flex; gap:14px; align-items:center; margin:12px 0 0; font-size:.9rem; }
.acts button { border:0; background:none; padding:6px 0; color:var(--muted); text-decoration:underline; text-underline-offset:3px; }
.acts button[aria-pressed="true"] { color:var(--note); font-weight:600; }
.acts a { color:var(--muted); }
.end { color:var(--muted); font-size:.92rem; padding:24px 0; margin:0; }
.sheet { position:absolute; inset:0; background:var(--scrim); display:flex; align-items:flex-end; z-index:3; }
.card { width:100%; max-height:90%; overflow-y:auto; background:var(--surface); border-radius:18px 18px 0 0; padding:22px 18px 18px; }
.card .in { max-width:32rem; margin:0 auto; }
.card h2 { font:600 1.3rem/1.25 var(--read); margin:0 0 8px; }
.card p { color:var(--muted); margin:0 0 16px; }
.card .row { display:grid; gap:10px; grid-template-columns:1fr 1fr; }
.card .row.one { grid-template-columns:1fr; }
.card .btn { border-radius:12px; min-height:48px; white-space:normal; }
.tr { display:flex; flex-direction:column; gap:12px; margin:0 0 14px; }
.tr-langs { display:flex; gap:10px; }
.tr-langs label { flex:1; display:flex; flex-direction:column; gap:6px; font-size:.8rem; font-weight:600; color:var(--muted); }
.tr-langs select { font:inherit; padding:11px 8px; border:1px solid var(--rule); border-radius:10px; background:var(--paper); color:var(--ink); min-width:0; }
.card .tr-note { margin:0; }
.tr-bar { height:6px; border-radius:3px; background:var(--rule); overflow:hidden; }
.tr-bar div { height:100%; width:0; background:var(--note); transition:width .2s; }
.card .tr-out { margin:0; padding:12px 14px; border-left:3px solid var(--note); color:var(--ink); font:400 1.05rem/1.55 var(--read); white-space:pre-wrap; overflow-wrap:anywhere; }
.tr .btn:disabled { opacity:.55; }
.wb { position:fixed; z-index:2147483647; max-width:min(300px, calc(100vw - 16px)); display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; padding:10px 12px; border-radius:12px; background:var(--ink); color:var(--paper); font-size:.95rem; line-height:1.35; box-shadow:0 8px 28px rgba(0,0,0,.3); }
.wb-word { font-weight:700; }
.wb-mean { color:var(--note); }
.wb-save { font:inherit; font-size:.82rem; font-weight:600; padding:7px 12px; border-radius:999px; border:0; background:var(--note); color:#14161C; }
.wl { display:flex; flex-direction:column; gap:8px; margin:0 0 14px; max-height:50vh; overflow:auto; }
.wl-row { display:flex; align-items:baseline; gap:10px; padding:8px 0; border-bottom:1px solid var(--rule); color:var(--ink); }
.wl-row span { flex:1; color:var(--muted); }
.wl-out { font:inherit; font-size:.8rem; background:none; border:0; color:var(--muted); text-decoration:underline; }
.card .wl-none { margin:0; }
.card ul { list-style:none; margin:0 0 14px; padding:0; }
.card li { border-left:3px solid var(--note); padding:6px 0 6px 12px; margin:0 0 10px; font:400 1rem/1.5 var(--read); overflow-wrap:anywhere; }
.card li small { display:block; font:400 .84rem/1.4 var(--ui); color:var(--muted); }
.pill { position:fixed; right:14px; bottom:14px; z-index:2147483600; font:600 14px/1 "Segoe UI",system-ui,-apple-system,Arial,sans-serif; background:#FFE14D; color:#15181D; border:0; border-radius:999px; padding:12px 16px; box-shadow:0 2px 10px rgba(0,0,0,.25); cursor:pointer; }
@media (max-width:420px) { .bar .name { display:none; } .col { padding-left:22px; padding-right:14px; } }
`;
/** Makes an element. Text goes in as text, never as markup, so a post's text can never run as markup.
 *  @param {string} tag @param {string} [cls] class names @param {string} [text] @returns {HTMLElement} */
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// The reader's elements: hostEl holds the shadow root; root is the reader over the site, with its bar (stat, the
// Kept and Original layout buttons), scroller and its col of posts ending in endNote, the bottom buttons, the sheet,
// the photo and video viewer, and miniEl, the small Claude window; pill brings the reader back.
export let hostEl,
  shadow,
  root,
  stat,
  keptBtn,
  origBtn,
  scroller,
  col,
  endNote,
  sheetEl,
  viewer,
  backBtn,
  soundBtn,
  nextBtn,
  miniEl,
  pill;
/** Makes the reader's elements, once, hidden until there are posts to show. */
export function buildView() {
  hostEl = el('div');
  hostEl.id = 'still-reading-feed';
  shadow = hostEl.attachShadow({ mode: 'open' });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
  } catch (e) {
    const st = el('style');
    st.textContent = CSS;
    shadow.appendChild(st);
  }
  root = el('div', 'root');
  root.hidden = true;
  const bar = el('div', 'bar');
  stat = el('span', 'stat');
  stat.setAttribute('role', 'status');
  keptBtn = el('button', 'btn', 'Kept');
  origBtn = el('button', 'btn', 'Original layout');
  bar.append(el('span', 'name', 'Still Reading?'), stat, keptBtn, origBtn);
  scroller = el('div', 'scroll');
  scroller.tabIndex = 0;
  col = el('div', 'col');
  endNote = el('p', 'end', '');
  col.appendChild(endNote);
  scroller.appendChild(col);
  sheetEl = el('div', 'sheet');
  sheetEl.hidden = true;
  sheetEl.setAttribute('role', 'dialog');
  sheetEl.setAttribute('aria-modal', 'true');
  viewer = el('div', 'viewer');
  viewer.hidden = true;
  viewer.setAttribute('role', 'dialog');
  viewer.setAttribute('aria-modal', 'true');
  viewer.setAttribute('aria-label', 'Photo or video');
  const bottom = el('div', 'bottom');
  backBtn = el('button', 'btn', 'Back');
  soundBtn = el('button', 'btn', 'Sound on');
  nextBtn = el('button', 'btn cta', 'Next sentence');
  for (const b of [backBtn, soundBtn, nextBtn]) b.type = 'button';
  bottom.append(backBtn, soundBtn, nextBtn);
  miniEl = el('div', 'mini');
  miniEl.hidden = true;
  miniEl.setAttribute('role', 'complementary');
  miniEl.setAttribute('aria-label', "Claude's version of a post");
  root.append(bar, scroller, miniEl, bottom, sheetEl, viewer);
  pill = el('button', 'pill', 'Reader');
  pill.hidden = true;
  shadow.append(root, pill);
}
