// The bridge from a chat: an answer written into the account inbox arrives without a reload and opens in the reader.
// Continues on the second-device page of sync.js; window.__dbSet plays the chat writing to the inbox.
'use strict';
const { shot, viewOf, text, ANSWER } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  check(
    /Nothing waiting/.test(await text(second.page, '#inbox')),
    'with an account and an empty inbox the page should say how to send something',
  );
  await second.page.evaluate(
    (t) =>
      window.__dbSet('data/users/u_test/inbox', {
        items: [{ id: 'm1', t: Date.now(), title: 'Why bread goes stale', text: t }],
      }),
    ANSWER,
  );
  await second.page.waitForTimeout(100); // the database tells the page of the change a moment later
  check(
    /Why bread goes stale/.test(await text(second.page, '#inbox')) &&
      /About \d:\d\d to read/.test(await text(second.page, '#inbox')),
    'an answer sent from the chat should appear without a reload: ' + (await text(second.page, '#inbox')).slice(0, 120),
  );
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await shot(second.page, '17-from-chat.png');
  await second.page.tap('[data-inbox-read="m1"]');
  await second.page.waitForTimeout(250);
  check(
    (await viewOf(second.page)) === 'reader' && (await text(second.page, '#text h1')) === 'Why bread goes stale',
    'Read should open the chat answer in the reader',
  );
  await second.page.tap('.chunk[data-i="0"]'); // one mark, for the record chat-record.js checks
};
