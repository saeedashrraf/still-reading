// Reading aloud a text with a title: the title is highlighted and spoken first, Next and Back move between it and the
// first sentence. A stand-in device voice that holds each line until window.__srSpeech.hold is cleared.
'use strict';
const { shot } = require('../helpers/app.js');
const { opener } = require('../helpers/app-voice.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const open = opener(browser);
  // the title is the first thing read: highlighted first, spoken first
  const { ctx, page, errors } = await open(() => {
    window.__srSkipTitle = false;
    window.__said = [];
    window.__srUtterance = function (text) {
      this.text = text;
      this.rate = 1;
    };
    window.__srSpeech = {
      hold: true,
      getVoices: () => [],
      cancel: () => {
        window.__srSpeech.live = null;
      },
      speak: (u) => {
        window.__said.push(u.text);
        window.__srSpeech.live = u;
        const end = () => {
          if (window.__srSpeech.live !== u) return;
          if (window.__srSpeech.hold) return setTimeout(end, 30);
          if (u.onend) u.onend();
        };
        setTimeout(end, 25);
      },
    };
  });
  // leave the pasted text and open the sample text, which has a title
  await page.tap('#stop');
  await page.click('#start-sample');
  await page.waitForTimeout(250);
  const ti = () =>
    page.evaluate(() => ({
      h1: document.querySelector('#text h1').classList.contains('is-current'),
      cur: document.querySelectorAll('#text .chunk.is-current').length,
      here: document.querySelectorAll('#text .is-here').length,
      count: document.getElementById('count').textContent + ', ' + document.getElementById('where-sec').textContent,
      back: document.getElementById('back').disabled,
      maxSeen: window.__sr.session.maxSeen,
      first: (document.querySelector('#text .chunk.is-current') || {}).textContent || '',
    }));
  let t1 = await ti();
  check(
    t1.h1 && t1.cur === 0 && t1.here === 0 && /^Title, then \d+ sentences$/.test(t1.count) && t1.back,
    'a text with a title should open with the title highlighted, before any sentence: ' + JSON.stringify(t1),
  );
  await shot(page, '62-title-first.png');
  await page.tap('#next');
  t1 = await ti();
  check(
    !t1.h1 && t1.cur === 1 && /^1 of \d+, /.test(t1.count) && t1.maxSeen === -1 && !t1.back,
    'Next should move from the title to the first sentence, with nothing recorded yet: ' + JSON.stringify(t1),
  );
  await page.tap('#back');
  t1 = await ti();
  check(t1.h1 && t1.cur === 0, 'Back from the first sentence should return to the title');
  await page.tap('#listen');
  await page.waitForTimeout(150);
  check(
    (await page.evaluate(() => window.__said[0])) === 'The page you read without reading' && (await ti()).h1,
    'Listen should say the title first, while it is highlighted: ' + (await page.evaluate(() => window.__said[0])),
  );
  await page.evaluate(() => {
    window.__srSpeech.hold = false;
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.__srSpeech.hold = true;
  });
  t1 = await ti();
  check(
    !t1.h1 && t1.cur === 1 && (await page.evaluate(() => window.__said.length)) >= 2,
    'and then go on into the text',
  );
  await page.tap('#listen');
  check(errors.length === 0, 'page errors (title): ' + errors.join(' | '));
  await ctx.close();
};
