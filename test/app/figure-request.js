// The figure request: shown in full before sending, the kinds and More kinds, the paragraph or the sentence, editing
// and resetting the request, a kind that does not fit, and no second sending of the same request.
// Continues from figures.js; window.__fig answers each request by the kind and passage named in it.
'use strict';
const { shot, noOverflow, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  // Draw opens on the whole paragraph with the request shown; nothing is sent until Send. Kinds and the sentence
  // alone can be chosen. The stand-in figure below answers by the kind and the passage named in the request.
  await second.page.evaluate(() => {
    window.__fig = (p) =>
      /asked for this kind of figure: Table/.test(p)
        ? JSON.stringify({
            kind: 'table',
            title: 'As a table',
            columns: ['Step', 'What happens'],
            rows: [
              ['1', 'Bread cools'],
              ['2', 'Starch sets'],
            ],
          })
        : /asked for this kind of figure: Bar chart/.test(p)
          ? '{"kind":"none","why":"There are no numbers in it."}'
          : /MY OWN WORDS/.test(p)
            ? JSON.stringify({ kind: 'flow', title: 'Edited', items: [{ label: 'One' }, { label: 'Two' }] })
            : JSON.stringify({
                kind: 'flow',
                title: /Passage:\n[^\n]*\. [A-Z]/.test(p) ? 'The paragraph' : 'One sentence',
                items: [{ label: 'Bread cools' }, { label: 'Starch sets' }],
              });
  });
  const callsA = await second.page.evaluate(() => window.__calls.length);
  await second.page.tap('#help');
  await second.page.tap('#fig');
  await second.page.waitForTimeout(150);
  const opts = () =>
    second.page.evaluate(() => ({
      title: document.getElementById('sheet-title').textContent,
      scope: Array.from(document.querySelectorAll('#sheet-opts [data-scope]'))
        .map((b) => b.textContent + ':' + b.getAttribute('aria-pressed'))
        .join(','),
      kinds: Array.from(document.querySelectorAll('#sheet-opts [data-kind]'))
        .map((b) => b.textContent)
        .join(','),
      on: (document.querySelector('#sheet-opts [data-kind][aria-pressed="true"]') || {}).textContent,
      more: (document.querySelector('#sheet-opts [data-more]') || {}).textContent,
      prompt: document.getElementById('sheet-prompt').hidden ? null : document.getElementById('fig-prompt').value,
      msg: (document.getElementById('fig-msg') || {}).textContent || '',
      fig: !document.getElementById('sheet-fig').hidden,
      cap: document.getElementById('sheet-fig').textContent,
    }));
  let o1 = await opts();
  check(
    (await second.page.$$eval('#sheet-opts [data-tier]', (b) => b.length)) === 1 &&
      (await text(second.page, '#model-line')) === "Goes to Claude's standard model. Change",
    'Draw should say in one line which model it will go to',
  );
  check(
    o1.title === 'Draw this paragraph' &&
      o1.scope === 'The paragraph:true,This sentence:false' &&
      o1.kinds === 'Best fit,Sequence,Class,Flowchart,States,Table,Bar chart' &&
      o1.on === 'Best fit' &&
      /More kinds \(20\)/.test(o1.more),
    'Draw should open on the whole paragraph and Best fit, with the common kinds and more behind a button: ' +
      JSON.stringify(o1).slice(0, 300),
  );
  check(
    o1.prompt &&
      /^Turn the passage below into one small figure/.test(o1.prompt) &&
      /Passage:\nFresh bread holds water inside soft starch\. As it cools/.test(o1.prompt) &&
      /sequenceDiagram \(who sends/.test(o1.prompt) &&
      !o1.fig &&
      (await second.page.evaluate(() => window.__calls.length)) === callsA,
    'the request should be shown in full, and nothing sent yet',
  );
  await shot(second.page, '27-figure-options.png');
  await noOverflow(second.page, 'figure composer');
  await second.page.tap('#sheet-opts [data-more]');
  o1 = await opts();
  check(
    o1.kinds.split(',').length === 27 &&
      /Gantt/.test(o1.kinds) &&
      /Line chart/.test(o1.kinds) &&
      /Architecture/.test(o1.kinds) &&
      /Two sides/.test(o1.kinds) &&
      o1.more === 'Fewer kinds',
    'More kinds should list them all: ' + o1.kinds,
  );
  await shot(second.page, '28-figure-more-kinds.png');
  await noOverflow(second.page, 'figure composer, all kinds');
  await second.page.tap('#sheet-opts [data-kind="gantt"]');
  o1 = await opts();
  check(
    o1.on === 'Gantt' &&
      /asked for this kind of figure: Gantt, for tasks with start dates and lengths/.test(o1.prompt) &&
      /starts with gantt\. An example of the syntax:\n    gantt\n      title Study plan/.test(o1.prompt) &&
      !/sequenceDiagram/.test(o1.prompt),
    'choosing a kind should rewrite the request for that kind alone, with an example of its syntax',
  );
  await second.page.tap('#sheet-opts [data-more]');
  check(
    /Gantt/.test((await opts()).kinds) && (await opts()).kinds.split(',').length === 8,
    'with the list folded, the chosen kind should stay in view',
  );
  await second.page.tap('#sheet-opts [data-kind="auto"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  o1 = await opts();
  check(
    /Answered by claude-stand-in-default\./.test(o1.cap),
    'a figure should say which model answered: ' + o1.cap.slice(-80),
  );
  check(
    o1.fig &&
      o1.title === 'The paragraph' &&
      o1.prompt === null &&
      /of this paragraph/.test(o1.cap) &&
      (await second.page.evaluate(() => window.__calls.length)) === callsA + 1,
    'Send should send it and show the figure: ' + JSON.stringify(o1).slice(0, 200),
  );
  // edit the request
  await second.page.tap('#fig-edit');
  o1 = await opts();
  check(o1.prompt && /^Turn the passage/.test(o1.prompt) && !o1.fig, 'Edit the prompt should bring the request back');
  await second.page.fill('#fig-prompt', o1.prompt + '\nMY OWN WORDS: use two boxes only.');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  check(
    (await opts()).title === 'Edited' &&
      /MY OWN WORDS: use two boxes only\.$/.test(
        await second.page.evaluate(() => window.__calls[window.__calls.length - 1]),
      ),
    'an edited request should be sent as edited',
  );
  await second.page.tap('#fig-edit');
  await second.page.tap('#fig-reset');
  check(!/MY OWN WORDS/.test((await opts()).prompt), 'Reset should put the written request back');
  await second.page.fill('#fig-prompt', '   ');
  await second.page.tap('#fig-send');
  check(/nothing to send/.test((await opts()).msg), 'an empty request should not be sent');
  await second.page.tap('#fig-reset');
  // a kind, the sentence alone, a kind that does not fit, and no second asking for the same request
  await second.page.tap('#sheet-opts [data-kind="table"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  check(
    (await opts()).title === 'As a table' &&
      (await second.page.$$eval('#sheet-fig table tbody tr', (r) => r.length)) === 2,
    'choosing Table should ask for a table and draw it',
  );
  await second.page.tap('#fig-edit');
  await second.page.tap('#sheet-opts [data-scope="sentence"]');
  o1 = await opts();
  check(
    o1.title === 'Draw this sentence' &&
      o1.on === 'Table' &&
      /Passage:\nAs it cools, the starch slowly packs back into firm crystals and pushes the water out\.$/.test(
        o1.prompt,
      ),
    'This sentence should rewrite the request for the one sentence, keeping the kind: ' + o1.prompt.slice(-120),
  );
  await second.page.tap('#sheet-opts [data-kind="bars"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(250);
  o1 = await opts();
  check(
    /Claude could not show this as: Bar chart\. There are no numbers in it\./.test(o1.msg) && o1.prompt && !o1.fig,
    'a kind that does not suit should be refused in words, with the request still there to change: ' + o1.msg,
  );
  const callsB = await second.page.evaluate(() => window.__calls.length);
  await second.page.tap('#sheet-opts [data-scope="paragraph"]');
  await second.page.tap('#sheet-opts [data-kind="table"]');
  await second.page.tap('#fig-send');
  await second.page.waitForTimeout(200);
  check(
    (await opts()).title === 'As a table' && (await second.page.evaluate(() => window.__calls.length)) === callsB,
    'the same request should not be sent twice in one sheet',
  );
};
