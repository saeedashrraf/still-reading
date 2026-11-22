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
