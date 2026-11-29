// Shortening the whole text with Help: a reply that is not shorter is refused, a shorter one replaces the text, the
// full text comes back, and a shortened reading is recorded as such. Continues from chat-record.js;
// window.__short, when set, is what the stand-in Claude answers for a shortening.
'use strict';
const { shot, viewOf, sess, tick, text, ANSWER } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  await second.page.evaluate(
    (t) =>
      window.__dbSet('data/users/u_test/inbox', {
        items: [{ id: 'm2', t: Date.now(), title: 'Why bread goes stale', text: '# Why bread goes stale\n\n' + t }],
      }),
    ANSWER,
  );
  await second.page.waitForTimeout(100);
  await second.page.evaluate(() => {
    document.getElementById('inbox').scrollIntoView();
  });
  await second.page.tap('[data-inbox-read="m2"]');
  await second.page.waitForTimeout(250);
  check(
    (await second.page.$$eval(
      '#text h2.sub',
      (e) => e.filter((x) => x.textContent === 'Why bread goes stale').length,
    )) === 0 && (await sess(second.page)).n === 12,
    'a heading that repeats the title should not be shown twice',
  );
  await second.page.tap('#next');
  await second.page.tap('#help');
  // a "shorter" version that is longer than the text
  await second.page.evaluate(() => {
    window.__short = Array.from(
      { length: 14 },
      (_, k) => 'Bread goes stale for reason number ' + (k + 1) + ', which is a long and separate reason.',
    ).join(' ');
  });
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  check(
    /did not come back with a shorter version/.test(await text(second.page, '#sheet-body')) &&
      (await sess(second.page)).n === 12,
    'a version that is not shorter must be refused and the full text kept',
  );
  await second.page.tap('#sh-cancel');
  check((await sess(second.page)).cur === 1, 'keeping the full text should leave you where you were');
  await second.page.evaluate(() => {
    window.__short = null;
  });
  await second.page.tap('#help');
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  const sh = await sess(second.page);
  check(
    sh.n === 4 &&
      sh.cur === 0 &&
      !(await second.page.isVisible('#sheet')) &&
      /Claude shortened this from 12 sentences to 4\./.test(await text(second.page, '#text .hint')),
    'the shorter version should replace the text and say so: ' +
      JSON.stringify(sh) +
      (await text(second.page, '#text .hint')).slice(-140),
  );
  await shot(second.page, '22-shortened.png');
  await second.page.tap('#help');
  check(
    (await second.page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))).includes('full-text') &&
      !(await second.page.$('#shorter')),
    'a shortened text should offer the full text, not another shortening',
  );
  await second.page.tap('#full-text');
  await second.page.waitForTimeout(150);
  check(
    (await sess(second.page)).n === 12 &&
      !(await second.page.isVisible('#sheet')) &&
      !/shortened/.test(await text(second.page, '#text .hint')),
    'the full text should come back',
  );
  await second.page.tap('#help');
  await second.page.tap('#shorter');
  await second.page.waitForTimeout(250);
  for (let i = 0; i < 12 && (await viewOf(second.page)) === 'reader'; i++) {
    await tick(second.page, 3000);
    await second.page.tap('#next');
    if (await second.page.isVisible('#sheet')) await second.page.tap('#ans-on');
  }
  await second.page.waitForTimeout(300);
  check(
    (await viewOf(second.page)) === 'results' &&
      (await second.page.evaluate(() => window.__db['data/users/u_test/last'].shortened)) === true,
    'a shortened text should finish like any other and be recorded as shortened',
  );
  await second.page.evaluate(() => {
    const r = document.getElementById('results');
    r.scrollTop = r.scrollHeight;
  });
  await second.page.tap('#res-home');
  await second.page.evaluate(() => window.__dbSet('data/users/u_test/inbox', { items: [] }));
};
