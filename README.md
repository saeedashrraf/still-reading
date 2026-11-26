# Still Reading?

A reader that shows text one sentence at a time, notices when your pace stops
following the text, and takes you back to where you lost the thread. It also
reads Claude's answers this way, turns the sentences you mark into notes, and
builds a short profile of how you read that Claude can write to.

This is a working prototype. The detector has been tested on simulated readers
and in an emulated phone browser, not yet on real readers or real phones.

## Layout

    src/core.js              text parsing, the pace model, notes, profile, time (no DOM)
    src/app.js               the page: reader, swipes, questions, results, Claude calls, storage
    src/sample.js            the built-in text
    src/style.css            styles, light and dark
    src/index.template.html  page markup
    build.js                 inlines everything into dist/index.html
    dist/index.html          the built page, one self-contained file
    test/core.test.js        18 logic tests with exact expected output, then simulated readers
    test/sim.js              the simulated readers
    test/browser.js          154 checks in headless Chrome (four scenario groups)
    test/deckshots.js        captures the "fits your time" screens
    test/demo.js             films the demo as frames; make-demo.sh encodes them

## Run it

**Inside Claude, with everything switched on.** Open the published Still Reading?
page in Claude on a phone or a computer. Asking Claude, simpler wording, notes
written by Claude, the memory check, the profile description, saving across
devices and saving files all need this host. The first question asks for your
permission to let the page call Claude.

**On your own machine, without Claude.** Build it and open the one file:

    node build.js
    open dist/index.html            # or double-click it; any modern browser

or serve it:

    python3 -m http.server 8000 --directory dist     # then http://localhost:8000

Reading, the pace model, the questions, take-me-back, replay, marking and the
recorded half of the profile all work this way. Data stays in that browser.

**Your own copy inside Claude.** Ask Claude to publish `dist/index.html` as an
artifact and to declare the capabilities `sample`, `db`, `user` and `downloads`.

## Build and test

Needs Node 18 or later. The browser tests also need Playwright and Chrome;
adjust the two paths at the top of test/browser.js if yours differ.

    node build.js
    node test/core.test.js      # 18 logic tests, then the simulated readers
    node test/browser.js        # 154 checks; or: node test/browser.js A   (A, B, C or D)
    sh make-demo.sh             # films the demo video (also needs ffmpeg)

## How it decides

For each sentence it computes a reading load from word lengths, numbers and
punctuation. From your first sentences it learns your pace. A two-state hidden
Markov model then weighs two explanations for each recorded time: you were
reading (time follows the load), or your thumb was on autopilot (a steady,
faster beat that ignores the load). It asks only when the latest sentence looks
off-rhythm and the one before it also fits autopilot better than reading, so one
odd sentence never raises a question. On simulated readers this catches about
three in four lapses of three or more sentences. The idea comes from Franklin, Smallwood
and Schooler (2011) and Mills and D'Mello (2015).

The page moves exactly one sentence per swipe on purpose. If the thumb chose
how much text each flick brings up, steady flicking would look the same
whether you read or not.

## What the page needs from its host

It runs as a single static file. Four optional services light up extra
features when the host provides them through `window.claude.use(name)`:

    sample     ask Claude: answers, simpler wording, notes, memory check, profile
    db, user   keep notes and profile in the reader's private space, across devices
    downloads  save the notes as a Markdown file

Without them it still reads pasted text, detects, replays and keeps its data
in the browser.

## Known limits

- Not validated on real readers. The memory check in the product exists to do that.
- Not run on a real phone or against the live Claude service.
- Languages written without spaces are declined.
- It cannot tell deliberate skimming from drifting.


## The title comes first, and the controls

A text with a title opens with the title highlighted. The first Next (or
swipe) moves to the first sentence; Back from the first sentence returns to
the title. Nothing is timed on the title. Listen says the title first, and
says each section heading as it reaches it.

