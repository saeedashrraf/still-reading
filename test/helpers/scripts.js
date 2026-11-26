// The built content scripts of the extension, as the tests put them into a page. A folder may also hold a core.js
// to load first (SR_DIR: the bundled userscript beside an empty core.js); the built extension has none.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** The files to load into a page, in order, for the content script `name` (article.js or feed.js) in `dir`. */
const scriptsFor = (dir, name) => (fs.existsSync(path.join(dir, 'core.js')) ? ['core.js', name] : [name]);

/** Adds the content script `name` from `dir` to the page, as the extension would. */
async function addScripts(page, dir, name) {
  for (const f of scriptsFor(dir, name)) await page.addScriptTag({ path: path.join(dir, f) });
}

module.exports = { scriptsFor, addScripts };
