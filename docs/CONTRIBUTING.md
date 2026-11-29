# Contributing

Read `docs/ARCHITECTURE.md` first for the layers and where things live, and `docs/GLOSSARY.md` for
the words. This page is about making a change safely.

## Setup

Nothing is installed by this project and nothing needs the network. `build/tools.js` finds each
tool with a normal `require` first, then in `/opt/npm-tools/node_modules` and
`/opt/node-tools/node_modules`. It needs esbuild and acorn for the build, pdfjs-dist and mermaid
(copied beside the page), and Playwright for the browser suites. The browser suites start Chrome
at `/usr/bin/google-chrome`; change `executablePath` in `test/helpers/app.js`, `article.js`,
`feed.js` and `test/app/pdf/page.mjs` if yours is elsewhere. If a tool is missing, the error names
every place it looked.

## The daily loop

1. Edit the source under `src/` (never the built files in `dist/` or `extension/article.js` and
   `extension/feed.js`).
2. `npm run build`.
3. Run the suite for the folder you changed: `npm run test:core`, `test:reader`, `test:app`,
   `test:pdf`, `test:article`, `test:feed`, `test:bundle`. A change in `src/core` or `src/reader`
   reaches every program, so run every suite that uses it. Add file names to run only those, for
   example `node test/article/run.js help`.
4. `npm run check`.
5. Before you finish, `npm test` runs the build and every suite in turn.

## The rules

- **A commit either moves code or changes it, never both.** Moving is cut and paste plus the
  imports and exports it needs. A reviewer can then trust that a move changes nothing.
- **Never rename** DOM ids, class names, storage keys, saved-setting names or the `window.__sr...`
  hooks (such as `__sr`, `__srArticle`, `__srFeed`, `__srPlain`, `__srNow`, `__srSkipTitle`,
  `__withTitle`, `__srClaude`, `__srSpeech`, `__srUtterance`, `__srSite`). The tests find the page
  through them, and readers' saved settings are stored under those keys.
- **Keep the layers.** The three programs never import each other. Shared code goes into
  `src/reader` and never touches the DOM.
- **Keep the 28 names** `src/core/index.js` exports: programs and tests rely on them.
- **One browser suite at a time.** They are timing-sensitive. Two at once on one machine can fail
  for no reason in the code. If a suite fails once on something that looks like timing, run it
  once more before believing it.
- **A failing test means the change is wrong**, not the test, unless you meant to change what the
  program does.
- **Rebuild in a commit of its own.** The built files are kept in the repository so they can be
  installed from it; commit them apart from source changes.
- Lines at most 120 characters and files at most 300 lines (`npm run check`).

## Recipes

### Add a setting

The Claude version:

1. Add a button to the Aa panel in `src/app/index.template.html`: a `<button class="seg">` with a
   new id, inside a `<div class="set">` row of `#settings`.
2. In `src/app/settings.js`, read the setting from `loadStore()` with its default (as `aidOn()`
   does) and apply it to the page, for example as a `data-` attribute on `#reader` (as
   `applyAids()` does). `renderText()` in `reader-view.js` calls `applySize()`, which applies the
   aids, each time a text opens.
3. In `initSettingsPanel()` in `src/app/settings-panel.js`, add a branch for the button's id:
   change `store`, call `saveStore(store)`, apply, and repaint.
4. Show the button's state in `paintHl()` in the same file (`aria-pressed`).
5. Style it in `src/app/styles/`, keyed on the attribute.

The article reader:

1. Add the field and its default to `voice` in `src/article/settings.js`. If an old saved value
   must be read differently, raise `v` and move it over in `takeSaved()`.
2. Apply it in `applySettings()` in the same file, for example `root.dataset.x = ...`.
3. Add a row in `paintPanel()` in `src/article/settings-panel.js` with `row()` and
   `seg(id, text, run, pressed)`; `seg` saves, applies and redraws the panel.
4. Style it in `src/article/styles-page.js` or `styles-thread.js` as `.root[data-x="1"] ...`.

The feed reader keeps its few settings in `saved` in `src/feed/storage.js`; the sound switch in
`src/feed/main.js` shows how one is wired.

### Add a theme or an accent colour

1. In `src/reader/themes.js`, add a theme to `THEME_ROWS` (`[name, label, ink, dark]`) and its
   page colour to `PAGE`, or an accent to `ACCENTS` (`[name, label, colour]`). Add it at the end:
   the article reader falls back to the fifth theme (Graphite) by position. Pink and blue are
   never accents; they mean off pace and marked.
