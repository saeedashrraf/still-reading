// Reading aloud with the device's own voice, one sentence at a time to the end, and the reading reported as not
// timed. window.__srSpeech and window.__srUtterance stand in for the browser's speech and end each line after 25 ms.
'use strict';
const { viewOf, text } = require('../helpers/app.js');
const { opener } = require('../helpers/app-voice.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const open = opener(browser);
  // the device's own voice, one sentence at a time, to the end of the text
  const { ctx, page, errors } = await open(() => {
    window.__said = [];
    window.__srUtterance = function (text) {
      this.text = text;
      this.rate = 1;
    };
    window.__srSpeech = {
      getVoices: () => [
        { name: 'Anna', lang: 'en-GB' },
        { name: 'Hans', lang: 'de-DE' },
      ],
      cancel: () => {
        window.__srSpeech.live = null;
      },
      speak: (u) => {
        window.__said.push(u.text + '@' + u.rate + (u.voice ? '/' + u.voice.name : ''));
        window.__srSpeech.live = u;
        setTimeout(() => {
          if (window.__srSpeech.live === u && u.onend) u.onend();
        }, 25);
      },
    };
  });
  await page.tap('#aa');
  check(
    /This device, its usual voice\|Anna/.test(
      await page.$$eval('#voice option', (o) => o.map((x) => x.textContent).join('|')),
    ),
    "without Claude's voice the device's voices should be offered",
  );
  await page.selectOption('#voice', 'd:Anna');
  await page.tap('#aa');
  await page.tap('#listen');
  // each line ends after 25 ms, so the whole text is read in about a second; if it never ends, the check says so
  await page
    .waitForFunction(() => !document.getElementById('results').hidden, null, { timeout: 15000 })
    .catch(() => {});
  const said = await page.evaluate(() => window.__said);
  const nSent = await page.evaluate(() => (window.__sr.result ? window.__sr.result.chunks.length : -1));
  check(
    (await viewOf(page)) === 'results' &&
      said.length === nSent + 1 &&
      said.some((x) => x.startsWith('What to do@')) &&
      said[0] === 'Bread goes stale faster in the fridge than on the counter.@1/Anna' &&
      /Closing sentence number 8/.test(said[said.length - 1]),
    "the device's voice should read every sentence to the end, and then the reading is finished: " + said.length,
  );
  check(
    /not timed/.test(await text(page, '#res-sub')),
    'a text that was listened to should be reported as not timed: ' + (await text(page, '#res-sub')).slice(0, 160),
  );
  check(errors.length === 0, 'page errors (device voice): ' + errors.join(' | '));
  await ctx.close();
};
