// The profile on the start page after one reading, and a second reading of the sample text predicted at this
// reader's own pace. Last file on the page home.js opened; closes it.
'use strict';
const { viewOf, tick, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, ctx } = shared;
  // back on the start page the profile has the session; a second text is predicted at this reader's own pace
  await page.evaluate(() => {
    document.getElementById('results').scrollTop = 99999;
  });
  await page.click('#res-home');
  const prof = await text(page, '#profile');
  check(
    /1 text read here, \d+ timed sentences\./.test(prof) &&
      /You read at about 2[5-9]\d words a minute\./.test(prof) &&
      /2 sentences marked so far\./.test(prof),
    'profile should show what was recorded: ' + prof.slice(0, 200),
  );
  check(/You have 2 notes\. From 8 on/.test(prof), 'profile should say how many notes are still needed');
  await page.click('#start-sample');
  await page.waitForTimeout(200);
  check(
    /take you about \d:\d\d/.test(await text(page, '#text .hint')),
    "second session should predict at the reader's own pace",
  );
  for (let i = 0; i < 3; i++) {
    await tick(page, 3000); // three steady seconds per sentence
    await page.click('#next');
  }
  await page.click('#stop');
  check((await viewOf(page)) === 'home', 'stopping after three sentences should return to the start page');
  await ctx.close();
};
