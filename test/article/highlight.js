// The two highlight settings: a word at a time with a pause between words, a new colour each step, the highlight
// speed and its limits, and both off giving one yellow light. Continues from listening.js.
'use strict';
const { sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page, tab } = shared;
  // the word-by-word highlight is off to begin with
  check(await sh(page, (r) => !r.querySelector('.w')), 'to begin with the highlight should be still, not a sweep');
  await tab('Aa');
  await sh(page, (r) => r.querySelector('#hl-sweep').click());
  await tab('Aa');
  await next(page, 3);
  await next(page, 3);
  let hl = await sh(page, (r) => {
    const c = r.querySelector('.chunk.is-current');
    const ws = [...c.querySelectorAll('.w')];
    return {
      n: ws.length,
      words: c.textContent.split(' ').length,
      sweep: c.classList.contains('sweep'),
      anim: getComputedStyle(ws[1]).animationName,
      d0: getComputedStyle(ws[0]).animationDelay,
      d3: getComputedStyle(ws[3]).animationDelay,
      joined: ws
        .slice(0, 5)
        .every(
          (w, k) =>
            k === 0 ||
            parseFloat(w.style.animationDelay) -
              (parseFloat(ws[k - 1].style.animationDelay) + parseFloat(ws[k - 1].style.animationDuration)) >=
              40,
        ),
      timing: getComputedStyle(ws[1]).animationTimingFunction,
      ms3: parseFloat(ws[3].style.animationDelay),
      others: r.querySelectorAll('.w').length,
      hue: getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim(),
    };
  });
  check(
    hl.joined &&
      hl.timing === 'ease-in-out' &&
      hl.sweep &&
      hl.n === hl.words &&
      hl.others === hl.n &&
      hl.anim === 'srw' &&
      hl.d0 === '0s' &&
      parseFloat(hl.d3) > 0.6 &&
      parseFloat(hl.d3) < 2.6,
    'the lit sentence should be painted word by word a word at a time with a pause between words, at an unhurried pace, and only that sentence: ' +
      JSON.stringify(hl),
  );
  await next(page, 3);
  const hue2 = await sh(page, (r) => getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim());
  check(
    hue2 !== hl.hue && /^#[0-9A-F]{6}$/i.test(hue2),
    'the highlight colour should change from one step to the next: ' + hl.hue + ' then ' + hue2,
  );
  check(
    await sh(
      page,
      (r) =>
        r.querySelectorAll('.chunk').length &&
        [...r.querySelectorAll('.chunk')]
          .filter((c) => !c.classList.contains('is-current'))
          .every((c) => !c.firstElementChild),
    ),
    'sentences that are no longer lit should be put back as plain text',
  );
  await tab('Aa');
  check(
    await sh(page, (r) => r.querySelector('#hl-speed').textContent === '0.7×'),
    'the highlight speed should start at 0.7',
  );
  await sh(page, (r) => r.querySelector('#hl-slower').click());
  await sh(page, (r) => r.querySelector('#hl-slower').click());
  const slow = await sh(page, (r) => ({
    ms3: parseFloat(r.querySelectorAll('.chunk.is-current .w')[3].style.animationDelay),
    label: r.querySelector('#hl-speed').textContent,
    hue: getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim(),
  }));
  check(
    (slow.label === '0.5×' && Math.abs(slow.ms3 / hl.ms3 - 0.7 / 0.5) < 0.08) ||
      (slow.label === '0.5×' && slow.ms3 > hl.ms3 * 1.2),
    'Slower should slow the highlight on the sentence being read: ' + JSON.stringify([hl.ms3, slow]),
  );
  for (let i = 0; i < 12; i++) await sh(page, (r) => r.querySelector('#hl-faster').click());
  check(
    (await sh(
      page,
      (r) =>
        r.querySelector('#hl-speed').textContent === '1.5×' &&
        r.querySelector('#hl-faster').disabled &&
        parseFloat(r.querySelectorAll('.chunk.is-current .w')[3].style.animationDelay),
    )) <
      slow.ms3 * 0.5,
    'Faster should stop at 1.5 and speed the highlight up',
  );
  for (let i = 0; i < 8; i++) await sh(page, (r) => r.querySelector('#hl-slower').click());
  await tab('Aa');
  await tab('Aa');
  await sh(page, (r) => r.querySelector('#hl-sweep').click());
  await sh(page, (r) => r.querySelector('#hl-colours').click());
  await page.waitForTimeout(400); // the colour change is a transition
  check(
    await sh(
      page,
      (r) =>
        !r.querySelector('.w') &&
        !r.querySelector('.chunk.is-current').classList.contains('sweep') &&
        getComputedStyle(r.querySelector('.root')).getPropertyValue('--hl').trim() === '#FFE14D' &&
        r.querySelector('#hl-sweep').getAttribute('aria-pressed') === 'false' &&
        getComputedStyle(r.querySelector('.chunk.is-current')).backgroundColor === 'rgb(255, 225, 77)',
    ),
    'with both switched off the sentence should light at once, in yellow',
  );
  await sh(page, (r) => r.querySelector('#hl-sweep').click());
  await sh(page, (r) => r.querySelector('#hl-colours').click());
  await tab('Aa');
  await page.evaluate(() => {
    window.__srArticle.step(-1);
    window.__srArticle.step(-1);
    window.__srArticle.step(-1);
    window.__srArticle.step(-1);
  });
};
