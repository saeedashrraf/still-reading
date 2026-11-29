// The paragraph you are in, on its own panel in the thread, different from the page and from the card.
// Continues on the video page of videos.js.
'use strict';
const { sh } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  const { page } = shared;
  await page.evaluate(() => window.__srArticle.open());
  for (let i = 0; i < 3; i++)
    await page.evaluate(() => {
      window.__t += 5000;
      window.__srArticle.step(1);
    });
  await page.waitForTimeout(350);
  const pp = await sh(page, (r) => {
    const lit = r.querySelector('.para.is-lit'),
      other = r.querySelector('.para:not(.is-lit)');
    const panel = getComputedStyle(lit, '::after'),
      mate = lit.querySelector('.chunk:not(.is-current)');
    return {
      panel: panel.backgroundColor,
      none: getComputedStyle(other, '::after').content,
      page: getComputedStyle(r.querySelector('.root')).backgroundColor,
      card: getComputedStyle(lit.querySelector('.chunk.is-current')).backgroundColor,
      mate: mate && getComputedStyle(mate).color,
      far: getComputedStyle(other.querySelector('.chunk')).color,
      wider: lit.getBoundingClientRect().width + 18,
    };
  });
  check(
    pp.panel !== pp.page &&
      pp.panel !== pp.card &&
      pp.panel !== 'rgba(0, 0, 0, 0)' &&
      pp.none === 'none' &&
      pp.mate &&
      pp.mate !== pp.far,
    'the paragraph you are in should sit on its own panel, between the page and the card, with its sentences darker than the rest: ' +
      JSON.stringify(pp),
  );
  await page.screenshot({ path: '/home/claude/article-para.jpg', type: 'jpeg', quality: 85 });
};
