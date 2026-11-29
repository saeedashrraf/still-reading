// Reading the asked answer with Help: Simpler, Explain and Rewrite show their request and model class before
// anything is sent, the request can be edited and reset, and eight sentences are marked on the way to the end.
// Continues on the page of claude-ask.js; the stand-in Claude picks its reply by the words in the request.
'use strict';
const { shot, noOverflow, viewOf, sess, tick, text, swipe } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, cdp } = shared;
  const loads = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.load));
  const kinds = await page.evaluate(() => window.__sr.session.chunks.map((c) => c.kind));
  let simplerDone = false,
    guard = 0,
    marked = 0;
  // One pass per step to the end of the answer; the guard only stops a broken page from looping for ever.
  while (guard++ < 120) {
    if ((await viewOf(page)) !== 'reader') break;
    const st = await sess(page);
    if (st.cur === 2 && !simplerDone) {
      simplerDone = true;
      await tick(page, 2500); // a steady time on this sentence before Help, so the pace stays on
      await page.tap('#help');
      check(
        (await page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))) ===
          'simpler,explain,rewrite,fig,shorter,help-close',
        'Help should offer simpler, explain, rewrite, draw and shorten: ' +
          (await page.$$eval('#sheet-actions button', (b) => b.map((x) => x.id).join(','))),
      );
      await shot(page, '18-help.png');
      await noOverflow(page, 'help menu');
      // Simpler opens with the request and the model shown; nothing is sent until Send
      const callsH = await page.evaluate(() => window.__calls.length);
      await page.tap('#simpler');
      const ask = () =>
        page.evaluate(() => ({
          title: document.getElementById('sheet-title').textContent,
          scope: Array.from(document.querySelectorAll('#sheet-opts [data-scope]'))
            .map((b) => b.textContent + ':' + b.getAttribute('aria-pressed'))
            .join(','),
          kind: (document.querySelector('#sheet-opts [data-ask][aria-pressed="true"]') || {}).textContent,
          tier: (document.querySelector('#model-line b') || {}).textContent,
          prompt: document.getElementById('sheet-prompt').hidden ? null : document.getElementById('ask-prompt').value,
          body: document.getElementById('sheet-body').hidden ? '' : document.getElementById('sheet-body').textContent,
          model: (document.getElementById('ask-model') || {}).textContent || '',
          note: (document.querySelector('#sheet-opts .opt-note') || {}).textContent || '',
        }));
      let a1 = await ask();
      check(
        a1.title === 'Simpler: this paragraph' &&
          a1.scope === 'The paragraph:true,This sentence:false' &&
          a1.kind === 'Simpler' &&
          a1.tier === 'fast' &&
          /^Goes to Claude's fast model\. Change$/.test(a1.note) &&
          (await page.evaluate(() => window.__calls.length)) === callsH,
        'Simpler should open on the paragraph with the model class shown, and send nothing yet: ' +
          JSON.stringify(a1).slice(0, 260),
      );
      check(
        /^A reader lost the thread/.test(a1.prompt) &&
          /Passage to reword:\nFresh bread holds water inside soft starch\. As it cools[^\n]*That change runs fastest[^\n]*$/.test(
            a1.prompt,
          ) &&
          /At most \d sentences/.test(a1.prompt),
        'the request for the whole paragraph should be shown: ' + a1.prompt.slice(-200),
      );
      await shot(page, '12a-ask-composer.png');
      await noOverflow(page, 'ask composer');
      // one sentence alone
      await page.tap('#sheet-opts [data-scope="sentence"]');
      a1 = await ask();
      check(
        a1.title === 'Simpler: this sentence' &&
          /At most two sentences\./.test(a1.prompt) &&
          /Passage to reword:\nAs it cools, the starch slowly packs back into firm crystals and pushes the water out\.$/.test(
            a1.prompt,
          ),
        'This sentence should rewrite the request for the one sentence: ' + a1.prompt.slice(-140),
      );
      await page.tap('#model-line [data-tier]');
      await page.tap('#model-line [data-tier]');
      a1 = await ask();
      check(
        a1.tier === 'most capable' &&
          (await page.$$eval('#sheet-opts [data-tier]', (b) => b.length)) === 1 &&
          /Passage to reword:\nAs it cools/.test(a1.prompt),
        'choosing a model class should leave the request as it is',
      );
      await page.tap('#ask-send');
      await page.waitForTimeout(200); // the stand-in Claude answers in well under that
      a1 = await ask();
      check(
        /Cold makes the starch/.test(a1.body) &&
          a1.model === 'Answered by claude-stand-in-complex.' &&
          (await page.evaluate(() => window.__tiers[window.__tiers.length - 1])) === 'complex' &&
          /pushes the water out\.$/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1])),
        'Send should send that request to that class of model and say who answered: ' +
          JSON.stringify(a1).slice(0, 200),
      );
      await shot(page, '12-simpler.png');
      // rewrite, edited by hand
      await page.tap('#ask-edit');
      await page.tap('#sheet-opts [data-ask="rewrite"]');
      a1 = await ask();
      check(
        a1.title === 'Rewrite: this sentence' &&
          a1.tier === 'fast' &&
          /^Rewrite the passage below so that it reads clearly/.test(a1.prompt) &&
          /Passage to rewrite:\nAs it cools/.test(a1.prompt),
        'Rewrite should have its own request and its own model class: ' + a1.title + ' ' + a1.tier,
      );
      await page.fill('#ask-prompt', a1.prompt + '\nKeep it under fifteen words.');
      await page.evaluate(() => {
        window.__noModel = true;
      });
      await page.tap('#ask-send');
      await page.waitForTimeout(200);
      a1 = await ask();
      check(
        /Keep it under fifteen words\.$/.test(await page.evaluate(() => window.__calls[window.__calls.length - 1])) &&
          a1.title === 'Rewritten' &&
          /Sent to Claude's fast model\. This view did not report its name\./.test(a1.model),
        'an edited request should go as edited, and the page should say so when the model is not named: ' + a1.model,
      );
      await page.evaluate(() => {
        window.__noModel = false;
      });
      await page.tap('#ask-edit');
      await page.tap('#ask-reset');
      check(!/fifteen words/.test((await ask()).prompt), 'Reset should put the written request back');
      await page.tap('#ex-close');
      await page.tap('#help');
      await page.tap('#simpler');
      check(
        (await ask()).scope === 'The paragraph:false,This sentence:true',
        'the choice of sentence or paragraph should be remembered',
      );
      await page.tap('#sheet-opts [data-scope="paragraph"]');
      await page.tap('#model-line [data-tier]');
      await page.tap('#ex-close');
      await page.tap('#help');
      check(
        (await text(page, '#simpler span')) === 'Say this paragraph more simply' &&
          (await text(page, '#simpler b')) === 'Simpler' &&
          (await text(page, '#explain span')) === 'Explain this paragraph' &&
          (await text(page, '#rewrite span')) === 'Rewrite this paragraph clearly' &&
          (await text(page, '#fig span')) === 'Draw this paragraph' &&
          (await page.evaluate(
            () => getComputedStyle(document.querySelector('#sheet .sheet-card')).backgroundColor,
          )) === 'rgb(18, 20, 24)',
        'Help should speak of the paragraph',
      );
      await page.tap('#explain');
      await page.tap('#ask-send');
      await page.waitForTimeout(200);
      check(
        (await text(page, '#sheet-title')) === 'What this is saying' &&
          /Starch is the main stuff in flour/.test(await text(page, '#sheet-body')) &&
          /Passage to explain:\nFresh bread holds water/.test(
            await page.evaluate(() => window.__calls[window.__calls.length - 1]),
          ) &&
          (await page.evaluate(() => window.__tiers[window.__tiers.length - 1])) === 'default',
        'Explain should explain the whole paragraph, on the Standard class',
      );
      await shot(page, '12b-explain.png');
      await tick(page, 9000);
      await page.tap('#ex-close');
      continue;
    }
    if (st.cur > st.maxSeen && kinds[st.cur] === 'text' && marked < 8 && st.cur !== 2) {
      // mark eight sentences as they are read
      await page.tap(`.chunk[data-i="${st.cur}"]`);
      marked++;
      if (marked === 3) {
        await page.waitForTimeout(300);
        await shot(page, '13-marking.png');
      }
    }
    await tick(page, 350 + 1000 * 0.24 * loads[st.cur]); // a steady 250 words a minute or so
    if (st.cur === st.n - 1) await page.tap('#next');
    else await swipe(cdp, 195, 560, 430);
    await page.waitForTimeout(40);
    if (await page.isVisible('#sheet')) await page.tap('#ans-on'); // a probe, answered "with it"
  }
};
