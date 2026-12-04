# Tests

Every suite is a folder with a `run.js` that runs its files in order and prints a total as its last line.
Shared helpers are in `helpers/`, stand-in pages and papers in `fixtures/`. Screenshots go to `shots/`.

| Suite | Covers | Last line |
| --- | --- | --- |
| `core/` | src/core under plain Node: fixture tests, then simulated readers | `19 fixture tests passed` |
| `reader/` | src/reader under plain Node, every export on small inputs | `41 fixture tests passed` |
| `app/` | the Claude version, the built dist/index.html in headless Chrome | `301 checks, 0 problem(s)` |
| `app/pdf/` | opening a PDF: the layout rules in Node, then the page in Chrome | `50 checks, 0 problem(s)` |
| `article/` | the article reader on stand-in news pages in Chrome | `181 checks, 0 problems` |
| `feed/` | the feed reader on X and Facebook stand-in pages in Chrome | `106 checks, 0 problem(s)` |
| `bundle/` | the bundled article userscript, then every article check run against it | `bundle: 0 problem(s)` |

## Running

Build first: the browser suites test what the build writes to dist/ and extension/.

    npm run -s build
    node test/core/run.js
    node test/reader/run.js
    flock /tmp/sr-browser.lock node test/app/run.js            # about 2 minutes
    flock /tmp/sr-browser.lock node test/app/run.js zoom       # one file (its name without .js)

Only one browser suite may run at a time: they are sensitive to timing and share the machine's processors, so
always start one through `flock /tmp/sr-browser.lock` as above. `node scripts/test-all.js` runs every suite one
after another. If a browser suite fails once in a way that looks like timing, run it once more before believing it.

Files listed together in an array in a `run.js` share one page: each continues from the state the one before left
in `shared`, so naming one of them also runs those before it in that array.

## The fake clock: `window.__srNow`

Every program reads the time through `window.__srNow()` when a test has set it. The helpers set it before the
page's scripts run, to return `window.__t`, which starts at 0 (1000 in test/helpers/app.js). Nothing moves it but
the test: `window.__t += 4000` (or `tick(page, ms)`, `next(page, secs)`, `step(page, i, secs)` in the helpers) means
"the reader spent four seconds here". That is how a test reads steadily or rushes without waiting. Animations, the
replay and the stand-in sites still run on real timers, which is what the `waitForTimeout` calls are for.

## The Claude stand-ins

- `window.claude` is the page platform the Claude version runs on inside Claude. `installPlatform` in
  test/helpers/app-platform.js (newPage with `platform: true`) replaces it with a stand-in: `sample` answers by the
  words in the request (default `ANSWER`), `db` keeps documents in `window.__db`, `downloads` records files in
  `window.__saved`. Every request goes into `window.__calls`. `window.__mode = 'rate'`, `window.__fig` and
  `window.__short` change what it answers. The voice tests give a `window.claude` with only a `tts`.
- `window.__srClaude(body, key)` stands in for the Anthropic API in the article and feed readers, which use the
  reader's own key: when it is a function, src/reader/claude-client.js calls it instead of sending anything and takes
  its `{ status, text }`. test/article/features.js and test/feed/claude-window.js set it.

## Adding a test file

1. Write `<suite>/<name>.js` exporting `async (env, shared) => { ... }`. `env` is what the suite's `setup` gave
   (the browser, and for the article reader the server address); `shared` carries a page between files of a group.
2. Use `check(ok, message)` from test/helpers/checks.js for every check; the message says what should happen.
3. Start the file with a header: the behaviour it checks, in the reader's terms, and the fixture or stand-in it uses.
4. Add the name to `files` in the suite's `run.js`, inside an array if it continues on another file's page.
5. Run the suite, and update the expected total here and in that `run.js`.
