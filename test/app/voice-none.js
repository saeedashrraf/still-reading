// No voice in this view: no Listen button, and the settings point to the phone's own reading aloud.
// The page's speechSynthesis is removed and nothing else stands in.
'use strict';
const { opener, st } = require('../helpers/app-voice.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser }) => {
  const open = opener(browser);
  // no voice in this view: no button, and the settings say what the phone itself can do
  const { ctx, page, errors } = await open(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
  });
  check((await st(page)).hidden, 'without any voice there should be no Listen button');
  await page.tap('#aa');
  check(
    await page.evaluate(
      () =>
        !document.getElementById('voice-none').hidden &&
        document.getElementById('voice-set').hidden &&
        /Select to Speak/.test(document.getElementById('voice-none').textContent),
    ),
    "the settings should say that this view has no voice, and point to the phone's own",
  );
  await ctx.close();
};
