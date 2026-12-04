# Architecture

Still Reading? is three programs built from one source tree. They share a core of pure logic and a
small layer of reader code. This page says where each part lives, how one reading flows through
the modules, and how the build, the tests and the structure check work.

## Layers

```
                 src/core          pure logic: text, the tracker, time, notes, profile, papers
                    ^
                 src/reader        what the readers share: still no DOM, no knowledge of the program
                 ^    ^    ^
                /     |     \
         src/app  src/article  src/feed     the three programs
```

The rule: a file may import from its own folder and from the layers below it, never from beside
it. `src/core` imports only from itself; `src/reader` from itself and `src/core`; each program
from itself, `src/reader` and `src/core`. The three programs never import each other. `src/core`
and `src/reader` import no packages, and every relative import stays inside `src/`.
`npm run check` enforces this. Code that two programs need goes into `src/reader`, written so that
each program hands it what it needs: it never touches the DOM.

## Folders

| Folder | What lives there |
| --- | --- |
| `src/core` | Pure logic: tracker, simulated readers, time, notes, profile, quiz, figures, papers |
| `src/core/text` | Text to chunks: `blocks.js`, `sentences.js`, `measure.js`, `steps.js` |
| `src/reader` | Shared by the readers: step size, thread, re-cut, highlight, voice, sound, themes |
| `src/app` | The Claude version: start-up, session, reader view, Aa panel, probes, memory, PDFs |
| `src/app/help` | Help: the menu, Simpler, Explain, Rewrite, Draw, Shorten, asking Claude |
| `src/app/results` | The end of a session: results screen, trace chart, replay, memory check |
| `src/app/styles` | The page's stylesheets; `tokens.css` holds the colour and size tokens |
| `src/article` | The article reader: finding the article, drawing it, session, sheets, Help |
| `src/feed` | The feed reader: site adapters, harvest, reading column, pace per post, kept posts |
| `extension` | `manifest.json`, `background.js`, icons, and the built content scripts |
| `build` | `build.mjs` (the build), `ascii-safe.js`, `tools.js` (finds the tools) |
| `scripts` | `check.js`, `test-all.js`, `demo.js` and `deckshots.js` (film the page), `tune.js` |
| `test` | One folder per suite, `helpers` (runner, loaders, stand-ins), `fixtures` |
| `dist` | Built files: the page and the two userscripts |

`src/core/index.js` exports the 28 names the programs and tests use, each by name and all together
as one default object, imported as `core`.

## One reading, from start to finish

### The Claude version

1. **Open a text.** `main.js` wires the start page: the sample (`sample.js`), the paste screen, a
   question to Claude (`help/ask-claude.js`, `askClaude`) and a PDF (`pdf.js`). Each ends in
   `startSession()` in `session.js`.
2. **Cut it into chunks.** `startSession()` calls `core.parse()` (`src/core/text/steps.js`) with
   `cutOptions()` from `settings.js`, which asks `cutOptionsFor()` in `src/reader/settings.js`. It
   makes the session object, `app.session`, and a `core.Tracker` seeded with the pace saved last
   time.
3. **Show a chunk.** `renderText()` in `reader-view.js` draws the text. `setCurrent()` in
   `session.js` marks the current chunk, paints the highlight (`highlight.js`) and the thread
   (`thread.js`), scrolls it into view and notes the time it appeared.
4. **Time it.** `onNext()` in `session.js` takes the seconds since then (the clock in `util.js`)
   and calls `tracker.record(i, seconds, kind)`. The kind says whether the time counts: `read`, or
   `away`, `aside` (code, Help, listening) or `skip` (jumped past).
