// Contents moves to a section, I drifted offers to go back, and Help marks a sentence. Continues from voice.js.
'use strict';
const { st, sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  let { tab, page, s } = shared;
  await tab('Contents');
  check(
    await sh(
      page,
      (r) =>
        [...r.querySelectorAll('.toc button')].map((b) => b.textContent).join('|') ===
        'City council votes to rebuild the old harbour bridge|What it will cost|What happens to the ferry',
    ),
    'Contents should list the title and the two sections',
  );
  await sh(page, (r) => r.querySelectorAll('.toc button')[2].click());
  s = await st(page);
  check(
    !s.sheet && (await sh(page, (r) => /small ferry has carried/.test(r.querySelector('.para.is-lit').textContent))),
    'choosing a section should move to its first paragraph',
  );
  // I drifted
  await tab('I drifted');
  check(
    (await st(page)).drifted === 1 && (await sh(page, (r) => /Go back/.test(r.querySelector('.card h2').textContent))),
    'I drifted should offer to go back',
  );
  await sh(page, (r) => r.querySelector('#rw-stay').click());
  // marks
  await tab('Help');
  await sh(page, (r) => r.querySelector('#help-mark').click());
  check(
    (await st(page)).marks === 1 &&
      (await sh(page, (r) => r.querySelector('.chunk.is-current').classList.contains('is-marked'))),
    'Mark this sentence should underline it',
  );
};
