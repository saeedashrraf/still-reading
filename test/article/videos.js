// Videos in an article (test/fixtures/video.html): a video file, a video player frame and a streamed video are found
// and other frames left out, then shown in the reader. Opens the page paragraph.js and short-steps.js continue on.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }, shared) => {
  console.log('G. videos, the paragraph panel, and steps of a few words');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/video');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
  });
  await addScripts(page, dir, 'article.js');
  const kinds = await page.evaluate(() =>
    window.__srArticle
      .extract()
      .blocks.filter((b) => b.type === 'video' || b.type === 'frame')
      .map(
        (b) =>
          b.type + ':' + (b.src || '').replace(/^https?:\/\/[^/]+/, '') + ':' + (b.text || b.title || '').slice(0, 12),
      ),
  );
  check(
    kinds.join() === 'video:/clip.mp4:The vote, as,frame:/embed/abc123XYZ_0:The bridge i,video::',
    'a video file, a video player frame and a streamed video should be found, and other frames left out: ' +
      kinds.join(),
  );
  await page.evaluate(() => window.__srArticle.open());
  await page.waitForTimeout(300);
  const v = await sh(page, (r) => {
    const vd = r.querySelector('figure.vid video'),
      fr = r.querySelector('figure.vid iframe'),
      out = r.querySelector('.vid-out');
    return {
      video:
        vd &&
        vd.controls &&
        /\/clip\.mp4$/.test(vd.src) &&
        /poster$/.test(vd.poster) &&
        vd.getBoundingClientRect().width > 250,
      cap: r.querySelector('figure.vid figcaption').textContent,
      frame:
        fr &&
        /youtube-nocookie\.com\/embed\/abc123XYZ_0$/.test(fr.src) &&
        Math.abs(fr.getBoundingClientRect().width / fr.getBoundingClientRect().height - 16 / 9) < 0.05,
      frames: r.querySelectorAll('iframe').length,
      out: out && /Video/.test(out.textContent) && /stream/.test(out.style.backgroundImage),
    };
  });
  check(
    v.video && /^The vote, as broadcast/.test(v.cap) && v.frame && v.frames === 1 && v.out,
    'the reader should show the video with its controls, poster and caption, the player frame at 16:9, and a way back to a video it cannot move: ' +
      JSON.stringify(v),
  );
  await sh(page, (r) => r.querySelector('.vid-out').click());
  check(
    await page.evaluate(() => !window.__srArticle.state().open),
    'tapping a video the reader cannot play should close the reader at that video',
  );
  Object.assign(shared, { page, errors, ctx });
};