5. **The tracker judges the pace.** `src/core/tracker.js` weighs two explanations for each time:
   reading (it follows the chunk's load) or off the text (a steady beat that ignores the load).
6. **A probe.** `shouldAsk()` in `probes.js` decides whether to ask now: on a strong suspicion
   (`tracker.flagNow()`), or now and then at random as a control. `openProbe()` asks "Just now,
   where was your mind?". "Somewhere else" leads to `offerRewind()`, which uses
   `tracker.rewindTarget()` to offer the place where the lapse began.
7. **Results.** After the last chunk, `finish()` in `results/finish.js` tallies the answers, saves
   the pace and the marked sentences (`store.js`), and shows `results/results.js` with the trace
   (`results/trace-chart.js`), replay (`results/replay.js`) and the memory check
   (`results/quiz.js`).

### The article reader

1. **Open a text.** `start()` in `main.js` stays out of frames, X, Facebook and claude.ai, makes
   the page (`makePage()` in `view.js`) and loads the settings. `offer()` shows the Read button
   when `extract()` (`extract.js`) finds an article that `longEnough()` accepts.
2. **Cut it into chunks.** `open()` calls `build()` in `view.js`: each paragraph is cut with
   `core.parse()`, drawn, and put in the session object, `state.session`, with its own tracker.
3. **Show a chunk.** `paint()` in `view.js`, with `thread.js` and `highlight.js`.
4. **Time it.** `step(1)` in `session.js` calls `record()`, which passes the seconds since
   `setCur()` to `tracker.record()`. The tracker judges the pace as above.
5. **A probe.** When the tracker is ready, `flagNow()` is true and more than 8 steps have passed
   since the last question, `step()` calls `ask()` in `sheets.js`; "Somewhere else" calls
   `goBack()`.
6. **Results.** `finish()` in `sheets.js` shows a summary and a strip of one mark per sentence.

### The feed reader

1. **Open a text.** `main.js` runs only on a site that `sites.js` knows. It builds the view
   (`view.js`), loads `saved` (`storage.js`) and calls `harvest()` whenever the site's page
   changes.
2. **Cut it into chunks.** `harvest()` (`harvest.js`) reads each post with the site's adapter
   (`A.posts()`, `A.read()` in `sites.js`). `addPost()` in `posts.js` measures it with
   `core.measure()`; `renderText()` splits it into sentences with `core.splitSentences()`.
3. **Show a chunk.** Next and Back (`stepBy()` in `posts.js`) move a highlight one sentence at a
   time. Free scrolling works too.
4. **Time it.** `tick()` in `track.js` runs on scroll and every half second and adds the time on
   screen to the current post.
5. **Judge the pace.** No tracker here. When you move past a post, `settle()` in `track.js` calls
   it fast if it was on screen for under `FAST` (0.3) of its time at 240 words a minute. Posts
   under 6 words do not count.
6. **A probe.** After `RUN` (6) fast posts in a row, outside the cooldown, `ask()` in `sheets.js`
   asks "Still reading?". `openStop()` there sums up the visit.

## State objects

Each program keeps what several modules read and change in one exported object, so every module
sees the same values. Write to the object's fields; never keep a copy of one in a module.

- **`app`** (`src/app/state.js`): `session`, the reading open now (title, text, chunks, blocks,
  tracker, current chunk, notes, events, untimed chunks, the open sheet), and `chunkEls`, its
  elements; the memory (`mem`, `remote`, `inboxItems`, `syncState`, `downloads`); the current
  view; the headings (`toc`); the highlight elements; the conversation with Claude (`chat`,
  `claudeOK`, `timeBudget`); the result, replay and quiz; the open PDF (`paper`, `paperPart`).
- **`state`** (`src/article/state.js`): `session`, made by `build()` in `view.js` (chunks,
  paragraphs, headings, tracker, current chunk, marks, timed chunks); `art`, the article
  `extract()` found; whether the voice is speaking; the sound setting and click count; `askJob`,
  raised to drop a late answer. `now()` beside it is the clock.
- **`feed`** (`src/feed/state.js`): the posts and their keys, the current post and sentence
  (`cur`, `at`), the run of fast posts, the questions asked and the cooldown, whether the reader
  is showing, the site path, and Claude's version of a post in the small window (`mini`). `now()`
  is the clock.

Saved settings live apart from these:

- the Claude version: `app.mem` (`store.js`), under `still-reading:v1` in the page's storage,
  mirrored to the reader's private space when Claude offers one;
- the article reader: `voice` (`settings.js`), under `still-reading-article:settings` in the
  extension's or userscript manager's storage;
- the feed reader: `saved` (`storage.js`), settings and kept posts, under `still-reading-feed:v1`
  in the extension's storage, or in the page's storage when it runs as a userscript.

## How Claude is reached

**The Claude version** runs inside Claude and asks the host through `window.claude.use(name)`:
`sample` for answers (`sampleFn()` in `help/ask-claude.js`), `db` and `user` for the private space
(`store.js`), `downloads` for saving files, `tts` for Claude's voices (`voice.js`). The page asks
for a class of model (quick, standard, deep); the host picks the model. Without `window.claude`,
the parts marked `needs-claude` are hidden, Help does not open, and the rest works.

**The article and feed readers** use the reader's own Anthropic key, through `makeClaudeClient()`
in `src/reader/claude-client.js` (made in `src/article/claude-client.js` and
`src/feed/claude.js`).

- The key is kept in the extension's storage or the userscript manager's storage (`GM.setValue`),
  never in the page's own storage. Without either, it is kept in memory until the page closes.
- Requests go only to api.anthropic.com: in the extension through `extension/background.js` (a
  content script may not call other sites), in a userscript through `GM.xmlHttpRequest` (the
  header declares `@connect api.anthropic.com`), else with `fetch`.
- Model names change, so several are tried in turn and the one that answers is remembered.
- Both readers can also open `claude.ai/new?q=...` with the request filled in, cut to 6,000
  characters, for a reader who uses their own Claude subscription.

## Translation on the device

The article and feed readers can translate as you read, without sending the text anywhere. The
Translate tab (article) or button (feed) opens a sheet with two languages; the first use of a pair
downloads its language pack, and after that the translation runs on the device. While it is on,
the current chunk (article) or sentence (feed) is shown translated in its place, and everything
else as written: `paintWords` in `src/article/highlight.js` asks `translationOf(chunk)`, and
`stepTo` in `src/feed/posts.js` calls `paintTranslation()`. Translations are kept by their text
and the next one is fetched ahead.

- `src/reader/translate.js` reckons: the 17 languages, the 29 packs, which packs a pair needs (one,
  or two through English), a pack's files and sizes, the lines shown to the reader. No DOM, no
  network.
- `src/reader/translate-files.js` downloads a file and keeps it. As the extension, the background
  script downloads and keeps one copy for every site. As a userscript, the files are kept in the
  site's own IndexedDB, so each site downloads its own copy.
- `src/reader/translate-engine.js` starts the engine and translates. The engine is Bergamot, the
  one behind Firefox's offline translation: its script and WebAssembly come from the npm package
  `@browsermt/bergamot-translator` on cdn.jsdelivr.net, and the packs from Mozilla's bucket on
  storage.googleapis.com. It runs in a worker made from the downloaded script, or on the page's
  own thread where a site allows no such worker.
- `src/reader/translate-panel.js` is the inside of the sheet, shared by both readers;
  `src/article/translate.js` and `src/feed/translate.js` put it in each reader's own sheet and
  hold the translating-as-you-read state.

Holding a word translates that one word with the same two languages. `src/reader/word-hold.js`
finds the word under a press of half a second, shows a bubble beside it and builds the list of
saved words; `src/reader/words.js` keeps that list in order (newest first, 500 at most). Each
reader stores the list with its other settings.

The tests cannot download the real engine. `test/helpers/translate-stand-in.js` answers for the
two hosts with a stand-in that keeps the engine's contract, so downloading, keeping, the worker,
the page fallback and the failure path all run for real; the translating itself does not. The
Claude version has no Translate button: a page inside Claude may not download the packs.

## The build

`npm run build` runs `build/build.mjs`. It bundles each program from its `main.js` with esbuild as
one script that runs where it is put, and writes:

- `dist/index.html`: `src/app/index.template.html` with the stylesheets (in `APP_STYLES` order)
  and the bundle put in at its markers. One self-contained file, because the page is published as
  one document. The PDF and diagram libraries are copied beside it and loaded only when needed.
- `extension/article.js` and `extension/feed.js`: the extension's content scripts.
- `dist/still-reading-feed.user.js` and `dist/still-reading-article.user.js`: the userscripts,
  with a `// ==UserScript==` header and the version from `extension/manifest.json`.

The userscripts are plain ASCII. `asciiSafe()` in `build/ascii-safe.js` writes every other
character in a string, template or regular expression as an escape. A soft hyphen, a zero-width
space or a curly quote can be dropped or re-encoded by a download, a copy and paste or a
userscript manager, and the script then no longer parses; an escape survives. The build fails if
anything non-ASCII is left or the script does not parse.

The article userscript is also made compact by `compact()`: shorter names, no comments, no
indentation, but still one statement per line, with any line over 520 characters broken after a
comma. This is the form proven to install in Firefox's userscript managers. Its last line is
`// end of Still Reading? for articles <version>`. `SR_READABLE=1 npm run build` skips compacting.

The article reader does not open PDFs, so its userscript leaves out the paper code: a build plugin
swaps `src/core/paper.js` (and `citations.js`, which only it imports) for `paper-stub.js`, which
has the same names, empty. The build fails if the swap no longer happens.

## The tests

Each suite is `test/<suite>/run.js`, which lists its files for `runSuite()` in
`test/helpers/runner.js`. Files in one array share a page and run in order; each can pick up what
the one before left in `shared`. Naming files on the command line runs only those (and the ones
before them in their group). `npm test` builds and runs every suite through `scripts/test-all.js`.

| Suite | What it runs | The total it prints |
| --- | --- | --- |
| `test/core` | the core under Node, then simulated readers | `19 fixture tests passed` |
| `test/reader` | `src/reader` under Node | `41 fixture tests passed` |
| `test/app` | the built page in headless Chrome | `301 checks, 0 problem(s)` |
| `test/app/pdf` | layout rules on stand-in papers, then the page | `50 checks, 0 problem(s)` |
| `test/article` | the article script on stand-in pages | `181 checks, 0 problems` |
| `test/feed` | the feed script on stand-in X and Facebook pages | `106 checks, 0 problem(s)` |
| `test/bundle` | the article userscript's form, then the article checks | `bundle: 0 problem(s)` |

The simulated readers (`test/helpers/sim.js`, `test/core/simulate.js`) assume the lab finding:
lapses are faster than reading and ignore the text. They check the code against its own
assumptions; they are not evidence about real people. In the bundle suite two article checks that
read the source text are expected to fail on compacted code, and are listed as such.

The Node suites load `src/` through esbuild in memory (`test/helpers/src.js`,
`test/reader/load.js`). The browser suites drive Chrome at `/usr/bin/google-chrome` through
Playwright, mostly at phone size with touch, and count checks with `check()` from
`test/helpers/checks.js`.

- **The fake clock.** Every program reads time through `window.__srNow` when it is set. The tests
  set `window.__srNow = () => window.__t` and move `window.__t` forward, so every timing is exact.
- **Mocks.** `installPlatform()` in `test/helpers/app-platform.js` stands in for `window.claude`
  and its `sample`, `db`, `user` and `downloads`. `window.__srClaude` answers the article and feed
  readers' requests to Anthropic. `window.__srSpeech` and `window.__srUtterance` stand in for the
  speech engine. `window.__srSite` tells the feed reader which site a stand-in page is.
- **Switches.** `window.__srPlain` starts in the page layout instead of the thread;
  `window.__srSkipTitle` starts on the first sentence instead of the title.
- **Stand-in pages** in `test/fixtures` are served from a local address. Screenshots go to
  `shots/`.

## The structure check

`npm run check` (`scripts/check.js`) reads the `.js`, `.mjs`, `.cjs`, `.css` and `.html` files
under `src`, `build` and `test`, and fails when:

- a line is over 120 characters;
- a file is over 300 lines;
- an import breaks the layer rules above.

Exempt from the line limit: HTML and CSS files, lines with a `data:` URL, comment lines that hold
a web address, lines inside a template that spans several lines, and lines whose length comes from
one string, template or regular expression of 60 characters or more when the rest fits.
`test/fixtures` and `scripts` are not read. `node scripts/check.js --all` lists every long line.
