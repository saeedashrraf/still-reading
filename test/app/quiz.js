// The memory check after an asked answer: three questions from the stand-in Claude, one answered wrong on purpose.
// Continues on the results page of claude-notes.js.
'use strict';
const { shot, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  // memory check
  await page.evaluate(() => {
    document.getElementById('res-quiz').scrollIntoView();
  });
  await page.tap('#quiz-start');
  await page.waitForTimeout(300);
  check(/Question 1 of 3/.test(await text(page, '#res-quiz')), 'questions did not appear');
  for (let q = 0; q < 3; q++) {
    await page.tap(`#res-quiz .opt:has-text("${q === 1 ? 'A wrong thing' : 'The right thing'}")`);
    await page.waitForTimeout(60);
    const fb = await text(page, '#res-quiz .quiz-fb');
    check(q === 1 ? /Not this time/.test(fb) : /Right\./.test(fb), `question ${q + 1}: wrong feedback`);
    if (q === 1) await shot(page, '15-check.png');
    await page.tap('#quiz-next');
    await page.waitForTimeout(60);
  }
  check(
    /Sentences you followed: 2 of 3 right\./.test(await text(page, '#res-quiz')),
    'memory check summary unexpected',
  );
};
