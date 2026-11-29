// Videos: a streamed one is mirrored from the site's player into the reader, a GIF plays in place, and a video whose
// post the site has unloaded is reported with its link. Continues from pace.js.
'use strict';
const path = require('node:path');
const { sh } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  const vids = await sh(page, (r) => {
    const p = r.querySelectorAll('.post');
    return {
      vid: !!p[9].querySelector('.media .vid img'),
      photos: p[9].querySelectorAll('.media button').length,
      gif: !!p[10].querySelector('.media video[src]') && p[10].querySelector('.tag').textContent,
    };
  });
  check(
    vids.vid && vids.photos === 1 && vids.gif === 'GIF',
    'a video should show its still with a play button, and a GIF should be marked: ' + JSON.stringify(vids),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '35-feed-video.png') });
  await sh(page, (r) => r.querySelectorAll('.post')[9].querySelector('.vid').click());
  await page.waitForTimeout(1200); // the mirrored stream needs real time to start playing
  let mv = await sh(page, (r) => {
    const v = r.querySelector('.viewer video');
    return v
      ? { stream: !!v.srcObject, w: v.videoWidth, muted: v.muted, note: r.querySelector('.viewer .foot p').textContent }
      : null;
  });
  const orig = () =>
    page.evaluate(() => {
      const v = document.getElementById('stream');
      return { paused: v.paused, muted: v.muted, t: v.currentTime };
    });
  check(
    mv &&
      mv.stream &&
      mv.w === 160 &&
      mv.muted &&
      /own player/.test(mv.note) &&
      !(await orig()).paused &&
      (await orig()).t > 0,
    "a streamed video should play through the site's player and show in the reader: " +
      JSON.stringify(mv) +
      JSON.stringify(await orig()),
  );
  await page.screenshot({ path: path.join(__dirname, '..', '..', 'shots', '36-feed-playing.png') });
  await sh(page, (r) => r.querySelector('.viewer video').click());
  check((await orig()).paused, 'tapping the picture should pause it');
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());
  check(
    (await orig()).paused && (await orig()).muted && (await sh(page, (r) => r.querySelector('.viewer').hidden)),
    "closing should stop the site's player and leave it as it was",
  );
  await sh(page, (r) => r.querySelectorAll('.post')[10].querySelector('.media button').click());
  await page.waitForTimeout(500);
  check(
    await sh(page, (r) => {
      const v = r.querySelectorAll('.post')[10].querySelector('video');
      return !v.paused && v.videoWidth === 160 && v.loop && v.muted;
    }),
    'a GIF should play in place on tap',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[10].querySelector('.media button').click());
  // a video whose post the site has unloaded cannot be played: say so
  await page.evaluate(() => {
    const v = document.getElementById('stream');
    v.closest('article').remove();
  });
  await sh(page, (r) => r.querySelectorAll('.post')[9].querySelector('.vid').click());
  check(
    await sh(
      page,
      (r) =>
        /has unloaded this post/.test(r.querySelector('.viewer .stage').textContent) &&
        !!r.querySelector('.viewer .foot a'),
    ),
    'when the site has dropped the post, the reader should say so and offer the link',
  );
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());
};
