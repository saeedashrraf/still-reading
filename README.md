# Still Reading?

Still Reading? is a phone-first reader that shows a text one step at a time. It times each step
and notices when your reading pace stops following the text. Then it asks where your mind was, and
if it was somewhere else, it takes you back to where you lost the thread.

## The three programs

- **The Claude version** (`src/app`) is one HTML page, published inside Claude. It reads the
  sample text, pasted text, Claude's answers and PDFs, and uses Claude for Help, notes, the memory
  check and the profile. Built to `dist/index.html`.
- **The article reader** (`src/article`) runs on any article page, as a browser extension or a
  userscript. It offers a Read button and lays the article out as the reader.
- **The feed reader** (`src/feed`) does the same for social media, today X and Facebook. It shows
  the posts the site has already loaded as a plain reading column.

## Status

This is a working prototype. The pace detector is tested on simulated readers, and the three
programs are tested in an emulated phone browser against stand-in pages. None of it has been
measured on real readers. The article and feed readers have not been run against live sites, and
the feed reader's rules for reading posts break when the sites change their markup.

## Build, test and check

You need Node. The browser suites also need Playwright and Chrome at `/usr/bin/google-chrome`.
Nothing is installed by this project: `build/tools.js` finds the tools.

    npm run build          # every program and the extension's scripts
    npm test               # build, then every suite one after another
    npm run test:core      # the core under plain Node
    npm run test:reader    # the shared reader code under plain Node
    npm run test:app       # the Claude version in headless Chrome (a few minutes)
    npm run test:pdf       # opening PDFs
    npm run test:article   # the article reader
    npm run test:feed      # the feed reader
    npm run test:bundle    # the article userscript as it will be installed
    npm run check          # line length, file length and the layer rules

Run the browser suites after a build, and one at a time.

## Install

**The Claude version.** Publish `dist/index.html` as a page inside Claude with the capabilities
`sample`, `db`, `user`, `downloads` and `tts`. Opened on its own in a browser, it still reads,
times, asks and replays, and keeps its data in that browser.

**The extension** (article and feed readers together), Chrome or Edge on a computer: run
`npm run build`, open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and
pick the `extension` folder. Firefox: open `about:debugging`, "This Firefox", "Load Temporary
Add-on", and pick `extension/manifest.json`.

**The userscripts**, for phone browsers: `dist/still-reading-article.user.js` and
`dist/still-reading-feed.user.js`. On iPhone, use the Userscripts app for Safari: save the file
into the app's folder and allow the extension on the sites. On Android, use Firefox with
Violentmonkey: make a new script and paste the file in. The feed reader works in the browser only,
never in the X or Facebook apps.

The surest way to install one is to open its address in the browser, so that the userscript manager
offers to install it and nothing has to be copied (pasting a file this size has cut it short):
`https://raw.githubusercontent.com/saeedashrraf/still-reading/main/dist/still-reading-article.user.js`
and the same with `still-reading-feed.user.js`.

The article and feed readers can answer with Claude using your own Anthropic API key. The key is
kept in the extension's or the userscript manager's storage, never in the page's, and is sent only
to api.anthropic.com.

## Translating on the device

The article and feed readers have a Translate button. You choose two languages; the first time, it
downloads that pair's language pack (about 16 MB, or two packs when the pair goes through English)
and from then on translates on the device, sending nothing anywhere. While it is on, the part you
are on is shown in the other language in its place; Next and Back move on, and the part you leave
goes back to the language it was written in. Holding a word for half a second shows what that one
word means, and Save puts it on a list of words to learn, reached from the Translate sheet. There are 17 languages. As a
userscript the pack is kept per site, so a new site downloads it again; the extension keeps one
copy for all sites. The tests run with a stand-in for the engine; the real engine is only run on a
reader's own device.

## Read next

- `docs/ARCHITECTURE.md`: the layers, where each part lives, and the path of one reading.
- `docs/CONTRIBUTING.md`: setup, the daily loop, the rules, and recipes for common changes.
- `docs/GLOSSARY.md`: the words used in the code and the docs.
