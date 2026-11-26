// The bridge: an answer sent from a chat arrives live and opens in the reader.
'use strict';
const { shot, viewOf, text, ANSWER } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // the bridge: an answer sent from a chat arrives live, is read here, and the reading goes back for the chat to see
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
  await second.page.waitForTimeout(100);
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
  await second.page.tap('.chunk[data-i="0"]');
};
