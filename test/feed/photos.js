// Photos: tapping one opens it large in the reader, Next shows the second, Close puts the feed back.
// Continues from x-start.js.
'use strict';
const path = require('node:path');
const { st, sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  await sh(page, (r) => r.querySelectorAll('.post')[5].querySelector('.media button').click());
  let vw = await sh(page, (r) => ({
    open: !r.querySelector('.viewer').hidden,
    src: r.querySelector('.viewer img').getAttribute('src'),
    lab: r.querySelector('.viewer .top span').textContent,
  }));
  check(
    vw.open &&
      /name=large$/.test((await st(page)).full[5][0]) &&
      /name=(large|small)$/.test(vw.src) &&
      vw.lab === 'Person 6, photo 1 of 2',
    'tapping a photo should open it large in the reader: ' + JSON.stringify(vw).slice(-90),
  );
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-next"]').click());
  check(
    await sh(
      page,
      (r) =>
        /\?second$/.test(r.querySelector('.viewer img').getAttribute('src')) &&
        /photo 2 of 2/.test(r.querySelector('.viewer .top span').textContent),
    ),
    'Next should show the second photo',
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '34-feed-photo.png') });
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());
  check(
    await sh(page, (r) => r.querySelector('.viewer').hidden && !r.querySelector('.viewer img')),
    'Close should put the feed back',
  );
};
