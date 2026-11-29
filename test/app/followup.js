// A follow-up question carries the conversation, the new time budget, what was marked and what did not land.
// Continues from quiz.js; reads the request the stand-in Claude received in window.__calls.
'use strict';
const { viewOf } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  // follow-up: carries the conversation, the time, what was marked and what did not land
  await page.evaluate(() => {
    document.getElementById('results').scrollTop = 0;
  });
  await page.tap('#follow-form .seg[data-seconds="30"]');
  await page.fill('#follow-text', 'And for rye bread?');
  await page.tap('#follow-start');
  await page.waitForTimeout(450);
  const fu = await page.evaluate(() => {
    const c = window.__calls[window.__calls.length - 1];
    return {
      view: !document.getElementById('reader').hidden,
      roles: c.map((m) => m.role).join(','),
      last: c[c.length - 1].content,
      chat: window.__sr.chat.length,
    };
  });
  check(
    fu.view && fu.roles === 'user,assistant,user' && fu.chat === 4 && fu.last.startsWith('And for rye bread?'),
    'follow-up should send the conversation so far',
  );
  check(/has 30 seconds: write close to 110 words/.test(fu.last), 'follow-up should carry the new time budget');
  check(
    /marked these sentences as the ones that mattered: "Bread goes stale faster/.test(fu.last) &&
      /asked for simpler wording of: "As it cools/.test(fu.last) &&
      /got a check question wrong about: "/.test(fu.last) &&
      /Build on what they marked\./.test(fu.last),
    'follow-up should tell Claude what was marked and what did not land: ' + fu.last.slice(0, 300),
  );
  await page.tap('#stop'); // nothing read yet: straight back to the start page
  await page.waitForTimeout(150);
  check((await viewOf(page)) === 'home', 'stopping before reading anything should return to the start page');
};
