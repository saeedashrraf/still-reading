// Deleting is a two-step act and clears the account copy too.
'use strict';
const { text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // deleting is a two-step act and clears the account copy too
  await second.page.evaluate(() => {
    document.getElementById('wipe-ask').scrollIntoView();
  });
  await second.page.tap('#wipe-ask');
  check(/cannot be undone/.test(await text(second.page, '#wipe')), 'deleting should ask first');
  await second.page.tap('#wipe-no');
  check(
    /marks concrete instructions/.test(await text(second.page, '#profile')),
    'choosing to keep should change nothing',
  );
  await second.page.evaluate(() => {
    document.getElementById('wipe-ask').scrollIntoView();
  });
  await second.page.tap('#wipe-ask');
  await second.page.tap('#wipe-yes');
  await second.page.waitForTimeout(200);
  const gone = await second.page.evaluate(() => ({
    prof: document.getElementById('profile').textContent,
    db: window.__db,
    local: JSON.parse(localStorage.getItem('still-reading:v1')),
  }));
  check(
    /Nothing yet/.test(gone.prof) &&
      gone.db['data/users/u_test/notes'].items.length === 0 &&
      !gone.db['data/users/u_test/state'].history &&
      !gone.db['data/users/u_test/state'].profile &&
      !gone.local.notes,
    'deleting should clear the browser and the account copy: ' + JSON.stringify(gone.db).slice(0, 200),
  );
  await second.ctx.close();
};
