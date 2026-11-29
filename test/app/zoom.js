// A drawn figure: pinch to zoom, one finger to move it, the zoom limits, and the +, − and Reset buttons.
// Continues on the figure figure-request.js left open; touches are sent through the Chrome DevTools protocol.
'use strict';
const { shot, noOverflow } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  const zb = () =>
    second.page.evaluate(() => {
      const b = document.getElementById('fig-zoombox');
      const r = b.getBoundingClientRect();
      return {
        s: Number(b.dataset.scale),
        x: Number(b.dataset.x),
        y: Number(b.dataset.y),
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
      };
    });
  let z = await zb();
  check(z.s === 1, 'a figure should start at its normal size');
  // Playwright taps with one finger only; two-finger gestures go through the DevTools protocol
  const cdp2 = await second.page.context().newCDPSession(second.page);
  const touch = (type, pts) =>
    cdp2.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
  await touch('touchStart', [
    [z.cx - 20, z.cy],
    [z.cx + 20, z.cy],
  ]);
  for (const d of [30, 45, 60])
    await touch('touchMove', [
      [z.cx - d, z.cy],
      [z.cx + d, z.cy],
    ]);
  await touch('touchEnd', []);
  let z2 = await zb();
  check(z2.s > 2.5 && z2.s <= 3.1, 'spreading two fingers should zoom in: ' + JSON.stringify(z2));
  await shot(second.page, '29-figure-zoomed.png');
  await noOverflow(second.page, 'figure, zoomed in');
  await touch('touchStart', [[z.cx, z.cy]]);
  for (const d of [20, 40, 60]) await touch('touchMove', [[z.cx + d, z.cy]]);
  await touch('touchEnd', []);
  const z3 = await zb();
  check(
    z3.x > z2.x + 30 && z3.s === z2.s,
    'one finger should move the figure when it is zoomed in: ' + z2.x + ' -> ' + z3.x,
  );
  await touch('touchStart', [
    [z.cx - 60, z.cy],
    [z.cx + 60, z.cy],
  ]);
  for (const d of [40, 20, 8])
    await touch('touchMove', [
      [z.cx - d, z.cy],
      [z.cx + d, z.cy],
    ]);
  await touch('touchEnd', []);
  check(
    (await zb()).s < 0.7 && (await zb()).s >= 0.5,
    'pinching should zoom out, and not below half size: ' + (await zb()).s,
  );
  await second.page.tap('#z-reset');
  check((await zb()).s === 1 && (await zb()).y === 0, 'Reset should put it back');
  await second.page.tap('#z-in');
  await second.page.tap('#z-in');
  check(Math.abs((await zb()).s - 1.96) < 0.02, 'the + button should zoom in');
  await second.page.tap('#z-out');
  check(Math.abs((await zb()).s - 1.4) < 0.02, 'the − button should zoom out');
  await second.page.tap('#fig-close');
};
