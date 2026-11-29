// Software diagrams (sequence and class), a table and a bar chart, each drawn to fit the screen.
// Continues from zoom.js; window.__fig gives each figure in turn.
'use strict';
const { shot, noOverflow, text } = require('../helpers/app.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { second } = shared;
  const fig = async (spec) => {
    await second.page.evaluate(
      (s) => {
        window.__fig = s;
      },
      typeof spec === 'string' ? spec : JSON.stringify(spec),
    );
    await second.page.tap('#help');
    await second.page.tap('#fig');
    await second.page.tap('#fig-send');
  };
  await fig({
    kind: 'diagram',
    title: 'Who asks whom',
    code: 'sequenceDiagram\n  participant Reader\n  participant Page\n  participant Claude\n  Reader->>Page: tap Help\n  Page->>Claude: send the sentence\n  Claude-->>Page: a figure\n  Page-->>Reader: draw it',
  });
  // diagrams are drawn by a library loaded on first use, which can take seconds; if none comes, the check says so
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  let dg = await second.page.evaluate(() => {
    const s = document.querySelector('#sheet-fig svg');
    return s
      ? {
          text: s.textContent,
          w: s.getBoundingClientRect().width,
          box: document.getElementById('sheet-fig').getBoundingClientRect().width,
          title: document.getElementById('sheet-title').textContent,
          scripts: s.querySelectorAll('script, foreignObject a').length,
        }
      : null;
  });
  check(
    dg &&
      /Reader/.test(dg.text) &&
      /send the sentence/.test(dg.text) &&
      dg.w <= dg.box + 1 &&
      dg.title === 'Who asks whom' &&
      dg.scripts === 0,
    'a sequence diagram should be drawn to fit the screen: ' + JSON.stringify(dg).slice(0, 200),
  );
  await shot(second.page, '23-figure-sequence.png');
  await noOverflow(second.page, 'figure, sequence diagram');
  await second.page.tap('#z-in');
  check(
    await second.page.evaluate(
      () =>
        Number(document.getElementById('fig-zoombox').dataset.scale) > 1.3 &&
        document.getElementById('fig-zoombox').getBoundingClientRect().width <=
          document.getElementById('sheet-fig').clientWidth,
    ),
    'a diagram should zoom inside its box without widening the page',
  );
  await noOverflow(second.page, 'figure, enlarged diagram');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'diagram',
    title: 'What a reading holds',
    code: 'classDiagram\n  class Session {\n    +chunks\n    +record()\n  }\n  class Tracker {\n    +flagNow()\n  }\n  Session --> Tracker : uses',
  });
  await second.page
    .waitForFunction(() => !!document.querySelector('#sheet-fig svg'), null, { timeout: 20000 })
    .catch(() => {});
  check(
    /Session/.test(await text(second.page, '#sheet-fig svg')) &&
      /flagNow/.test(await text(second.page, '#sheet-fig svg')),
    'a class diagram should be drawn',
  );
  await shot(second.page, '24-figure-class.png');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'table',
    title: 'Day and night',
    columns: ['Shift', 'Recall', 'Sleep'],
    rows: [
      ['Day', '91%', '7.1 h'],
      ['Night', '82%', '5.6 h'],
      ['<b>x</b>', '', ''],
    ],
  });
  await second.page.waitForTimeout(200);
  check(
    await second.page.evaluate(() => {
      const t = document.querySelector('#sheet-fig table');
      return (
        !!t &&
        t.querySelectorAll('th').length === 3 &&
        t.querySelectorAll('tbody tr').length === 3 &&
        t.querySelectorAll('b').length === 0 &&
        /<b>x<\/b>/.test(t.textContent)
      );
    }),
    'a table should be drawn, with any markup in it shown as text',
  );
  await shot(second.page, '25-figure-table.png');
  await noOverflow(second.page, 'figure, table');
  await second.page.tap('#fig-close');
  await fig({
    kind: 'bars',
    title: 'Recall after each shift',
    unit: '%',
    items: [
      { label: 'Day shift', value: 91 },
      { label: 'Night shift', value: 82 },
      { label: 'Short sleep', value: 45.5 },
    ],
  });
  await second.page.waitForTimeout(200);
  const bars = await second.page.evaluate(() =>
    Array.from(document.querySelectorAll('#sheet-fig .fig-bars .bar')).map((b) =>
      Math.round((100 * b.getBoundingClientRect().width) / b.parentElement.getBoundingClientRect().width),
    ),
  );
  check(
    bars.length === 3 &&
      bars[0] === 100 &&
      bars[1] === 90 &&
      bars[2] === 50 &&
      /91%/.test(await text(second.page, '#sheet-fig')) &&
      /45\.5%/.test(await text(second.page, '#sheet-fig')),
    'a bar chart should be drawn to scale, with its values: ' + bars.join(','),
  );
  await shot(second.page, '26-figure-bars.png');
  await second.page.tap('#fig-close');
};