There is no bar above or below the text. The controls are index tabs stuck
to the right edge of the page, as on a marked-up book, with their words
running down the tab: Stop, Contents and Aa at the top; Listen, Back,
"I drifted" (pink), Help and a tall yellow Next at the bottom, under the
thumb. The text keeps a margin on the right so the tabs never cover it. A
yellow thread down the left edge shows how far you are, and a small marker at
the bottom left says "6 of 26" and the section you are in.

The model: each Help sheet has one line, "Goes to Claude's fast model", with
a Change button that steps through fast, standard and most capable. The
answer says which model replied when the view reports it.

## One hand across every screen

The start page, the paste screen, the paper screen and the results now share
the reader's design: an ink cover band with the title and a marker stroke,
italic section headings with a small stroke, pill buttons, pills that fill
with yellow when chosen, cards without hairlines, and the three other ways in
(Sample, Paste, PDF) as tiles. In the reader, Next and Back are two small
pills at the bottom right; the other controls stay as tabs on the edge. The
title is marked with a thin stroke under its words, not a block over them.

## What pops up

Sheets and panels are cards of ink: they wear the page's colours the other
way round (in dark mode they turn light), open with a marker stroke and an
italic title, and their choices are pills that fill with yellow. Help is a
grid of tiles, each with one big word, a line saying what it does and its
own sign. Contents and Aa open out of their tabs as a card over the page, so
the text underneath no longer moves.

## Reading aloud

"Listen" in the reader's top bar reads the text from the sentence you are on,
and the highlight follows the voice. It uses Claude's voice where the view
offers it (the `tts` capability: four voices; not offered in the mobile apps
or Safari), otherwise the device's own voice (the browser's speech
synthesis). "Aa" has the voice and the speed (0.7 to 1.5). Tapping a sentence
moves the voice there; Help, Stop and leaving the reader stop it. Sentences
you listen to are recorded as not timed, and no attention questions are asked
while it reads. Code blocks and tables are skipped. Where the view has no
voice at all, there is no Listen button and "Aa" says so, pointing to the
phone's own screen reading (Select to Speak on Android, Speak Screen on
iPhone).

## The reading page

Bolder since the first redesign: the title and every section heading sit in a
full-width band of ink (the band shows "2 of 5"), the light behind the
paragraph is tight and sits behind the text so it never covers its
neighbours, a bar of yellow marker runs down the side of the paragraph you
are in, section openings are set larger, subsections and bullets carry a
small yellow square, numbered lists carry ink discs, captions sit in a white
strip with an ink label, and sentences you mark get a stroke of blue marker.

The idea is reading by lamplight: the paragraph you are in is lit (a soft
white glow, drawn as shadow so nothing moves), the rest of the page waits in
shade. One motif carries the structure, a stroke of yellow marker: under the
title, before each section heading, and over the sentence you are on, uneven
at the ends like a real marker. Sections open with a dropped initial and four
words in small capitals; section headings are set in italic. The abstract is
italic behind a hairline. The paper has a faint grain. An asterism closes the
text. The older description below still holds for the controls.

Set for long reading: a title block (what it is, how many sentences, the
title, a short rule), Literata for the text with a sans for abstracts and
captions, section headings under a hairline, subsections one level down,
captions with their label in bold, and a small "equation" tag where an
equation was cut. Paragraphs is the layout to start with; the paragraph you
are in is in full ink with the sentence highlighted, what you have read is
quieter, what lies ahead is toned down. The top bar shows the section you are
in. "Contents" lists the headings and jumps to one. "Aa" holds text size
(six steps), layout (Paragraphs or One sentence per line) and the click sound.

Structure kept from the source: Markdown headings and lists in pasted text;
in plain text, a short line standing alone before a long paragraph is taken
as a heading; from a PDF, sections and subsections ("## Methods",
"### Participants"), the abstract, captions.

Help: "Say this paragraph more simply", "Explain this paragraph", "Rewrite
this paragraph clearly" and "Draw this paragraph". Each opens a sheet that
shows, before anything is sent: a choice of the paragraph or this one
sentence (remembered), the request itself in a box you can edit, and the
class of model it will go to (Quick, Standard or Deep, remembered per
command). The page can only ask for a class; Claude chooses the model within
it, and the answer says which model replied when the view reports it.

