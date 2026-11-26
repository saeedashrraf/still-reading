/* The reader's styles, adopted into its shadow root: the Read button, the page layouts, the six themes and six
 * accents, the thread layout (its rules written with "&" for its selector prefix), the Aa panel, the sheets.
 * One string, so the userscript needs no separate file. */

/* ---------- the page it draws ---------- */
export const CSS =
  `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
.launch{position:fixed;right:14px;bottom:18px;z-index:2147483646;font:600 15px/1 system-ui,sans-serif;color:#15181D;background:#FFE14D;border:2px solid #15181D;border-radius:999px;padding:12px 18px;box-shadow:0 4px 0 #15181D;cursor:pointer}
.launch small{font-weight:500;opacity:.75;margin-left:6px}
.root{position:fixed;inset:0;z-index:2147483647;background:var(--paper);color:var(--ink);font-family:Georgia,"Iowan Old Style","Times New Roman",serif;--size:19px}
.root[data-layout="stacked"] .chunk{display:block;margin-bottom:.5em}
/* ---------- colour: six themes and six accents, chosen under Aa. Pink (off pace) and blue (marked) are never accents. ---------- */
.root{--paper:#F5F6F7;--surface:#FFFFFF;--ink:#15181D;--muted:#6B7280;--read:#3A404A;--row:#99A0AB;--line:#DCE0E5;--line-strong:#B4B9C2;--line-read:#8A919B;--dot-read:#B4B9C2;--border:#E3E6EB;--shadow:rgba(21,24,29,.28);--acc:var(--ink);--acc-ink:var(--paper);--acc-halo:rgba(21,24,29,.14);--acc-wash:rgba(21,24,29,.1);--off:#C2255C;--note:#1F4FD8}
.root[data-th="cream"]{--paper:#F3EDE2;--surface:#FFFCF6;--ink:#2B241B;--muted:#7A6F60;--read:#4A4136;--row:#A3978A;--line:#E2D9C9;--line-strong:#C6BAA6;--line-read:#988C7A;--dot-read:#C6BAA6;--border:#E7DECF;--shadow:rgba(70,45,10,.24);--acc-halo:rgba(43,36,27,.14);--acc-wash:rgba(43,36,27,.1)}
.root[data-th="sage"]{--paper:#E9EFEA;--surface:#FBFDFB;--ink:#1C2A21;--muted:#5B6B60;--read:#34443A;--row:#8B9B90;--line:#D2DCD4;--line-strong:#AFC0B4;--line-read:#82938A;--dot-read:#AFC0B4;--border:#DAE4DD;--shadow:rgba(20,55,30,.22);--acc-halo:rgba(28,42,33,.14);--acc-wash:rgba(28,42,33,.1)}
.root[data-th="mist"]{--paper:#EAEFF6;--surface:#FCFDFF;--ink:#17202C;--muted:#5A6679;--read:#333E50;--row:#8A97AA;--line:#D2DAE6;--line-strong:#AEBACB;--line-read:#7F8DA2;--dot-read:#AEBACB;--border:#DCE3ED;--shadow:rgba(20,35,75,.24);--acc-halo:rgba(23,32,44,.14);--acc-wash:rgba(23,32,44,.1)}
.root[data-th="graphite"]{--paper:#121418;--surface:#1B1E24;--ink:#ECEEF1;--muted:#8F96A1;--read:#B9BFC9;--row:#7A818D;--line:#2C3139;--line-strong:#4A4F58;--line-read:#7A818D;--dot-read:#636B77;--border:#2C3139;--shadow:rgba(0,0,0,.65);--acc-halo:rgba(236,238,241,.14);--acc-wash:rgba(236,238,241,.12);--off:#FF85AD;--note:#8FB0FF}
.root[data-th="night"]{--paper:#050506;--surface:#131519;--ink:#DDE1E7;--muted:#8A919C;--read:#A4ABB7;--row:#5D6470;--line:#202329;--line-strong:#3A3E46;--line-read:#5D6470;--dot-read:#4C525D;--border:#24272D;--shadow:rgba(0,0,0,.9);--acc-halo:rgba(221,225,231,.14);--acc-wash:rgba(221,225,231,.12);--off:#FF85AD;--note:#8FB0FF}
.root[data-acc="sun"]{--acc:#FFD93D;--acc-ink:#15181D;--acc-halo:rgba(255,217,61,.32);--acc-wash:rgba(255,217,61,.42)}
.root[data-acc="apricot"]{--acc:#EE8546;--acc-ink:#2A1406;--acc-halo:rgba(238,133,70,.24);--acc-wash:rgba(238,133,70,.28)}
.root[data-acc="fern"]{--acc:#2E8F5E;--acc-ink:#FFFFFF;--acc-halo:rgba(46,143,94,.2);--acc-wash:rgba(46,143,94,.2)}
.root[data-acc="mint"]{--acc:#43CFA0;--acc-ink:#06281C;--acc-halo:rgba(67,207,160,.26);--acc-wash:rgba(67,207,160,.3)}
.root[data-acc="lilac"]{--acc:#7B5CF0;--acc-ink:#FFFFFF;--acc-halo:rgba(123,92,240,.2);--acc-wash:rgba(123,92,240,.2)}
/* on a dark page the bright accents would glare as a word highlight, so there it is a soft white */
.root[data-dark="1"][data-acc="sun"],.root[data-dark="1"][data-acc="apricot"],.root[data-dark="1"][data-acc="mint"]{--acc-wash:rgba(255,255,255,.1)}
.swatches{flex:1 0 100%;display:flex;flex-wrap:wrap;gap:6px 3px}
.swt{appearance:none;border:0;background:none;padding:2px 0;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;width:44px;font:500 11px system-ui,sans-serif;color:#C9CDD3}
.swt i{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--sw);color:var(--sw-ink,transparent);font:500 13px Georgia,serif;font-style:normal;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.swt.c i{width:28px;height:28px;margin:3px}
.swt[aria-pressed="true"]{color:#F5F6F7;font-weight:700}
.swt[aria-pressed="true"] i{box-shadow:0 0 0 2px #15181D,0 0 0 4px #F5F6F7}
.swt:focus-visible{outline:3px solid #1F4FD8;outline-offset:2px;border-radius:8px}
/* focus, in the page layouts: the paragraph you are in stays and the rest fades back */
.root[data-focus="1"]:not([data-layout="thread"]) .para:not(.is-lit),.root[data-focus="1"]:not([data-layout="thread"]) .col h2,.root[data-focus="1"]:not([data-layout="thread"]) .col h3,.root[data-focus="1"]:not([data-layout="thread"]) figure{opacity:.3;transition:opacity .35s}
.th-fill,.th-dot{display:none}
@keyframes thcard{from{opacity:.35;transform:translateY(-8px)}}
` +
  // the thread's rules, written with "&" for its selector prefix
  String.raw`
/* ---------- the thread layout: the article as a line of sentences. Read and coming sentences are one-line rows with a
   dot on the line; the one you are on opens as a card; the next is shown in full. Sections are numbered stops. ---------- */
&{--serif:Georgia,"Iowan Old Style","Times New Roman",serif;--card-radius:18px;--card-shadow:0 16px 34px -18px var(--shadow);--card-in:thcard .28s cubic-bezier(.2,.8,.2,1)}
/* 1. the line, the part of it you have read, and the dot where you are */
& .col{position:relative;padding:0 46px 55vh 48px}
& .col::before,& .th-fill{content:"";display:block;position:absolute;left:28px;top:0;width:2px;border-radius:1px}
& .col::before{bottom:0;background:var(--line)}
& .th-fill{height:0;background:var(--line-read);transition:height .3s ease}
& .th-dot{display:block;position:absolute;z-index:1;left:22px;top:0;width:14px;height:14px;border-radius:50%;background:var(--acc);box-shadow:0 0 0 5px var(--acc-halo);transition:top .3s cubic-bezier(.2,.8,.2,1)}
/* 2. the top of the article: no band of ink; the title is the first card */
& .band{background:none;color:var(--ink);padding:26px 0 4px}
& .band .site{font:600 10px/1.3 system-ui,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--row)}
& .band h1{font:italic 600 calc(var(--size)*1.5)/1.16 var(--serif);letter-spacing:-.015em;color:var(--ink);margin:8px 0 6px;border:1px solid transparent}
& .band h1 span{background:none;color:inherit;padding:0;margin:0}
& .band h1.is-current{background:var(--surface);border-color:var(--border);border-radius:var(--card-radius);box-shadow:var(--card-shadow);padding:.45em .55em .5em;margin:8px -2px 6px 0;animation:var(--card-in)}
& .band .by{font:500 12px/1.3 system-ui,sans-serif;color:var(--row);opacity:1}
/* 3. sections: a numbered ring on the line, "Part n of N" above an italic heading; grey until you reach them */
& h2.sec{position:relative;background:none;color:var(--ink);font:italic 600 calc(var(--size)*1.1)/1.2 var(--serif);letter-spacing:-.01em;margin:1.7em 0 .75em;padding:0;border:0}
& h2.sec small{font:600 10px/1 system-ui,sans-serif;font-style:normal;letter-spacing:.2em;text-transform:uppercase;color:var(--row);margin-bottom:6px}
& h2.sec::before{content:attr(data-n);position:absolute;left:-31px;bottom:calc(.6em - 12px);width:24px;height:24px;box-sizing:border-box;border-radius:50%;border:1.5px solid currentColor;background:var(--paper);font:600 11px/21px system-ui,sans-serif;font-style:normal;letter-spacing:0;text-align:center;color:inherit}
& h3,& h4{position:relative;font:600 calc(var(--size)*.95)/1.3 var(--serif);color:var(--ink);margin:1.3em 0 .6em}
& h3::before,& h4::before{content:"";position:absolute;left:-25px;top:calc(.65em - 6px);width:12px;height:12px;box-sizing:border-box;border-radius:50%;border:1.5px solid currentColor;background:var(--paper)}
& .ahead{color:var(--row)}
/* 4. paragraphs lose their own look: their sentences are the rows. Three levels: the page, the paragraph you are in (a soft panel, its sentences in darker text), and on it the card */
& .col{isolation:isolate}
& .para.is-lit::after{content:"";position:absolute;z-index:-1;inset:-7px -9px -7px -11px;border-radius:16px;background:rgba(128,128,128,.1);background:color-mix(in srgb,var(--ink) 7%,var(--paper))}
& .para.is-lit .chunk:not(.is-current):not(.grp){color:var(--muted)}
&[data-focus="1"] .para.is-lit .chunk:not(.is-current):not(.grp){color:color-mix(in srgb,var(--muted) 55%,transparent)}
& .para{padding:0;margin:0;background:none;box-shadow:none;color:var(--row);font-style:normal;letter-spacing:inherit}
& .para.li::before{display:none}
& .para.first::first-letter{float:none;font-size:inherit;line-height:inherit;font-weight:inherit;padding:0;color:inherit}
/* 5. a row: one line of small grey text, cut with an ellipsis, with its dot on the line */
& .chunk{display:block;position:relative;margin:0 0 .62em -26px;padding:0 0 0 26px;font:400 calc(var(--size)*.72)/1.42 var(--serif);color:var(--row);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:none;border:0;border-radius:0;box-shadow:none;transition:none}
& .chunk::before{content:"";position:absolute;left:3px;top:calc(.71em - 4px);width:8px;height:8px;box-sizing:border-box;border-radius:50%;background:var(--paper);border:1.5px solid var(--line-strong)}
& .chunk.p0{margin-top:1.25em}
& .chunk.p0::before{left:2px;top:calc(.71em - 5px);width:10px;height:10px}
/*    the reading record: grey for read, pink where your pace stopped following the text, a blue ring for marked */
& .chunk.is-read::before{background:var(--dot-read);border-color:var(--dot-read)}
& .chunk.is-off::before{background:var(--off);border-color:var(--off)}
& .chunk.is-marked::before{background:var(--paper);border:2px solid var(--note)}
/*    the sentence after the one you are on: shown in full */
& .chunk.is-next{white-space:normal;overflow:visible;font-size:calc(var(--size)*.82);line-height:1.52;color:var(--muted)}
& .chunk.is-next::before{top:calc(.76em - 4px)}
/* 6. the card: the sentence you are on, at full size, under a small header */
& .chunk.is-current,& .chunk.grp{white-space:normal;overflow:visible;font-size:var(--size);line-height:1.5;background:var(--surface);border:1px solid var(--border)}
& .chunk.is-current{margin:.35em -2px .95em 0;padding:2.05em .95em .85em;color:var(--ink);border-radius:var(--card-radius);box-shadow:var(--card-shadow);animation:var(--card-in)}
& .chunk.is-current:not(.grp)::before,& .chunk.grp-first::before{content:attr(data-hd);left:1.9em;right:1.9em;top:1.45em;width:auto;height:auto;border:0;border-radius:0;background:none;font:600 .5em/1.2 system-ui,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--row);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
& .chunk.is-current .w{color:inherit}
/*    a long sentence in parts: its rows join into one card; the part you are on in ink, the others grey */
& .chunk.grp{margin:0 -2px 0 0;padding:.3em .95em 0;color:var(--row);border-top:0;border-bottom:0;border-radius:0;box-shadow:none;animation:none}
& .chunk.grp.is-current{color:var(--ink)}
& .chunk.grp-first{margin-top:.35em;padding-top:2.05em;border-top:1px solid var(--border);border-radius:var(--card-radius) var(--card-radius) 0 0}
& .chunk.grp-last{margin-bottom:.95em;padding-bottom:.85em;border-bottom:1px solid var(--border);border-radius:0 0 var(--card-radius) var(--card-radius);box-shadow:var(--card-shadow)}
& .chunk.grp:not(.grp-first)::before{left:-23px;top:calc(1.05em - 4px);width:8px;height:8px;background:var(--paper);border:1.5px solid var(--acc)}
& .chunk.grp.is-current:not(.grp-first)::before,& .chunk.grp.is-read:not(.grp-first)::before{background:var(--acc)}
& .chunk.sweep .w,& .chunk.voiced .w{background-image:linear-gradient(var(--acc-wash),var(--acc-wash))}
& .para.pre .chunk{white-space:pre;font:12px/1.45 ui-monospace,monospace;background:var(--surface);border-radius:10px;padding:10px 12px;margin:.7em -2px .7em 0;max-height:3.3em;overflow:hidden}
& .para.pre .chunk::before{display:none}
& .para.pre .chunk.is-current{max-height:none;overflow-x:auto;white-space:pre;font:12.5px/1.5 ui-monospace,monospace;padding:12px 14px}
/* 7. around the text: no progress bar (the line is the progress), Next in the accent, a fade above the buttons */
& .thread{display:none}
& .nb.cta{background:var(--acc);border-color:var(--acc);color:var(--acc-ink)}
&::after{content:"";position:absolute;left:0;right:0;bottom:0;height:104px;background:linear-gradient(rgba(0,0,0,0),var(--paper) 72%);pointer-events:none;z-index:2}
& figure figcaption{padding:6px 0 0}
& .end{padding:26px 0}
/* 8. focus in the thread: everything but the card fades back; the card is outlined in the accent and a little larger */
/*    the text fades; the line on the left, its dots and the section rings stay, so the record of your reading is still there beside the one card */
&[data-focus="1"] .band .site,&[data-focus="1"] .band .by,&[data-focus="1"] .band h1:not(.is-current),&[data-focus="1"] figure,&[data-focus="1"] .para.pre .chunk:not(.is-current){opacity:.22;transition:opacity .3s}
&[data-focus="1"] .chunk:not(.is-current):not(.grp){color:color-mix(in srgb,var(--row) 26%,transparent);transition:color .3s}
&[data-focus="1"] .chunk.is-next{color:color-mix(in srgb,var(--muted) 45%,transparent)}
&[data-focus="1"] .col h2,&[data-focus="1"] .col h3,&[data-focus="1"] h2.sec small{color:color-mix(in srgb,var(--row) 40%,transparent)}
&[data-focus="1"] h2.sec::before{color:var(--row);border-color:var(--row)}
&[data-focus="1"] h3::before,&[data-focus="1"] h4::before{border-color:var(--row)}
&[data-focus="1"] .chunk.is-current,&[data-focus="1"] .chunk.grp{font-size:calc(var(--size)*1.06);border-color:var(--acc)}
&[data-focus="1"] .chunk.is-current:not(.grp),&[data-focus="1"] .band h1.is-current{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc),0 24px 44px -18px var(--shadow)}
&[data-focus="1"] .chunk.grp{box-shadow:none}
&[data-focus="1"] .chunk.grp-last{box-shadow:0 24px 44px -18px var(--shadow)}
@media (prefers-reduced-motion:reduce){& .chunk.is-current,& .band h1.is-current{animation:none}& .th-dot,& .th-fill{transition:none}}
`.replace(/&/g, '.root[data-layout="thread"]') +
  `
.chunk.is-current.voiced .w{background-image:linear-gradient(var(--hl),var(--hl));background-repeat:no-repeat;background-size:0% 100%}
.chunk.is-current.voiced{background:transparent;box-shadow:none}
.chunk.is-current.voiced .w{padding:.12em 0;color:#15181D;transition:background-size .14s linear}
.chunk.is-current.voiced .w.said{background-size:100% 100%}
.root[data-short="1"] .col{max-width:calc(var(--size) * 15 + 78px)}
.root[data-wide="1"] .para{letter-spacing:.02em;word-spacing:.12em;line-height:1.8}
.panel{max-height:calc(100% - 20px);overflow-y:auto}
.panel{position:absolute;top:10px;right:44px;z-index:4;width:min(320px,calc(100% - 56px));background:#15181D;color:#F5F6F7;border-radius:16px;padding:14px;font:14px/1.3 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.set{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 0;border-bottom:1px solid #2B3038}.set:last-child{border-bottom:0}
.set>span:first-child,.set>label{flex:1 0 100%;font-weight:600;color:#C9CDD3;font-size:12px}
.seg{font:600 13px/1 system-ui,sans-serif;padding:10px 12px;border-radius:999px;border:1px solid #3A404A;background:transparent;color:#F5F6F7;cursor:pointer}
.seg[aria-pressed="true"]{background:#FFE14D;color:#15181D;border-color:#FFE14D}.seg:disabled{opacity:.4}
.set select{flex:1 0 100%;font:14px system-ui,sans-serif;padding:10px;border-radius:10px;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A}
.rate{min-width:38px;text-align:center;font-weight:600}
.set-note{font-size:12px;color:#C9CDD3;padding:8px 0}
.page{position:absolute;inset:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;outline:none}
.col{max-width:680px;margin:0 auto;padding:0 0 55vh}
.band{background:var(--ink);color:var(--paper);padding:54px 56px 26px 22px}
.band .site{font:600 12px/1 system-ui,sans-serif;color:#FFE14D}
.band h1{font-size:calc(var(--size)*1.55);line-height:1.15;font-weight:700;margin:12px 0 10px}
.band .by{font:500 13px/1.3 system-ui,sans-serif;color:var(--paper);opacity:.72}
.band h1{color:var(--paper);display:block;min-height:1.15em;overflow-wrap:anywhere}
.band h1 span{border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .12em;margin:0 -.12em}
.band h1.is-current span{background:var(--hl);color:#15181D;transition:background-color .25s}
h2{font-size:calc(var(--size)*1.15);line-height:1.2;margin:34px 22px 6px;padding-top:14px;border-top:3px solid var(--ink)}
h3,h4{font-size:var(--size);line-height:1.25;margin:26px 22px 4px}
.para{position:relative;font-size:var(--size);line-height:1.62;padding:10px 56px 10px 22px;color:var(--muted);transition:color .2s}
.para.is-lit{color:var(--ink);background:var(--surface);box-shadow:inset 4px 0 0 #FFE14D}
.para.quote{font-style:italic;padding-left:36px}.para.li{padding-left:40px}.para.li::before{content:"";position:absolute;left:24px;top:calc(10px + .62em);width:7px;height:7px;background:#FFE14D;border:1px solid #15181D}
.para.pre{font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;color:var(--ink)}
.chunk{cursor:pointer;border-radius:3px;-webkit-tap-highlight-color:transparent}
.root{--hl:#FFE14D}
.chunk.is-current{background:var(--hl);color:#15181D;box-shadow:0 0 0 2px var(--hl);transition:background-color .25s,box-shadow .25s}
.chunk.is-current.sweep{background:transparent;box-shadow:none}
.chunk.is-current.sweep .w{background-image:linear-gradient(var(--hl),var(--hl));background-repeat:no-repeat;background-size:0% 100%;padding:.12em 0;color:#15181D;animation:srw ease-in-out both}
.chunk.is-current.sweep .w:first-child{border-radius:.3em 0 0 .3em}.chunk.is-current.sweep .w:last-child{border-radius:0 .3em .3em 0}
@keyframes srw{from{background-size:0% 100%}to{background-size:100% 100%}}
@media (prefers-reduced-motion:reduce){.chunk.is-current.sweep .w{animation:none;background-size:100% 100%}}
.chunk.is-read{color:var(--read)}
figure{margin:14px 0}figure img{display:block;width:100%;height:auto;background:#E3E6EA}
figure video,figure iframe{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#000;border:0}.vid-out{display:block;width:100%;aspect-ratio:16/9;border:0;cursor:pointer;background:#15181D center/cover no-repeat;color:#F5F6F7;font:italic 600 22px/1.2 Georgia,serif;padding:0 18px}.vid-out small{display:block;font:500 13px/1.4 system-ui,sans-serif;margin-top:8px}figure figcaption{font:13px/1.4 system-ui,sans-serif;color:var(--muted);padding:6px 22px 0}
h2.sec{background:var(--ink);color:var(--paper);border:0;margin:34px 0 8px;padding:18px 56px 16px 22px;font-style:italic}
h2.sec small{display:block;font:600 11px/1 system-ui,sans-serif;font-style:normal;color:#FFE14D;margin-bottom:8px}
.para.first::first-letter{float:left;font-size:3.1em;line-height:.82;font-weight:700;padding:.06em .08em 0 0;color:var(--ink)}
.chunk.is-marked{box-shadow:inset 0 -3px 0 #1F4FD8}
.chunk.is-current.is-marked{box-shadow:0 0 0 2px var(--hl),inset 0 -3px 0 #1F4FD8}
.tab.pink{background:#C2255C;color:#fff;border-color:var(--ink)}
.ans{font:17px/1.55 Georgia,serif;color:#F5F6F7!important;border-left:3px solid #FFE14D;padding-left:12px}
.toc{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}
.toc button{text-align:left;font:italic 600 17px/1.25 Georgia,serif;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A;border-radius:10px;padding:11px 12px;cursor:pointer}
.toc button[aria-current="true"]{border-color:#FFE14D}
.strip{display:flex;flex-wrap:wrap;gap:2px;margin-bottom:12px}.strip i{width:9px;height:14px;border-radius:2px;background:#5B6470}.strip i.on{background:#F5F6F7}.strip i.off{background:#C2255C}
.fig{background:#1E2229;border:1px solid #3A404A;border-radius:12px;padding:12px;margin-bottom:10px;font:14px/1.35 system-ui,sans-serif}
.fig .box{border:1.5px solid #F5F6F7;border-radius:8px;padding:8px 10px;font-weight:600}.fig .box small{display:block;font-weight:400;color:#C9CDD3;margin-top:3px}
.fig .arrow{text-align:center;color:#FFE14D;font-size:18px;line-height:1.1}
.fig .whole{background:#FFE14D;color:#15181D;border-color:#FFE14D;text-align:center;margin-bottom:8px}
.fig .parts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.fig .cols{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fig .cols h3{all:unset;display:block;font-weight:700;color:#FFE14D;margin-bottom:6px}.fig .cols li{margin:0 0 6px 16px}
input.key{width:100%;font:14px ui-monospace,monospace;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A;border-radius:10px;padding:12px;margin-bottom:10px}
.end{font:14px/1.5 system-ui,sans-serif;color:var(--muted);padding:26px 22px}
.tabs{position:absolute;right:0;display:flex;flex-direction:column;gap:6px;z-index:3}
.tabs.top{top:10px}.tabs.mid{bottom:84px}
.tab{writing-mode:vertical-rl;font:600 12px/1 system-ui,sans-serif;padding:12px 7px;border:2px solid var(--ink);border-right:0;border-radius:10px 0 0 10px;background:var(--paper);color:var(--ink);cursor:pointer}
.tab.ink{background:var(--ink);color:var(--paper)}
.nav{position:absolute;right:12px;bottom:14px;display:flex;gap:8px;z-index:3}
.nb{font:600 14px/1 system-ui,sans-serif;padding:11px 16px;border-radius:999px;border:2px solid var(--ink);background:var(--paper);color:var(--ink);cursor:pointer}
.nb.cta{background:#FFE14D;color:#15181D}
.place{position:absolute;left:12px;bottom:18px;font:600 12px/1 system-ui,sans-serif;background:var(--paper);color:var(--ink);border:1px solid var(--line-strong);border-radius:999px;padding:7px 10px;z-index:3}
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
