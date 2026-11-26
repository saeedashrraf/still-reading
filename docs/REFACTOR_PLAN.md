# Refactoring plan (working copy for whoever does the work)

The goal: the same programs, behaving exactly the same, in small modules a newcomer can follow.
**No behaviour changes.** If you find a bug, write it down in your report; do not fix it here.

## The three programs

- **Claude version**: the published page, built to one file `dist/index.html`.
- **Article reader**: a userscript (`dist/still-reading-article.user.js`) and browser extension for any article page.
- **Feed reader**: a userscript (`dist/still-reading-feed.user.js`) for X and Facebook.

## Target layout

```
package.json           build, test and check commands
docs/                  ARCHITECTURE.md  CONTRIBUTING.md  GLOSSARY.md  (written in the last step)
src/
  core/                pure logic. No DOM, no browser globals. Runs under plain Node.
    text/              blocks.js  sentences.js  steps.js  measure.js
    tracker.js  simulate.js  time.js  notes.js  profile.js  quiz.js  figure.js  paper.js
    types.js           JSDoc typedefs: Step, Session, Settings
    index.js           re-exports everything the programs use
  reader/              the reading engine every program shares. May use core/. Knows nothing of app/article/feed.
    session.js  settings.js  thread.js  highlight.js  voice.js  sound.js  themes.js  claude-client.js
    styles/            tokens.css  themes.css  thread.css  page.css
  app/                 the Claude version
    main.js (start-up and wiring only)  store.js  views.js  home.js  reader-view.js  settings-panel.js  swipe.js
    probes.js  help/{rephrase,figure,shorten,ask-claude}.js  results/{trace-chart,results,replay,quiz}.js
    notes.js  profile.js  pdf.js  chat-bridge.js  styles/  index.template.html
  article/             main.js  extract.js  media.js  view.js  settings-panel.js  sheets.js  styles.js
  feed/                main.js  sites.js  posts.js  view.js  sheets.js  media.js  kept.js
extension/             manifest.json  background.js  icons/   (content scripts are built into it)
build/                 build.mjs  ascii-safe.js
test/                  core/  reader/  app/  article/  feed/  bundle/  helpers/  fixtures/
dist/                  built files
```

Module names inside a folder may differ where the code suggests a better split; the three layers may not.

## Rules

1. **Layers.** `core` imports nothing outside `core`. `reader` imports only from `core` and `reader`.
   `app`, `article`, `feed` import from `core`, `reader` and their own folder; never from each other.
2. ES modules (`import` / `export`), bundled by esbuild (it is installed: `/opt/npm-tools/node_modules/esbuild`).
3. No file over about 300 lines; no line over 120 characters (CSS data URLs and test fixtures excepted).
4. A commit either moves code or changes it, never both. Moving means cut and paste plus the imports/exports needed.
5. Test hooks stay: `window.__sr`, `window.__srArticle`, `window.__srPlain`, `window.__srNow`, `window.__srSkipTitle`,
   `window.__withTitle`, `window.__srClaude`, `window.__srSpeech`, `window.__srUtterance` and the DOM ids and class
   names the tests use. Do not rename ids, classes, stored-setting keys or storage keys.

## Things that must keep working exactly

- `dist/index.html` is ONE self-contained file (the page is published as a single document). The PDF and diagram
  libraries are copied beside it by the build (`pdf.min.mjs`, `pdf.worker.min.mjs`, `mermaid.min.js`).
- The userscripts are **plain ASCII**, no line longer than about 550 characters, no line ending in a backslash,
  one statement per line (not whitespace-minified), and end with the line `// end of Still Reading? for articles <version>`
  (article) . They start with the `// ==UserScript==` header as today. This exact form is the one proven to install
  in the owner's Firefox; `build/ascii-safe.js` and the post-processing in today's `build-article-userscript.js` do it.
  The article userscript leaves out the PDF-paper code of the core.
- The extension (`extension/manifest.json`) must still load: its content scripts become built files.

## Environment

- No network. Do not run `npm install`. Tools are in `/opt/npm-tools/node_modules` (playwright, esbuild, acorn,
  pdfjs-dist, mermaid) and `/opt/node-tools/node_modules/.bin/prettier`. Chrome is `/usr/bin/google-chrome`.
  Resolve them through one helper that tries a normal `require` first and falls back to those folders.
- The machine has 2 CPUs. Browser suites take minutes and are timing-sensitive: never run two browser suites
  at once, and do not run them more often than you need.
- Suites today and what they must keep reporting: `node test/core.test.js` (19 passed), `node test/browser.js`
  (301 checks, 0 problems, about 6 minutes), `node test/pdf.test.mjs` (50), `node test/article.js` (140),
  `node test/extension.js` (92). `SR_DIR=<folder> node test/article.js` runs the article checks against a
  bundled userscript placed in that folder as `article.js` beside an empty `core.js`, `manifest.json`,
  `background.js` and `icons/` (138 of 140 pass; the two that fail scan source text for addresses).

## Git

- Work on the branch you are given. Commit as the repository owner and nobody else:
  `git -c user.name=saeedashrraf -c user.email=48128381+saeedashrraf@users.noreply.github.com commit ...`
- No "Co-Authored-By", no session links, no mention of AI tools in commit messages. Never push.

## Reports

End with a report of at most 15 lines: what you did, the exact test totals you got, anything left undone,
any bug or surprise you noticed. Do not paste code or diffs into the report.
