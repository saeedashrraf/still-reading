// A second device: empty browser storage, same account, everything comes back.
'use strict';
const { newPage } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }, shared) => {
  const { seed } = shared;
  // a second device: empty browser storage, same account -> everything comes back
  const second = await newPage(browser, { platform: true, seed });
  await second.page.waitForTimeout(200);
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
