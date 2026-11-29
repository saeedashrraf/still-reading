// Finishing the answer that came from the chat: the follow-up points back to the chat, the reading is written to the
// account for the chat to see, and the inbox item can be removed. Continues from diagram-errors.js.
'use strict';
const { viewOf, tick, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // read to the end at a steady pace, answering any probe "with it"
  for (let i = 0; i < 40 && (await viewOf(second.page)) === 'reader'; i++) {
    await tick(second.page, 3200);
    await second.page.tap('#next');
    if (await second.page.isVisible('#sheet')) await second.page.tap('#ans-on');
  }
  await second.page.waitForTimeout(300); // the record is written to the account as the results open
  const br = await second.page.evaluate(() => ({
    hint: !document.getElementById('chat-hint').hidden,
    follow: !document.getElementById('follow-form').hidden,
    last: window.__db['data/users/u_test/last'],
  }));
  check(br.hint && !br.follow, 'a chat answer should point the follow-up back to the chat');
  check(
    br.last &&
      br.last.title === 'Why bread goes stale' &&
      br.last.source === 'chat' &&
      br.last.marked.length === 1 &&
      /^Bread goes stale faster/.test(br.last.marked[0].sentence) &&
      br.last.sentences === 12 &&
      Array.isArray(br.last.rushed),
    'the reading should be written where the chat can see it: ' + JSON.stringify(br.last).slice(0, 200),
  );
  check(
    br.last.drawn.length === 2 && /^Bread goes stale faster/.test(br.last.drawn[0]) && br.last.shortened === false,
    'the record should say what was drawn: ' + JSON.stringify(br.last.drawn),
  );
  await second.page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await second.page.tap('#res-home');
  check(/already read/.test(await text(second.page, '#inbox')), 'a read item should say so');
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await second.page.tap('[data-inbox-drop="m1"]');
  await second.page.waitForTimeout(100);
  check(
    (await second.page.evaluate(() => window.__db['data/users/u_test/inbox'].items.length)) === 0 &&
      /Nothing waiting/.test(await text(second.page, '#inbox')),
    'Remove should clear the item',
  );
};
