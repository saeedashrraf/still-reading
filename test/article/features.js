// What the article reader shares with the Claude version: the edge tabs and the numbered section bands.
// Opens the news page with stand-ins: window.__srSpeech and window.__srUtterance for the device voice (each line
// ends only when a test calls its onend), and window.__srClaude for Claude, which records each request in
// window.__calls and answers by the request (window.__fail, __no55 and __badFig make it refuse or misbehave).
// listening.js to strip.js continue on this page.
'use strict';
const { dir, sh } = require('../helpers/article.js');
const { addScripts } = require('../helpers/scripts.js');
const { check } = require('../helpers/checks.js');

module.exports = async ({ browser, base }, shared) => {
  console.log('D. the features brought over from the Claude version');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/news');
  await page.evaluate(() => {
    window.__t = 0;
    window.__srNow = () => window.__t;
    window.__srPlain = true;
    window.__said = [];
    window.__calls = [];
    window.__srUtterance = function (text) {
      this.text = text;
    };
    window.__srSpeech = {
      getVoices: () => [
        { name: 'Zed', lang: 'de-DE' },
        { name: 'Abe', lang: 'en-US', localService: true },
        { name: 'Bea', lang: 'en-GB', localService: false },
      ],
      speak(u) {
        window.__said.push(u.text);
        window.__u = u;
      },
      cancel() {
        window.__cancelled = (window.__cancelled || 0) + 1;
      },
    };
    window.__srClaude = (body, key) => {
      window.__calls.push({ model: body.model, key, content: body.messages[0].content });
      const c = body.messages[0].content;
      if (window.__fail) return { status: 401, text: '{"error":{"type":"authentication_error","message":"bad key"}}' };
      if (body.model === 'claude-haiku-5-5' && window.__no55)
        return { status: 404, text: '{"error":{"type":"not_found_error"}}' };
      const text = /^Draw/.test(c)
        ? window.__badFig
          ? 'here you go'
          : '{"kind":"flow","title":"From vote to bridge","items":[{"label":"Council votes","note":"nine to four"},{"label":"Work starts","note":"next autumn"},{"label":"Bridge reopens"}]}'
        : 'The council decided to rebuild the bridge.\n\nIt keeps the **old** piers.';
      return { status: 200, text: JSON.stringify({ content: [{ type: 'text', text }] }) };
    };
  });
  await addScripts(page, dir, 'article.js');
  await page.evaluate(() => window.__srArticle.open());
  const tab = (name) =>
    sh(page, (r, n) => [...r.querySelectorAll('.tab')].find((b) => b.textContent === n).click(), name);
  check(
    await sh(page, (r) =>
      ['Close', 'Contents', 'Aa', 'Listen', 'I drifted', 'Help'].every((n) =>
        [...r.querySelectorAll('.tab')].some((b) => b.textContent === n && !b.hidden),
      ),
    ),
    'the edge tabs should be exactly Close, Contents, Aa, Listen, I drifted and Help, as in the Claude version',
  );
  check(
    await sh(
      page,
      (r) =>
        r.querySelectorAll('h2.sec').length === 2 &&
        r.querySelector('h2.sec small').textContent === 'Part 1 of 2' &&
        r.querySelectorAll('.para.first').length === 1,
    ),
    'sections should be numbered bands and the first paragraph should open with a large letter',
  );
  Object.assign(shared, { tab, page, errors, ctx });
};