## Draw: the kinds of figure

Help > Draw opens on the whole paragraph you are in (the sentence, when it
stands alone) and on "Best fit". It shows the request that will go to Claude
in a box you can edit, and sends nothing until you press "Send to Claude".
"Reset the prompt" writes it again. Choosing "This sentence" or a kind also
writes it again, for that kind alone and with an example of its syntax.

Kinds (27): Best fit, Sequence, Class, Flowchart, States, Table, Bar chart,
and under "More kinds": Steps, Parts, Two sides, Entities, Mind map, Timeline,
Journey, Gantt, Pie, Line chart, Quadrant, Radar, Sankey, Treemap,
Architecture, Blocks, C4 context, Git graph, Requirements, Kanban. Tables,
bar charts and the three plain shapes are drawn by the page; the rest by
Mermaid (`dist/mermaid.min.js`, loaded when a diagram is first drawn, with
links, styling and scripts refused).

Inside a figure: pinch to zoom from half to eight times, drag to move, tap
twice to put it back, or use the −, + and Reset buttons. A request already
answered in the sheet is not sent again. A diagram that will not draw is asked
for once more with the error; after that the page says so and leaves the
request there to change.

## Research papers and other PDFs (the reader inside Claude)

"Upload a PDF", on the start page and on the paste screen, takes a PDF from your device. It is read on the
page with pdf.js (`dist/pdf.min.mjs` and `dist/pdf.worker.min.mjs`, loaded
only when a PDF is opened) and is not uploaded. `paperFromPages` in
`src/core.js` turns the text into a title and sections: it joins lines and
words broken across lines, drops running heads, page numbers, authors,
footnotes and the reference list, removes citation marks (optional), leaves
`[equation]` where an equation was cut out of a sentence, drops table rows,
and keeps figure and table captions as their own paragraphs. The paper screen
lists the sections with reading times; read one, or the whole paper. It says
what it left out.

These are rules of thumb about layout. They are tested on three stand-in
papers typeset for the tests (two-column and single-column LaTeX, and one
from an office program), not on published papers. Scans have no text and are
refused. Figures and tables are not shown.

    node test/pdf.test.mjs     50 checks: layout rules, then the page in a browser

## The feed reader for X and Facebook (browser extension)

`extension/` is a separate, small browser extension. On x.com and facebook.com it
covers the site with a plain reading column built from the posts the site has
already loaded for you. You scroll as usual. When six posts in a row each go by
in under a third of the time it takes to read them, it asks whether you are
still reading.

