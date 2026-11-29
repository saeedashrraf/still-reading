// A second device: empty browser storage, the same account, and the notes and profile come back from the account.
// Opens a new phone page with the stand-in platform seeded with the database claude-profile.js left.
'use strict';
const { newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }, shared) => {
  const { seed } = shared;
  const second = await newPage(browser, { platform: true, seed });
  await second.page.waitForTimeout(200); // the account is read after the page loads
  const back = await second.page.evaluate(() => ({
    sync: window.__sr.sync,
    notes: (window.__sr.store.notes || []).length,
    hist: (window.__sr.store.history || []).length,
    prof: document.getElementById('profile').textContent,
  }));
  check(
    back.sync === 'account' && back.notes === 8 && back.hist >= 1 && /marks concrete instructions/.test(back.prof),
    'a second device should get notes and profile from the account: ' + JSON.stringify(back).slice(0, 200),
  );
  Object.assign(shared, { second });
};
