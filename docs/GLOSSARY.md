# Glossary

The words used in the code and the docs, in alphabetical order, with the file where each lives.

- **Aa panel**: the settings panel. `src/app/settings-panel.js`, `src/article/settings-panel.js`.
- **accent**: the colour of the dot, Next and the focus outline; never pink or blue.
  `src/reader/themes.js`.
- **adapter**: the feed reader's rules for reading posts off one site. `ADAPTERS` in
  `src/feed/sites.js`.
- **the article reader**: `src/article`, a userscript and browser extension for any article page.
- **card**: the current chunk's box in the thread layout. `src/reader/thread.js`.
- **chunk**: one step of the text (a few words, part of a sentence, or a sentence), the unit the
  reader moves by. Readers see it called a step. `src/core/text/steps.js`.
- **the Claude version**: the page in `src/app`, published inside Claude.
- **control question**: a probe asked now and then at random, with no suspicion behind it.
  `shouldAsk()` in `src/app/probes.js`.
- **core**: `src/core`, pure logic with no DOM, imported as `core` from `src/core/index.js`.
- **dot**: a chunk's mark on the thread's line: grey when read, pink when off pace, a blue ring
  when marked. `src/reader/thread.js`, `src/app/thread.js`.
- **the feed reader**: `src/feed`, a userscript and browser extension for X and Facebook.
- **fine split**: the step size "A few words", cut at clause ends, commas and joining words.
  `splitFine()` in `src/core/text/steps.js`.
- **focus mode**: the reading aid Focus: everything but the card, or the paragraph you are in,
  fades. `src/app/settings.js`, `src/article/settings.js`.
- **harvest**: reading the posts the site has already loaded into the feed reader's column.
  `src/feed/harvest.js`.
- **Help**: the sheet with simpler wording, explain, rewrite, draw, shorten. `src/app/help/`,
  `src/article/help.js`.
- **language pack**: the files that translate from one language to one other on the device (a
  model, a shortlist and one or two vocabularies, about 16 MB to download). `src/reader/translate.js`.
- **words to learn**: the words a reader saved after holding them to see what they mean.
  `src/reader/words.js`.
- **kept posts**: posts kept in the feed reader, stored in the browser and downloadable as notes.
  `src/feed/kept.js`.
- **lapse**: a run of chunks where the pace was off. `src/core/tracker.js`.
- **load**: how much a chunk asks of a reader, in standard words; the tracker expects time to
  follow it. `src/core/text/measure.js`.
- **marked**: a sentence marked for the notes: `notes` (class `is-noted`) in the Claude version,
  `marks` (class `is-marked`) in the article reader.
- **memory check**: three questions written by Claude after a reading. `src/app/results/quiz.js`.
- **off pace**: too fast or too slow to be following the text. `src/core/tracker.js`.
- **pace**: seconds spent on a chunk compared with what its length predicts.
  `src/core/tracker.js`.
- **paper**: a PDF opened in the Claude version, cut into a title and sections. `src/app/pdf.js`,
  `src/core/paper.js`.
- **probe**: the question "Just now, where was your mind?", asked when the pace goes off ("Still
  reading?" in the feed reader). `src/app/probes.js`, `src/article/sheets.js`,
  `src/feed/sheets.js`.
- **profile**: what was recorded about one reader across texts, and Claude's description of it.
  `src/app/profile.js`, `src/core/profile.js`.
- **re-cut**: cutting the open text again after the step size or layout changes, at the same
  words. `recutIfNeeded()` in `src/app/session.js`, `recut()` in `src/article/session.js`.
- **reader**: `src/reader`, what the readers share; no DOM, no knowledge of which program it is
  in.
- **replay**: your own reading played back over a small copy of the page.
  `src/app/results/replay.js`.
- **rewind**: "Go back to where you lost it?", to where the tracker thinks the lapse began.
  `offerRewind()` in `src/app/probes.js`, `goBack()` in `src/article/sheets.js`.
- **row**: a read or coming chunk in the thread layout, one quiet line with its dot.
  `src/app/styles/thread-rows.css`, `src/article/styles-thread.js`.
- **session**: one reading of one text, from open to finish: `app.session` (`src/app/session.js`),
  `state.session` (made by `build()` in `src/article/view.js`).
- **sheet**: the card that slides up over the text. `openSheet()` in `src/app/probes.js`,
  `src/article/sheets.js`, `src/feed/sheets.js`.
- **stand-in page**: a page made for the tests in the likeness of a news site, X or Facebook.
  `test/fixtures/`.
- **step size**: whole sentences, long ones in parts, or a few words. `src/reader/settings.js`.
- **thread layout**: the layout with a line down the left and one dot per chunk.
  `src/reader/thread.js`, `src/app/thread.js`, `src/article/thread.js`.
- **tier**: the class of model the Claude version asks for (quick, standard, deep).
  `src/app/help/ask-claude.js`.
- **trace**: the chart of time per sentence against the usual time.
  `src/app/results/trace-chart.js`.
- **tracker**: the two-state model (reading, or off the text) that judges each chunk's time.
  `src/core/tracker.js`.
- **untimed**: a chunk whose time does not count (kinds `aside`, `away`, `skip`): code, Help,
  listening, leaving the page, jumping past. `record()` in `src/core/tracker.js`.
- **warm-up**: the first chunks, before the tracker trusts its picture of your pace.
  `DEFAULTS.warmup` in `src/core/tracker.js`.