Install, Chrome or Edge on a computer:
1. Open `chrome://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and pick the `extension` folder.
3. Open x.com or facebook.com while signed in.

Install, Firefox on a computer: open `about:debugging`, "This Firefox",
"Load Temporary Add-on", and pick `extension/manifest.json`. It stays until
Firefox is closed.

Phones: use the single-file version, `dist/still-reading-feed.user.js`
(`node build-userscript.js` rebuilds it). It runs in a userscript manager:
- iPhone: the free Userscripts app for Safari. Save the file into the app's
  folder in Files, enable the extension in Settings > Safari > Extensions, and
  allow it on x.com and facebook.com.
- Android: Firefox with the Violentmonkey add-on. Open its dashboard, make a
  new script, and paste the file's contents.
It only works in the browser, never in the X or Facebook apps.

Reading: every post is split into sentences. "Next sentence" and "Back" (or a
tap on a sentence, or the arrow keys) move a yellow highlight one sentence at a
time, with the reader's click on each step and a double click when you cross
into a new post. "Sound on/off" is in the bottom bar. You can still scroll
freely; Next picks up at the post you are looking at.

Long posts that X cuts short get a "Show the full post" button. It presses X's
own "Show more" underneath. If X opens the post in place, the text is read from
there; if X switches to the post's own page, the reader waits for the full
text, goes back, and keeps the feed as it was. It needs X to still have the
post loaded. On Facebook, "See more" is pressed automatically.

Claude: every post with text has a "Claude" link with Summarize, Simplify and
Rewrite clearly. There are two ways to run them, switched in the same sheet.

With your Claude subscription (the default): each option opens claude.ai/new
with that request and the post filled in. You press send there and read the
answer there. On a computer it is a small window beside the feed. On Android
the sheet has "Opens in": a browser tab, the Claude app, or Chrome. Opening it
in another app lets the phone's split screen or pop-up window show Claude over
the feed. The request is also copied to the clipboard in case Claude's box
arrives empty. "Bring the answer here" on the post is optional: it opens a
small window where a copied answer can be pasted and read sentence by
sentence. The reader never types, sends or reads anything inside Claude: that
would be a script operating the Claude account, which the consumer terms do
not allow. Not confirmed: that the Claude Android app fills in a chat from a
claude.ai/new?q= link (Anthropic documents that for the desktop app, and only
Code links for the mobile app).

With an API key: the result opens in a small window over the feed, with tabs
to switch between the three; Next and Back read it sentence by sentence while
it is open. The post underneath is untouched unless you choose "Put it in the
post", and then "Show the original" puts it back. This needs your own Anthropic API key, asked for on first use.
The key is kept in the extension's storage (or the userscript manager's), never
in the site's storage, and is sent only to api.anthropic.com. Only the text of
the one post you asked about is sent. The extension sends the request from its
background script; the userscript uses the manager's GM.xmlHttpRequest.

Photos open full screen in the reader. GIFs play in place. A streamed video is
played by the site's own player underneath and its picture is mirrored into
the reader; that needs a browser with captureStream (Chrome, Edge, Firefox,
not Safari) and a post the site still has loaded. Otherwise the reader says so
and offers the original layout or the link.

What it does not do: like, reply, repost or post (use "Open on X" or "Original
layout"), or learn your pace. It assumes 240 words a minute. It makes no network requests except to Anthropic when you use a Claude
option; kept posts stay in the browser's storage.

Known weak point: `ADAPTERS` at the top of `extension/feed.js` holds the
selectors for each site's markup. They were written from knowledge of the
sites' markup and tested only against the stand-in pages in `test/fixtures/`.
They have not been run against the live sites, and the sites change.

    node test/extension.js     92 checks against the stand-in pages

## Articles from a link (extension and userscript)

`extension/article.js` runs on any web page except X, Facebook and Claude. When the page holds a long article
(at least four paragraphs and about 220 words) it shows a **Read** button. Tapping it lays the article out as the
reader, over the page: title first, then one sentence lit at a time, with clicks, the pace question, and Help.

- The article is read from the page already open in the browser. The script sends nothing anywhere.
- Help (Simpler, Explain, Rewrite, Draw, Shorten the article) shows the prompt, lets you edit it, and opens
  `claude.ai/new?q=…` in a new tab. A link holds about 6,000 characters, so a long article is cut short for Shorten.
- Menus, adverts, share rows, comments and "read more" lines are dropped by rule (tag, class name, link share).
  The rules are guesses; a site built unusually can lose a paragraph or keep a stray line.
- Paywalled text that the page does not contain cannot be read.

Build the userscript with `node build-article-userscript.js` (writes `dist/still-reading-article.user.js`).
Brought over from the Claude version: Listen (the device's own voice), Contents, I drifted, marking sentences, a
sentence-by-sentence strip at the end, and "Answer here": Simpler, Explain, Rewrite, Shorten and Draw answered inside
the reader with the reader's own Anthropic API key (kept in extension or userscript-manager storage, sent only to
api.anthropic.com). Draw here makes three simple forms (steps, a whole and its parts, two sides); full diagrams,
PDF upload and Claude's own voices stay in the Claude version.

Tests: `node test/article.js` (92 checks, against a stand-in news page and a stand-in archive copy built from plain boxes; never run on a real site).
The article is found by layout (blocks of text, their size and weight), not by tag names, so pages without paragraph tags work too.

## Highlight settings (both versions)

Under Aa, "Highlight" has two switches, both on by default. **Word by word** lays the highlight down one word at a
time at reading pace: 230 words a minute to begin with, your own measured pace once the tracker has one, and the
voice's pace while listening; longer words take longer. **Changing colours** gives each step the next of five
highlighter colours. With both off, the sentence lights at once in yellow. Reduced-motion settings turn the sweep off.

## Reading aids (both versions)

Under Aa:
- **Focus** (off to begin with): in the thread, everything but the card fades and the card is outlined in the accent;
  in the page layouts, the paragraph you are in stays and the rest fades.
- **Short lines** (off): narrows the column to about fifteen letter-widths.
- **Wider spacing** (on): slightly more room between letters, words and lines.
- **Text size** has two smaller steps (down to about 13 px).
- **Word by word** is now off to begin with: the highlight is still unless switched on.
- **Follow the voice** (on, while listening): if the device voice reports its words, the highlight fills exactly up to
  the word being spoken; if it does not (and with Claude's voices, which report sentences only), it runs at the voice's pace.

## The thread layout (the default)

The article is a line of sentences down the left of the page. Sentences you have read, and those still to come, are
one quiet line each; the one you are on opens as a card with a small header ("Sentence 9 · ¶5 · 2 of 3"); the next
sentence is shown in full. Sections are numbered stops on the line, greyed until you reach them.

- **Reading record.** Read sentences get a grey dot; where the model thinks your pace stopped following the text the
  dot turns pink; marked sentences get a blue ring. The line is filled down to where you are.
- **Long sentences.** In the thread, sentences over about 28 words are cut where a clause ends (`;`, `:`, a dash, or
  `, and / but / which …`), and each part is a step of its own. The card shows the whole sentence with the part you
  are on in ink. Without a clause break a sentence stays whole. Aa → Long sentences → Keep whole uses the old 45-word
  limit; it applies to the next text opened, because the text is cut into steps when it opens.
- **Colour.** Aa → Theme: Paper, Cream, Sage, Mist, Graphite, Night. Aa → Accent: Ink, Sun, Apricot, Fern, Mint,
  Lilac (the dot, the Next button, the focus outline). Pink and blue stay reserved for "off pace" and "marked". With
  no theme chosen, the page follows the device's light or dark setting.
- **Focus.** In the thread: everything but the card fades and the card is outlined in the accent. In the page
  layouts: the paragraph you are in stays and the rest fades. The earlier full-screen phrase stage is gone. The article reader (0.22.0) has the same thread, themes, accents,
  long-sentence parts and focus; its settings start with the same Theme and Accent rows.
- **Scrolling.** The card moves down the line; the page scrolls only when the card leaves the upper half.
- "Paragraphs" and "One sentence per line" remain under Aa → Layout.

Tests: scenario T in `test/browser.js` (28 checks). The older scenarios run on the page layout (`window.__srPlain`).

## Since the thread (article reader 0.22.0)

- **The paragraph you are in** sits on a soft panel in the thread: three levels, the page, the paragraph, and on it the
  card with the sentence. Its other sentences are in darker text than the rest.
- **Each step** (under Aa, thread only) replaces "Long sentences": A few words (phrases of at most about twelve words,
  cut at clause ends, commas and joining words, shown inside their whole sentence), Long sentences in parts (the start),
  or A whole sentence. It applies from the next text opened.
- **Videos** in the article reader: a video file the page names plays in the reader with its poster and caption; a
  player frame from a known video host is shown at 16:9; a video the page streams through its own player cannot be
  moved, so the reader shows its poster and a button that closes the reader at the video.
- **The userscript is built plain ASCII and compact** (`ascii-safe.js`, then esbuild without whitespace minifying):
  a soft hyphen in the source was being dropped on the way to the userscript manager, which made 0.20.0–0.21.0 a
  syntax error. `SR_DIR=<folder> node test/article.js` runs every check against the bundled file.
