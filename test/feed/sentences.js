// Sentence by sentence: Next lights each sentence of a post with a click and crosses into the next post with a
// double click, Back, tapping a sentence, and the sound switch. Continues from photos.js.
'use strict';
const path = require('node:path');
const { st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  const cur = () =>
    sh(page, (r) => {
      const c = r.querySelectorAll('.s.cur');
      return {
        n: c.length,
        text: c[0] ? c[0].textContent : '',
        post: c[0] ? Number(c[0].closest('.post').dataset.i) : -1,
        done: r.querySelectorAll('.s.done').length,
      };
    });
  const tap = (id) => sh(page, (r, i) => r.querySelectorAll('.bottom .btn')[i].click(), id);
  check(
    await sh(
      page,
      (r) =>
        r.querySelectorAll('.post')[0].querySelectorAll('.s').length === 2 &&
        r.querySelectorAll('.bottom .btn').length === 3,
    ),
    'a post should be split into its sentences, with Back, Sound and Next below',
  );
  await tap(2);
  let c1 = await cur();
  let b0 = (await st(page)).blips;
  check(
    c1.n === 1 && c1.post === 0 && /^Post number 0 says.*read\.$/.test(c1.text) && b0 === 2,
    'Next should highlight the first sentence and click: ' + JSON.stringify(c1) + b0,
  );
  await tap(2);
  c1 = await cur();
  check(
    c1.post === 0 && /^It has a detail/.test(c1.text) && c1.done === 1 && (await st(page)).blips === 3,
    'Next should move to the second sentence and grey the first',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '37-feed-sentence.png') });
  // a believable time on this post before crossing into the next one
  await page.evaluate(() => {
    window.__t += 9000;
  });
  await tap(2);
  c1 = await cur();
  check(
    c1.post === 1 && /^Post number 1 says/.test(c1.text) && (await st(page)).cur === 1 && (await st(page)).blips === 5,
    'at the end of a post, Next should cross into the next one, with a double click: ' +
      JSON.stringify(c1) +
      (await st(page)).blips,
  );
  await tap(0);
  c1 = await cur();
  check(
    c1.post === 0 && /^It has a detail/.test(c1.text),
    'Back should return to the last sentence of the post before',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[3].querySelector('.s').click());
  check((await cur()).post === 3, 'tapping a sentence should move the highlight there');
  await tap(1);
  const bOff = (await st(page)).blips;
  await tap(2);
  await tap(2);
  check(
    (await st(page)).blips === bOff &&
      (await sh(page, (r) => r.querySelectorAll('.bottom .btn')[1].textContent === 'Sound off')),
    'with sound off, steps should be silent',
  );
  await tap(1);
  check(
    await sh(page, (r) => r.querySelectorAll('.bottom .btn')[1].textContent === 'Sound on'),
    'sound should switch back on',
  );
  await tap(2);
  await tap(2); // post 5 has no words to speak of after its first sentence: the step lands on what there is
  check((await cur()).n === 1, 'there should always be exactly one current sentence');

  Object.assign(shared, { tap, cur });
};
