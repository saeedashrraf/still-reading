// The article reader on a stand-in news page on a phone (test/fixtures/news.html): the title, site, author, body,
// headings, quote, list and picture are found and the clutter left out; Read opens the reader on the title and
// Next lights the first sentence. Opens the page that reading.js to finish.js continue on.
'use strict';
const { open, st, sh, next } = require('../helpers/article.js');
const { check } = require('../helpers/checks.js');

module.exports = async (env, shared) => {
  console.log('A. a news page on a phone');
  const { page, errors } = await open('/news', { width: 390, height: 844 });
  const a = await page.evaluate(() => window.__srArticle.extract());
  const all = a.blocks.map((b) => b.text).join(' | ');
  check(
    a.title === 'City council votes to rebuild the old harbour bridge' &&
      a.site === 'The Stand-in Courier' &&
      a.by === 'By Ines Marlow',
    'title, site and author should be found: ' + JSON.stringify([a.title, a.site, a.by]),
  );
  check(
    !/cookies|Advertisement|Share this article|commenter|Navigation text|Ten things|Copyright|Read more|Related coverage/.test(
      all,
    ),
    'menus, adverts, sharing, comments and link lines should be left out: ' + all.slice(0, 200),
  );
  check(
    /voted on Tuesday night/.test(all) && /ferry has carried/.test(all) && /public gallery/.test(all),
    'the body should be kept from the first paragraph to the last',
  );
  check(
    a.blocks
      .filter((b) => b.type === 'h')
      .map((b) => b.text)
      .join() === 'What it will cost,What happens to the ferry',
    'the two section headings should be kept, in order',
  );
  check(
    a.blocks.filter((b) => b.type === 'quote').length === 1 && a.blocks.filter((b) => b.type === 'li').length === 3,
    'the quote should come once and the list as three items',
  );
  check(
    a.blocks[0].type === 'img' &&
      /\/pic\/bridge\.jpg$/.test(a.blocks[0].src) &&
      /closed to lorries/.test(a.blocks[0].text),
    'the picture should come first with its caption',
  );
  check(
    await sh(
      page,
      (r) =>
        !r.querySelector('.launch').hidden &&
        /Read/.test(r.querySelector('.launch').textContent) &&
        /min/.test(r.querySelector('.launch').textContent),
    ),
    'a Read button with a reading time should be offered',
  );
  await sh(page, (r) => r.querySelector('.launch').click());
  let s = await st(page);
  check(
    s.open && s.cur === -1 && s.n >= 18 && s.paras === 11,
    'the reader should open on the title: ' + JSON.stringify(s),
  );
  check(
    (await sh(page, (r) => {
      const h = r.querySelector('.band h1'),
        sp = h.querySelector('span'),
        q = sp.getBoundingClientRect();
      return (
        h.classList.contains('is-current') &&
        sp.textContent === 'City council votes to rebuild the old harbour bridge' &&
        q.height > 20 &&
        q.top >= 0 &&
        q.bottom < 400 &&
        getComputedStyle(sp).backgroundColor === 'rgb(255, 225, 77)' &&
        r.querySelector('.launch').hidden
      );
    })) &&
      (await page.evaluate(
        () => document.documentElement.style.overflow === 'hidden' && document.body.style.display === 'none',
      )),
    'the title should be lit, the button hidden and the page behind put away',
  );
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('figure img').complete &&
        r.querySelector('figure img').naturalWidth === 800 &&
        r.querySelectorAll('.col h2').length === 2,
    ),
    'the picture and headings should be drawn in the reader',
  );
  await next(page, 3);
  s = await st(page);
  check(
    s.cur === 0 &&
      s.clicks === 1 &&
      (await sh(
        page,
        (r) =>
          r.querySelectorAll('.chunk.is-current').length === 1 &&
          r.querySelector('.para.is-lit').contains(r.querySelector('.chunk.is-current')) &&
          r.querySelector('.place').textContent === '1 of ' + r.querySelectorAll('.chunk').length,
      )),
    'Next should light the first sentence and its paragraph, with a click',
  );
  check(
    await sh(page, (r) => {
      const b = r.querySelector('.nb.cta').getBoundingClientRect();
      return (
        r.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === r.querySelector('.nb.cta') &&
        getComputedStyle(r.querySelector('.sheet')).display === 'none'
      );
    }),
    'a finger on Next should reach Next: nothing invisible may lie over the page',
  );
  const fits = await sh(page, (r) => {
    const p = r.querySelector('.page');
    const bad = [...r.querySelectorAll('.nb,.tab,.place')]
      .filter((b) => {
        const q = b.getBoundingClientRect();
        return !(q.left >= 0 && q.right <= 390.5 && q.bottom <= 844);
      })
      .map((b) => b.textContent + JSON.stringify(b.getBoundingClientRect()));
    return p.scrollWidth <= p.clientWidth && !bad.length ? true : [p.scrollWidth, p.clientWidth, bad];
  });
  check(fits === true, 'nothing should be wider than a phone screen: ' + JSON.stringify(fits));
  Object.assign(shared, { page, s, errors });
};