2. The Claude version: add `:root[data-th="name"] { ... }` restating the tokens of `tokens.css`,
   or `:root[data-acc="name"] { --acc ... }`, to `src/app/styles/themes.css`. A bright accent also
   goes in the rules there that soften the highlight on a dark page.
3. The article reader: add `.root[data-th="name"]{...}` or `.root[data-acc="name"]{...}` to the
   `THEMES` string in `src/article/styles-themes.js`, and a bright accent to the `data-dark="1"`
   rule.
4. The swatches are drawn from the tables, so nothing else needs to change. Update
   `test/reader/themes.js`, which checks the tables row by row.

### Add a Help action

The Claude version:

1. Add a tile to the list `b` in `onHelp()` in `src/app/help/menu.js`:
   `{ id, big, glyph, label, run }`, with a new id.
2. For another way to rework the passage, add the kind to `ASK` in `src/app/help/ask-claude.js`
   (`label`, `title`, `wait`, `tier`), add its wording to `helpPrompt()` in
   `src/app/help/rephrase.js`, and set `run: () => openAsk(i, para, 'kind', back)`. The sheet then
   offers it beside Simpler, Explain and Rewrite.
3. For anything else, write a module in `src/app/help/` that sets `app.session.sheet` and opens
   its sheet with `openSheet()` from `src/app/probes.js`, and calls `back` when it closes.
4. Time spent in Help is not timed: `onHelp()` already marks the chunk untimed.
5. Add checks to `test/app/help.js`.

The article reader:

1. Add an entry to `ASK` in `src/article/help.js`: `key: [tile label, small line, prompt]`.
   `openHelp()` makes a tile with the id `help-<key>`, and `openAsk()` shows the prompt to edit.
2. Add the answer's title to the map at the end of `answerHere()` in the same file. Its answer
   length is set in the call to `claude()` there.
3. Add checks to `test/article/help.js` or `answers.js`.

### Add a video host to the article reader

1. Add the player's address to `VIDEO_FRAME` in `src/article/media.js`, written as the start of
   its embed URL (as `player\.vimeo\.com\/video\/`). A frame is kept only when it matches; it is
   then shown at 16:9 by `videoFigure()`.
2. Test it in `test/article/videos.js` with a page of your own: `test/fixtures/video.html` is
   checked for an exact list of videos, so adding a frame there changes an existing check.

### Add a site rule to the feed reader

1. In `src/feed/sites.js`, make `site` recognise the host, and add an adapter to `ADAPTERS`:
   `name`, `posts()` (the post elements on the page), `read(a)` (one post as
   `{ key, url, author, handle, time, text, quote, images, video, context, more }`, `null` to pass
   it over after `skip(why)`, or `'later'` to read it again on the next pass), and `moreSel` if
   the site cuts long posts behind a link.
2. Add the site's addresses to the feed content script's `matches` and the article content
   script's `exclude_matches` in `extension/manifest.json`.
3. Add them to the feed userscript's `match` lines and the article userscript's `exclude` lines in
   `build/build.mjs` (`FEED_SITES` and the lists beside it).
4. Add the host to the check at the top of `start()` in `src/article/main.js`, which keeps the
   article reader off the feed sites.
5. `src/feed/report.js` has one branch for X only; see whether the new site needs its own.
6. Add a stand-in page to `test/fixtures`, serve it from `test/helpers/feed.js` (the server and
   `fix()`), open it with `open(browser, file, site, viewport)`, and list the new test file in
   `test/feed/run.js`.

### Add a test

Under plain Node (`test/core`, `test/reader`):

1. Make `test/core/<name>.js` that exports `() => { test('<name>: what it shows', () => {...}) }`,
   with `test` from `../helpers/core-test.js`, the core from `../helpers/core.js` and
   `node:assert/strict`. For `src/reader`, load a module with
   `require('./load.js').reader('<file>')`.
2. Add `<name>` to `files` in the suite's `run.js`. The printed total grows by one per test.

In a browser (`test/app`, `test/article`, `test/feed`):

1. Make `test/<suite>/<name>.js` that exports `async (env, shared) => {...}`. `env.browser` is the
   browser; the article suite also gives `env.base`, the address of the stand-in pages.
2. Open a page with the suite's helper: `newPage()` in `test/helpers/app.js`, `open()` in
   `article.js` or `feed.js`. The helpers set the fake clock; move it with `window.__t += ms`.
3. Count each check with `check(ok, message)` from `test/helpers/checks.js`. Write the message as
   what should happen.
4. List the file in the suite's `run.js`. Put it in an array after another file to continue on
   that file's page through `shared`.
5. `npm run build`, then run the suite.
