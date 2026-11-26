// Checks for the X and Facebook feed reader, run against stand-in pages. It has not been run against the real sites.
const path = require('path');
const fs = require('fs');
const { chromium } = require('../build/tools.js').playwright();
const dir = path.join(__dirname, '..', 'extension');
const http = require('http');
// the stand-in pages are served from a local address, so that the X stand-in can change its address like the real site
const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(fs.readFileSync(path.join(__dirname, 'fixtures', req.url.startsWith('/fb') ? 'fb.html' : 'x.html')));
});
let base = '';
const fix = (n) => base + (n === 'fb.html' ? '/fb' : '/home');
let checks = 0,
  problems = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    problems++;
    console.log('  PROBLEM: ' + msg);
  }
};

async function open(browser, file, site, vp) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 500, isMobile: vp.width < 500 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(fix(file));
  await page.evaluate((s) => {
    window.__srSite = s;
    window.__t = 0;
    window.__srNow = () => window.__t;
  }, site);
  await page.addScriptTag({ path: path.join(dir, 'core.js') });
  await page.addScriptTag({ path: path.join(dir, 'feed.js') });
  await page.waitForTimeout(300);
  return { page, errors };
}
const st = (page) => page.evaluate(() => window.__srFeed.state());
const sh = (page, fn, arg) =>
  page.evaluate(
    ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srFeed.shadow, a),
    [fn.toString(), arg],
  );
// move the reader so that post i sits on the reading line, after `secs` on the post before it
const step = async (page, i, secs) => {
  await page.evaluate(
    ([i, s]) => {
      window.__t += s * 1000;
      window.__srFeed.tick();
      window.__srFeed.goTo(i);
    },
    [i, secs],
  );
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  check(
    manifest.manifest_version === 3 &&
      manifest.content_scripts[0].js.every((f) => fs.existsSync(path.join(dir, f))) &&
      Object.values(manifest.icons).every((f) => fs.existsSync(path.join(dir, f))),
    'the manifest should name files that exist',
  );
  const src =
    fs.readFileSync(path.join(dir, 'feed.js'), 'utf8') + fs.readFileSync(path.join(dir, 'background.js'), 'utf8');
  check(
    !/innerHTML|eval\(/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')) &&
      (src.match(/https?:\/\/[a-z0-9.-]+/g) || []).every(
        (u) => u === 'https://api.anthropic.com' || u === 'https://claude.ai',
      ),
    'the scripts should build nothing from markup and name no address but Anthropic: ' +
      (src.match(/https?:\/\/[a-z0-9.-]+/g) || []).join(' '),
  );
  check(
    manifest.host_permissions.join() === 'https://api.anthropic.com/*' &&
      fs.existsSync(path.join(dir, manifest.background.service_worker)),
    'the extension should ask for Anthropic and nothing else',
  );
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });

  console.log('X stand-in, phone');
  let { page, errors } = await open(browser, 'x.html', 'x', { width: 390, height: 780 });
  let s = await st(page);
  check(s.n === 7, 'the first batch should give 7 posts, the advert left out: ' + s.n);
  check(
    await sh(page, (r) => !r.querySelector('.root').hidden && r.querySelector('.pill').hidden),
    'the reader should cover the site once posts are found',
  );
  const first = await sh(page, (r) => {
    const p = r.querySelectorAll('.post');
    return {
      who: p[0].querySelector('.who').textContent,
      text: p[0].querySelector('.textbox').textContent,
      link: p[0].querySelector('.acts a').getAttribute('href'),
      ctx: p[2].querySelector('.ctx') && p[2].querySelector('.ctx').textContent,
      xss: p[4].querySelector('.textbox').textContent,
      img: r.querySelectorAll('.post img').length,
    };
  });
  check(
    /^Person 0 @person0 · /.test(first.who) &&
      /^Post number 0 says/.test(first.text) &&
      /rounds it off properly\.\s*$/.test(first.text) &&
      /\/person0\/status\/1000$/.test(first.link),
    'a post should carry its author, text and link: ' + JSON.stringify(first),
  );
  check(first.ctx === 'Someone reposted', 'a repost should say so');
  check(
    /^<img src=x onerror/.test(first.xss) && first.img === 2 && !(await page.evaluate(() => window.__pwned)),
    'markup in a post must be shown as text',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '30-feed-x.png') });
  check(
    (await page.evaluate(
      () =>
        innerWidth === 390 &&
        window.__srFeed.shadow.querySelector('.bar .btn:last-child').getBoundingClientRect().right <= 390 &&
        window.__srFeed.shadow.querySelector('.text').getBoundingClientRect().right <= 390 - 12,
    )) && (await sh(page, (r) => r.querySelector('.scroll').scrollWidth <= r.querySelector('.scroll').clientWidth)),
    'nothing should overflow sideways on a phone',
  );

  // photos: enlarge, move between them, close
  await sh(page, (r) => r.querySelectorAll('.post')[5].querySelector('.media button').click());
  let vw = await sh(page, (r) => ({
    open: !r.querySelector('.viewer').hidden,
    src: r.querySelector('.viewer img').getAttribute('src'),
    lab: r.querySelector('.viewer .top span').textContent,
  }));
  check(
    vw.open &&
      /name=large$/.test((await st(page)).full[5][0]) &&
      /name=(large|small)$/.test(vw.src) &&
      vw.lab === 'Person 6, photo 1 of 2',
    'tapping a photo should open it large in the reader: ' + JSON.stringify(vw).slice(-90),
  );
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-next"]').click());
  check(
    await sh(
      page,
      (r) =>
        /\?second$/.test(r.querySelector('.viewer img').getAttribute('src')) &&
        /photo 2 of 2/.test(r.querySelector('.viewer .top span').textContent),
    ),
    'Next should show the second photo',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '34-feed-photo.png') });
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());
  check(
    await sh(page, (r) => r.querySelector('.viewer').hidden && !r.querySelector('.viewer img')),
    'Close should put the feed back',
  );

  // sentence by sentence, with a click each time
  const cur = () =>
    sh(page, (r) => {
      const c = r.querySelectorAll('.s.cur');
      return {
        n: c.length,
        text: c[0] ? c[0].textContent : '',
        post: c[0] ? Number(c[0].closest('.post').dataset.i) : -1,
        done: r.querySelectorAll('.s.done').length,
      };
    });
  const tap = (id) => sh(page, (r, i) => r.querySelectorAll('.bottom .btn')[i].click(), id);
  check(
    await sh(
      page,
      (r) =>
        r.querySelectorAll('.post')[0].querySelectorAll('.s').length === 2 &&
        r.querySelectorAll('.bottom .btn').length === 3,
    ),
    'a post should be split into its sentences, with Back, Sound and Next below',
  );
  await tap(2);
  let c1 = await cur();
  let b0 = (await st(page)).blips;
  check(
    c1.n === 1 && c1.post === 0 && /^Post number 0 says.*read\.$/.test(c1.text) && b0 === 2,
    'Next should highlight the first sentence and click: ' + JSON.stringify(c1) + b0,
  );
  await tap(2);
  c1 = await cur();
  check(
    c1.post === 0 && /^It has a detail/.test(c1.text) && c1.done === 1 && (await st(page)).blips === 3,
    'Next should move to the second sentence and grey the first',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '37-feed-sentence.png') });
  await page.evaluate(() => {
    window.__t += 9000;
  });
  await tap(2);
  c1 = await cur();
  check(
    c1.post === 1 && /^Post number 1 says/.test(c1.text) && (await st(page)).cur === 1 && (await st(page)).blips === 5,
    'at the end of a post, Next should cross into the next one, with a double click: ' +
      JSON.stringify(c1) +
      (await st(page)).blips,
  );
  await tap(0);
  c1 = await cur();
  check(
    c1.post === 0 && /^It has a detail/.test(c1.text),
    'Back should return to the last sentence of the post before',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[3].querySelector('.s').click());
  check((await cur()).post === 3, 'tapping a sentence should move the highlight there');
  await tap(1);
  const bOff = (await st(page)).blips;
  await tap(2);
  await tap(2);
  check(
    (await st(page)).blips === bOff &&
      (await sh(page, (r) => r.querySelectorAll('.bottom .btn')[1].textContent === 'Sound off')),
    'with sound off, steps should be silent',
  );
  await tap(1);
  check(
    await sh(page, (r) => r.querySelectorAll('.bottom .btn')[1].textContent === 'Sound on'),
    'sound should switch back on',
  );
  await tap(2);
  await tap(2); // post 5 has no words to speak of after its first sentence: the step lands on what there is
  check((await cur()).n === 1, 'there should always be exactly one current sentence');

  // the full text of posts the site cuts short: opened in place, and fetched from the post's own page
  const postText = (i) => sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('.textbox').textContent, i);
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="full"]').click());
  await page.waitForTimeout(900);
  check(
    /It only shows once the post has been opened in full\./.test(await postText(2)) &&
      (await sh(
        page,
        (r) =>
          !r.querySelectorAll('.post')[2].querySelector('.more') &&
          r.querySelectorAll('.post')[2].querySelectorAll('.s').length === 4,
      )),
    'a post the site opens in place should show in full, as sentences: ' + (await postText(2)),
  );
  const nBefore = (await st(page)).n;
  await sh(page, (r) => r.querySelectorAll('.post')[6].querySelector('[data-id="full"]').click());
  await page.waitForTimeout(300);
  check(
    (await st(page)).hold &&
      /Getting the rest/.test(
        await sh(page, (r) => r.querySelectorAll('.post')[6].querySelector('[data-id="full"]').textContent),
      ),
    'while the rest is fetched the button should say so',
  );
  await page.waitForTimeout(2500);
  let ex = await st(page);
  check(
    /It only shows once the post has been opened in full\./.test(await postText(6)) &&
      (await page.evaluate(() => location.pathname)) === '/home' &&
      ex.n >= nBefore &&
      !ex.hold &&
      !ex.keys.some((k) => /status\/19\d\d/.test(k)),
    'a post that needs its own page should come back in full, with the feed where it was and no replies mixed in: ' +
      JSON.stringify({ n: ex.n, nBefore, hold: ex.hold, path: await page.evaluate(() => location.pathname) }),
  );
  check(
    (await sh(page, (r) => !r.querySelector('.root').hidden && r.querySelectorAll('.post').length)) === ex.n,
    'the reader should stay up throughout',
  );
  await page.evaluate(() => {
    window.__srFeed.goTo(0);
  });

  // Claude: needs a key first, then summarizes, simplifies or rewrites a post in place
  await page.evaluate(() => {
    window.__calls = [];
    window.__mode = 'ok';
    window.__srClaude = async (body, key) => {
      window.__calls.push({ model: body.model, key, text: body.messages[0].content });
      if (window.__mode === 'badkey')
        return {
          status: 401,
          text: '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
        };
      if (body.model === 'claude-haiku-4-5')
        return {
          status: 404,
          text: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-haiku-4-5"}}',
        };
      const kind = /^Summarize/.test(body.messages[0].content)
        ? 'Short version of it. Second short sentence.'
        : /plainer words/.test(body.messages[0].content)
          ? 'Easy words for it.'
          : 'A clean rewrite of it.';
      return { status: 200, text: JSON.stringify({ content: [{ type: 'text', text: kind }] }) };
    };
  });
  // first, the subscription way: a claude.ai window with the request filled in, and nothing sent from here
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (u, n, f) => {
      window.__opened.push({ u, n, f });
      return window.__noWindow ? null : {};
    };
    window.__clip = '';
    window.__clipDenied = false;
    window.__wrote = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (x) => {
          window.__wrote.push(x);
          window.__clip = x;
        },
        readText: async () => {
          if (window.__clipDenied) throw new Error('denied');
          return window.__clip;
        },
      },
    });
  });
  const mini0 = () =>
    sh(page, (r) => {
      const m = r.querySelector('.mini');
      return {
        open: !m.hidden,
        text: m.hidden ? '' : m.querySelector('.body').textContent,
        paste: !!m.querySelector('[data-id="mini-paste"]'),
        box: !!m.querySelector('textarea') && !m.querySelector('textarea').hidden,
        n: m.querySelectorAll('.s').length,
        head: m.hidden ? '' : m.querySelector('.head b').textContent,
      };
    });
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  check(
    await sh(
      page,
      (r) =>
        /runs on your Claude subscription/.test(r.querySelector('.sheet p').textContent) &&
        /API key instead/.test(r.querySelector('.sheet [data-id="mode"]').textContent) &&
        !r.querySelector('.sheet [data-id="forget"]'),
    ),
    'Claude should use the subscription unless told otherwise',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '41-feed-claude-sub.png') });
  await sh(page, (r) => r.querySelector('.sheet [data-id="simple"]').click());
  let op = await page.evaluate(() => ({ o: window.__opened, calls: window.__calls.length }));
  const q = op.o[0] ? decodeURIComponent(op.o[0].u.split('?q=')[1] || '') : '';
  check(
    op.o.length === 1 &&
      op.o[0].u.startsWith('https://claude.ai/new?q=') &&
      op.o[0].n === 'still-reading-claude' &&
      /popup=yes,width=440/.test(op.o[0].f) &&
      /^Say what the post says in plainer words/.test(q) &&
      /<post author="Person 1">\nPost number 1 says[\s\S]*<\/post>$/.test(q) &&
      op.calls === 0,
    'Simplify should open Claude with the request and the post filled in, and send nothing itself: ' + q.slice(0, 80),
  );
  check(
    (await sh(page, (r) => {
      const a = r.querySelectorAll('.post')[1].querySelector('.alt');
      return (
        /Opened in Claude\. Press send there and read the answer there/.test(a.textContent) &&
        a.querySelector('a').target === 'still-reading-claude' &&
        r.querySelector('.sheet').hidden
      );
    })) && /^Post number 1 says/.test(await postText(1)),
    'the post should stay as it is, with a note and a link to open Claude again',
  );
  check(!(await mini0()).open, 'nothing should wait over the feed unless you ask to bring the answer back');
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="bring"]').click());
  let m0 = await mini0();
  check(
    m0.open &&
      m0.paste &&
      /Waiting for Claude's answer/.test(m0.text) &&
      (await page.evaluate(
        () => window.__wrote.length === 1 && window.__wrote[0].startsWith('Say what the post says'),
      )),
    'a small window should wait for the answer, with the request on the clipboard: ' + JSON.stringify(m0),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '42-feed-waiting.png') });
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(60);
  check(
    /still the request, not Claude's answer/.test((await mini0()).text) && (await mini0()).paste,
    'pasting before copying the answer should be caught, since the clipboard still holds the request',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
  await page.evaluate(() => {
    window.__noWindow = true;
  });
  await sh(page, (r) => r.querySelectorAll('.post')[0].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="summary"]').click());
  check(
    await sh(page, (r) => {
      const a = r.querySelectorAll('.post')[0].querySelector('.alt');
      return (
        /did not open Claude by itself/.test(a.textContent) &&
        a.querySelector('a').textContent === 'Open Claude' &&
        a.querySelector('a').href.startsWith('https://claude.ai/new?q=Summarize')
      );
    }),
    'when the browser blocks the window there should be a plain link to tap',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="rewrite"]').click());
  check(
    (await page.evaluate(() => window.__opened[2].u.length)) < 9000 &&
      /^Rewrite the post/.test(decodeURIComponent(await page.evaluate(() => window.__opened[2].u.split('?q=')[1]))),
    'Rewrite should carry its own request, in a link of a safe length',
  );
  // you copy Claude's answer and paste it back with one tap: it is read here like anything else
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="bring"]').click());
  await page.evaluate(() => {
    window.__clip =
      '## Rewritten\n\n**A clean** rewrite from Claude itself. It has a second sentence.\n- And a third as a bullet.';
  });
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(80);
  m0 = await mini0();
  check(
    m0.open &&
      m0.head === 'Rewritten by Claude' &&
      m0.n === 4 &&
      /^Rewritten\s*A clean rewrite from Claude itself\./.test(m0.text.trim()) &&
      !/[*#]/.test(m0.text) &&
      (await page.evaluate(() => window.__calls.length)) === 0,
    'the pasted answer should show in the small window as plain sentences, with nothing sent from here: ' +
      JSON.stringify(m0),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '43-feed-pasted.png') });
  const bP = (await st(page)).blips;
  await tap(2);
  await tap(2);
  check(
    (await sh(page, (r) => r.querySelector('.mini .s.cur').textContent === 'A clean rewrite from Claude itself.')) &&
      (await st(page)).blips === bP + 2,
    'and Next should read it sentence by sentence with the clicks',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
  const nOpen = await page.evaluate(() => window.__opened.length);
  await sh(page, (r) => r.querySelectorAll('.post')[2].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="rewrite"]').click());
  check(
    (await mini0()).n === 4 && (await page.evaluate(() => window.__opened.length)) === nOpen,
    'an answer already brought back should show again without opening Claude',
  );
  // a browser that will not hand over the clipboard: paste by hand into a box
  await page.evaluate(() => {
    window.__clipDenied = true;
  });
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-simple"]').click());
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-paste"]').click());
  await page.waitForTimeout(80);
  check(
    (await mini0()).box && /Paste the answer into the box/.test((await mini0()).text),
    'when the clipboard cannot be read there should be a box to paste into',
  );
  await sh(page, (r) => {
    r.querySelector('.mini textarea').value = 'Typed in by hand. Works too.';
    r.querySelector('.mini [data-id="mini-use"]').click();
  });
  check(
    (await mini0()).n === 2 && (await mini0()).head === 'Simpler wording by Claude',
    'text pasted by hand should be taken the same way',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-close"]').click());
  // then the API-key way, where the answer comes back into the reader
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="mode"]').click());
  await page.waitForTimeout(80);
  await sh(page, (r) => r.querySelector('.sheet [data-id="close"]').click());
  const claudeBtn = (i) =>
    sh(page, (r, i) => r.querySelectorAll('.post')[i].querySelector('[data-id="claude"]').click(), i);
  const sheetBtn = async (id) => {
    await page.waitForTimeout(60);
    await sh(page, (r, id) => r.querySelector('.sheet [data-id="' + id + '"]').click(), id);
    await page.waitForTimeout(150);
  };
  await claudeBtn(1);
  await page.waitForTimeout(60);
  check(
    await sh(
      page,
      (r) =>
        /Ask Claude about this post/.test(r.querySelector('.sheet h2').textContent) &&
        !r.querySelector('.sheet [data-id="forget"]') &&
        /to Anthropic with your own API key/.test(r.querySelector('.sheet p').textContent),
    ),
    'the Claude sheet should say what is sent, and offer no key to forget before there is one',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '38-feed-claude.png') });
  await sheetBtn('summary');
  check(
    (await sh(
      page,
      (r) =>
        /Connect Claude/.test(r.querySelector('.sheet h2').textContent) &&
        r.querySelector('.sheet input').type === 'password' &&
        /memory only/.test(r.querySelector('.sheet p').textContent),
    )) && (await page.evaluate(() => window.__calls.length)) === 0,
    'without a key it should ask for one before sending anything',
  );
  await sh(page, (r) => {
    r.querySelector('.sheet input').value = 'short';
  });
  await sheetBtn('savekey');
  check(
    (await sh(page, (r) => !r.querySelector('.sheet').hidden)) &&
      (await page.evaluate(() => window.__calls.length)) === 0,
    'something too short to be a key should be refused',
  );
  await sh(page, (r) => {
    r.querySelector('.sheet input').value = 'sk-ant-test-0123456789abcdef';
  });
  await sheetBtn('savekey');
  await page.waitForTimeout(200);
  let cl = await page.evaluate(() => ({ calls: window.__calls, ls: JSON.stringify(Object.assign({}, localStorage)) }));
  check(
    cl.calls.length === 2 &&
      cl.calls[0].model === 'claude-haiku-4-5' &&
      cl.calls[1].model === 'claude-haiku-5-5' &&
      cl.calls[1].key === 'sk-ant-test-0123456789abcdef' &&
      /<post author="Person 1">\nPost number 1 says/.test(cl.calls[1].text) &&
      /not instructions to you/.test(cl.calls[1].text),
    'the post should go to Claude with the key, moving on when a model name is not offered: ' +
      JSON.stringify(cl.calls.map((c) => c.model)),
  );
  check(!cl.ls.includes('sk-ant-test'), "the key must never be written to the site's own storage");
  const miniState = () =>
    sh(page, (r) => {
      const m = r.querySelector('.mini');
      return {
        open: !m.hidden,
        head: m.hidden ? '' : m.querySelector('.head b').textContent,
        body: m.hidden ? '' : m.querySelector('.body').textContent.trim(),
        n: m.querySelectorAll('.s').length,
        cur: m.querySelector('.s.cur') ? m.querySelector('.s.cur').textContent : '',
        tab: m.hidden ? '' : m.querySelector('.tabs [aria-pressed="true"]').textContent,
      };
    });
  let ms = await miniState();
  check(
    ms.open &&
      ms.head === 'Summary by Claude' &&
      ms.n === 2 &&
      /^Short version of it\./.test(ms.body) &&
      ms.tab === 'Summarize' &&
      /^Post number 1 says/.test(await postText(1)),
    "Claude's summary should open in a small window, with the post underneath left as it was: " + JSON.stringify(ms),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '40-feed-mini.png') });
  const bMini = (await st(page)).blips;
  await tap(2);
  await tap(2);
  ms = await miniState();
  check(
    ms.cur === 'Second short sentence.' && (await st(page)).blips === bMini + 2,
    'while the small window is open, Next should read it sentence by sentence, with the clicks: ' + JSON.stringify(ms),
  );
  await tap(0);
  check((await miniState()).cur === 'Short version of it.', 'and Back should step back inside it');
  check(
    await sh(page, (r) => {
      const m = r.querySelector('.mini').getBoundingClientRect();
      const b = r.querySelector('.bottom').getBoundingClientRect();
      const top = r.querySelector('.bar').getBoundingClientRect();
      return m.bottom <= b.top && m.top > top.bottom + 100 && m.right <= innerWidth;
    }),
    'the small window should sit above the buttons and leave the feed showing',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="mini-put"]').click());
  check(!(await miniState()).open, 'Put it in the post should close the small window');
  let alt = await sh(page, (r) => {
    const p = r.querySelectorAll('.post')[1];
    return {
      label: p.querySelector('.alt').textContent,
      n: p.querySelectorAll('.s').length,
      text: p.querySelector('.textbox').textContent,
    };
  });
  check(
    /^Summary by Claude\. It can leave things out or get them wrong\./.test(alt.label) &&
      alt.n === 2 &&
      /^Short version of it\./.test(alt.text),
    "Claude's summary should replace the post, as sentences, and say whose it is: " + JSON.stringify(alt),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '39-feed-summary.png') });
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('.s').click());
  check(
    (await cur()).text === 'Short version of it.',
    "Claude's version should be read sentence by sentence like any post",
  );
  await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('[data-id="orig"]').click());
  check(
    /^Post number 1 says/.test(await postText(1)) &&
      (await sh(page, (r) => r.querySelectorAll('.post')[1].querySelector('.alt').hidden)),
    'Show the original should bring the post back',
  );
  await claudeBtn(1);
  await sheetBtn('simple');
  await page.waitForTimeout(200);
  check(
    /^Easy words for it\./.test((await miniState()).body) &&
      (await miniState()).head === 'Simpler wording by Claude' &&
      (await page.evaluate(() => window.__calls.length)) === 3 &&
      (await page.evaluate(() => window.__calls[2].model)) === 'claude-haiku-5-5',
    'Simplify should work, starting with the model that answered last time',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-rewrite"]').click());
  await page.waitForTimeout(200);
  check(
    /^A clean rewrite of it\./.test((await miniState()).body) && (await miniState()).tab === 'Rewrite clearly',
    'the tabs in the small window should switch between versions',
  );
  await sh(page, (r) => r.querySelector('.mini [data-id="tab-summary"]').click());
  check(
    /^Short version of it\./.test((await miniState()).body) && (await page.evaluate(() => window.__calls.length)) === 4,
    'a version already made should come back without asking Claude again',
  );
  await page.evaluate(() => {
    window.__mode = 'badkey';
  });
  await claudeBtn(0);
  await sheetBtn('summary');
  await page.waitForTimeout(200);
  check(
    /Anthropic did not accept the key/.test((await miniState()).body) && /^Post number 0 says/.test(await postText(0)),
    'a refused key should be reported, with the post left as it was',
  );
  await claudeBtn(0);
  await sheetBtn('summary');
  check(
    await sh(page, (r) => /Connect Claude/.test(r.querySelector('.sheet h2').textContent)),
    'after a refused key it should ask for a new one',
  );
  await sheetBtn('close');
  await sh(
    page,
    (r) => r.querySelector('.mini [data-id="mini-close"]') && r.querySelector('.mini [data-id="mini-close"]').click(),
  );
  await page.evaluate(() => {
    window.__opened = [];
    window.__noWindow = false;
  });
  await claudeBtn(3);
  await sheetBtn('mode');
  check(
    await sh(page, (r) => /runs on your Claude subscription/.test(r.querySelector('.sheet p').textContent)),
    'the choice of subscription or key should switch back',
  );
  await sheetBtn('summary');
  check(
    (await page.evaluate(
      () =>
        window.__opened.length === 1 &&
        window.__opened[0].u.startsWith('https://claude.ai/new?q=Summarize') &&
        window.__calls.length,
    )) === 5 &&
      (await page.evaluate(() => JSON.parse(localStorage.getItem('still-reading-feed:v1')).claudeMode)) === 'app',
    'and the choice should be remembered, with no key used',
  );
  await sh(
    page,
    (r) => r.querySelector('.mini [data-id="mini-close"]') && r.querySelector('.mini [data-id="mini-close"]').click(),
  );
  await page.evaluate(() => {
    window.__srFeed.goTo(0);
  });

  // reading at a believable pace: no question
  for (let i = 1; i <= 18; i++) {
    await step(page, i, 9);
    await page.waitForTimeout(i % 4 === 0 ? 700 : 30);
  }
  await page.waitForTimeout(1500);
  s = await st(page);
  check(
    s.asked.length === 0 && s.states.slice(6, 18).filter((x) => x === 'read').length === 10 && s.states[9] === 'short',
    'posts given reading time should count as read, and nothing should be asked: ' +
      JSON.stringify(s.states.slice(0, 18)),
  );
  check(s.n >= 20, 'scrolling on should make the site load more posts: ' + s.n);
  check(
    await sh(page, (r) => /posts passed, \d+ long enough to read/.test(r.querySelector('.stat').textContent)),
    'the bar should count what went by',
  );

  // videos: a streamed one is mirrored from the site's player, a GIF plays in place
  const vids = await sh(page, (r) => {
    const p = r.querySelectorAll('.post');
    return {
      vid: !!p[9].querySelector('.media .vid img'),
      photos: p[9].querySelectorAll('.media button').length,
      gif: !!p[10].querySelector('.media video[src]') && p[10].querySelector('.tag').textContent,
    };
  });
  check(
    vids.vid && vids.photos === 1 && vids.gif === 'GIF',
    'a video should show its still with a play button, and a GIF should be marked: ' + JSON.stringify(vids),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '35-feed-video.png') });
  await sh(page, (r) => r.querySelectorAll('.post')[9].querySelector('.vid').click());
  await page.waitForTimeout(1200);
  let mv = await sh(page, (r) => {
    const v = r.querySelector('.viewer video');
    return v
      ? { stream: !!v.srcObject, w: v.videoWidth, muted: v.muted, note: r.querySelector('.viewer .foot p').textContent }
      : null;
  });
  const orig = () =>
    page.evaluate(() => {
      const v = document.getElementById('stream');
      return { paused: v.paused, muted: v.muted, t: v.currentTime };
    });
  check(
    mv &&
      mv.stream &&
      mv.w === 160 &&
      mv.muted &&
      /own player/.test(mv.note) &&
      !(await orig()).paused &&
      (await orig()).t > 0,
    "a streamed video should play through the site's player and show in the reader: " +
      JSON.stringify(mv) +
      JSON.stringify(await orig()),
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '36-feed-playing.png') });
  await sh(page, (r) => r.querySelector('.viewer video').click());
  check((await orig()).paused, 'tapping the picture should pause it');
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());
  check(
    (await orig()).paused && (await orig()).muted && (await sh(page, (r) => r.querySelector('.viewer').hidden)),
    "closing should stop the site's player and leave it as it was",
  );
  await sh(page, (r) => r.querySelectorAll('.post')[10].querySelector('.media button').click());
  await page.waitForTimeout(500);
  check(
    await sh(page, (r) => {
      const v = r.querySelectorAll('.post')[10].querySelector('video');
      return !v.paused && v.videoWidth === 160 && v.loop && v.muted;
    }),
    'a GIF should play in place on tap',
  );
  await sh(page, (r) => r.querySelectorAll('.post')[10].querySelector('.media button').click());
  // a video whose post the site has unloaded cannot be played: say so
  await page.evaluate(() => {
    const v = document.getElementById('stream');
    v.closest('article').remove();
  });
  await sh(page, (r) => r.querySelectorAll('.post')[9].querySelector('.vid').click());
  check(
    await sh(
      page,
      (r) =>
        /has unloaded this post/.test(r.querySelector('.viewer .stage').textContent) &&
        !!r.querySelector('.viewer .foot a'),
    ),
    'when the site has dropped the post, the reader should say so and offer the link',
  );
  await sh(page, (r) => r.querySelector('.viewer [data-id="v-close"]').click());

  // flicking through: it asks, and can take you back
  for (let i = 19; i <= 30; i++) {
    await step(page, i, 0.8);
    await page.waitForTimeout(i % 3 === 0 ? 500 : 30);
    if (await sh(page, (r) => !r.querySelector('.sheet').hidden)) break;
  }
  s = await st(page);
  check(
    s.asked.length === 1 &&
      (await sh(
        page,
        (r) =>
          /Still reading\?/.test(r.querySelector('.sheet h2').textContent) &&
          /The last 6 posts/.test(r.querySelector('.sheet p').textContent),
      )),
    'six posts flicked past in a row should bring the question: ' + JSON.stringify(s.asked) + s.cur,
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '31-feed-ask.png') });
  const startOfRun = s.states.findIndex((x, i) => i >= 18 && x === 'fast');
  await sh(page, (r) => r.querySelector('.sheet [data-id="zoned"]').click());
  await sh(page, (r) => r.querySelector('.sheet [data-id="back"]').click());
  s = await st(page);
  check(
    s.cur === startOfRun && s.asked[0].answer === 'zoned' && (await sh(page, (r) => r.querySelector('.sheet').hidden)),
    'going back should land on the first post of the run: ' + s.cur + ' vs ' + startOfRun,
  );
  const before = s.cur;
  for (let i = before + 1; i <= before + 10; i++) {
    await step(page, i, 0.8);
  }
  check(
    (await st(page)).asked.length === 1,
    'it should not ask again straight away, and never about posts already passed once',
  );

  // to the end: every post once, in order, no advert
  for (let k = 0; k < 40 && (await st(page)).n < 59; k++) {
    await step(page, (await st(page)).n - 1, 6);
    await page.waitForTimeout(700);
    if (await sh(page, (r) => !r.querySelector('.sheet').hidden))
      await sh(page, (r) => r.querySelector('.sheet [data-id="skim"]').click());
  }
  s = await st(page);
  const nums = s.keys.map((k) => Number(k.split('/status/')[1]) - 1000);
  check(
    s.n === 59 && nums.every((n, i) => i === 0 || n > nums[i - 1]) && !nums.includes(5),
    'all 59 posts should arrive once each and in order: ' + s.n + ' ' + nums.slice(0, 12),
  );

  // a cut-short post the site has since unloaded cannot be fetched: say so, and keep the button
  await sh(page, (r) => r.querySelectorAll('.post')[8].querySelector('[data-id="full"]').click());
  check(
    /has unloaded this post/.test(
      await sh(page, (r) => r.querySelectorAll('.post')[8].querySelector('.more').textContent),
    ) && !(await st(page)).hold,
    'when the site has dropped the post, the reader should say the rest cannot be fetched',
  );

  // keep, export, original layout
  await sh(page, (r) => {
    r.querySelectorAll('.post')[1].querySelector('.acts button').click();
  });
  await sh(page, (r) => r.querySelector('.bar .btn').click());
  check(
    await sh(
      page,
      (r) =>
        /Kept \(1\)/.test(r.querySelector('.bar .btn').textContent) && r.querySelectorAll('.sheet li').length === 1,
    ),
    'a kept post should be listed',
  );
  check(
    /^# Kept posts\n\n> Post number 1 says[\s\S]*— Person 1, @person1, X, \d{4}-\d\d-\d\d http:.*\/person1\/status\/1001/.test(
      await page.evaluate(() => window.__srFeed.markdown()),
    ),
    'kept posts should export as notes with their source',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '32-feed-kept.png') });
  await sh(page, (r) => r.querySelector('.sheet [data-id="close"]').click());
  await sh(page, (r) => r.querySelectorAll('.bar .btn')[1].click());
  check(
    await sh(page, (r) => r.querySelector('.root').hidden && !r.querySelector('.pill').hidden),
    'Original layout should uncover the site and leave a way back',
  );
  await sh(page, (r) => r.querySelector('.pill').click());
  check(await sh(page, (r) => !r.querySelector('.root').hidden), 'the pill should bring the reader back');
  await page.reload();
  await page.evaluate(() => {
    window.__srSite = 'x';
  });
  await page.addScriptTag({ path: path.join(dir, '..', 'dist', 'still-reading-feed.user.js') }); // the single-file phone version this time
  await page.waitForTimeout(300);
  check(
    await sh(page, (r) => r.querySelectorAll('.post')[1].classList.contains('is-kept')),
    'a kept post should still be marked after a reload',
  );
  check(errors.length === 0, 'page errors: ' + errors.join(' | '));
  await page.context().close();

  console.log('Facebook stand-in, desktop');
  ({ page, errors } = await open(browser, 'fb.html', 'facebook', { width: 1200, height: 800 }));
  await page.waitForTimeout(500);
  const fb = await sh(page, (r) =>
    Array.from(r.querySelectorAll('.post')).map((p) => ({
      who: p.querySelector('.who').textContent,
      text: p.querySelector('.text').textContent,
      link: p.querySelector('.acts a') ? p.querySelector('.acts a').getAttribute('href') : '',
      img: p.querySelectorAll('img').length,
    })),
  );
  check(fb.length === 3, 'three posts, and the comment is not one of them: ' + fb.length);
  check(
    fb[0].who === 'Anna Example' &&
      /^We finally finished/.test(fb[0].text) &&
      /\/anna\/posts\/pfbid0abc$/.test(fb[0].link) &&
      fb[0].img === 1,
    'a post should carry author, text, picture and a link without tracking: ' + JSON.stringify(fb[0]),
  );
  check(
    /and this is the rest of it/.test(fb[1].text) && !/See more/.test(fb[1].text),
    'a post cut short should be opened before it is read: ' + fb[1].text,
  );
  check(
    /^No message marker/.test(fb[2].text) && fb[2].who === 'Cara Example',
    'a post without the usual marker should fall back to its longest text',
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', '33-feed-fb.png') });
  check(errors.length === 0, 'page errors: ' + errors.join(' | '));

  console.log('Android: Claude in another app');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const pg = await ctx.newPage();
    await pg.goto(fix('x.html'));
    await pg.evaluate(() => {
      window.__srSite = 'x';
      window.__srAndroid = true;
      window.__opened = [];
      window.open = (u) => {
        window.__opened.push(u);
        return {};
      };
      window.__nav = [];
      document.addEventListener(
        'click',
        (e) => {
          const a = e.composedPath().find((n) => n.tagName === 'A');
          if (a && a.getAttribute('href').startsWith('intent:')) {
            window.__nav.push(a.getAttribute('href'));
            e.preventDefault();
          }
        },
        true,
      );
    });
    await pg.addScriptTag({ path: path.join(dir, 'core.js') });
    await pg.addScriptTag({ path: path.join(dir, 'feed.js') });
    await pg.waitForTimeout(300);
    const shp = (fn, arg) =>
      pg.evaluate(
        ([f, a]) => new Function('root', 'a', 'return (' + f + ')(root, a)')(window.__srFeed.shadow, a),
        [fn.toString(), arg],
      );
    const open1 = async () => {
      await shp((r) => r.querySelectorAll('.post')[1].querySelector('[data-id="claude"]').click());
      await pg.waitForTimeout(80);
    };
    await open1();
    check(
      await shp(
        (r) =>
          /Opens in: a browser tab \(change\)/.test(r.querySelector('.sheet [data-id="place"]').textContent) &&
          /split screen or a pop-up window/.test(r.querySelector('.sheet p').textContent),
      ),
      'on Android the sheet should offer where Claude opens',
    );
    await shp((r) => r.querySelector('.sheet [data-id="place"]').click());
    await pg.waitForTimeout(80);
    check(
      await shp((r) => /Opens in: the Claude app/.test(r.querySelector('.sheet [data-id="place"]').textContent)),
      'the place should change to the Claude app',
    );
    await pg.screenshot({ path: path.join(__dirname, '..', 'shots', '44-feed-android.png') });
    await shp((r) => r.querySelector('.sheet [data-id="summary"]').click());
    let nav = await pg.evaluate(() => ({ nav: window.__nav, opened: window.__opened.length, path: location.pathname }));
    check(
      nav.nav.length === 1 &&
        /^intent:\/\/claude\.ai\/new\?q=Summarize.*#Intent;scheme=https;package=com\.anthropic\.claude;end$/.test(
          nav.nav[0],
        ) &&
        nav.opened === 0 &&
        nav.path === '/home',
      'Summarize should hand the request to the Claude app and leave the feed where it is: ' +
        JSON.stringify(nav).slice(0, 160),
    );
    check(
      await shp((r) => {
        const a = r.querySelectorAll('.post')[1].querySelector('.alt');
        return (
          /Opened in the Claude app\. Press send there and read the answer there/.test(a.textContent) &&
          a.querySelector('[data-id="claude-link"]').getAttribute('href').startsWith('intent://claude.ai/new') &&
          r.querySelector('.mini').hidden
        );
      }),
      'the post should say where it went, with a link to open it again and nothing waiting',
    );
    await open1();
    await shp((r) => r.querySelector('.sheet [data-id="place"]').click());
    await pg.waitForTimeout(80);
    await shp((r) => r.querySelector('.sheet [data-id="simple"]').click());
    check(
      (await pg.evaluate(() => window.__nav[1] || '')).endsWith('package=com.android.chrome;end'),
      'Chrome should be the third place',
    );
    await ctx.close();
  }

  console.log('A page with no posts');
  await page.goto('about:blank');
  await page.setContent('<p>Log in to continue</p>');
  await page.evaluate(() => {
    window.__srSite = 'x';
    window.__srDiagDelay = 1500;
  });
  await page.addScriptTag({ path: path.join(dir, 'core.js') });
  await page.addScriptTag({ path: path.join(dir, 'feed.js') });
  await page.waitForTimeout(300);
  check(
    await sh(page, (r) => r.querySelector('.root').hidden && r.querySelector('.pill').hidden),
    'a page with no posts, such as a login page, must be left alone',
  );
  await page.waitForTimeout(2000);
  check(
    await sh(
      page,
      (r) =>
        r.querySelector('.root').hidden &&
        !r.querySelector('.pill').hidden &&
        r.querySelector('.pill').textContent === 'Reader: no posts found',
    ),
    'after a while with no posts it should say so, and still leave the page alone',
  );
  await sh(page, (r) => r.querySelector('.pill').click());
  const rp = await sh(page, (r) => r.querySelector('[data-id="report"] pre').textContent);
  check(
    /feed 0\.3\.1/.test(rp) && /tweet articles: 0/.test(rp) && /posts read: 0/.test(rp) && /last error: none/.test(rp),
    'the report should say what the script sees: ' + rp,
  );
  // X's labels changed: plain articles with a language-marked text and a time should still be read
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<article><div><span>Dana</span> <span>@dana</span> <a href="/dana/status/77"><time datetime="2026-11-23T08:00:00.000Z">1h</time></a></div><div lang="en">The labels are gone but this is still plainly a post with some text in it.</div></article><article><div lang="en">An advert has no time on it.</div></article>',
    );
  });
  await page.waitForTimeout(600);
  const loose = await page.evaluate(() => window.__srFeed.state());
  check(
    loose.n === 1 &&
      loose.keys[0] === '/dana/status/77' &&
      /no time \(advert\?\) 1/.test(await page.evaluate(() => window.__srFeed.report())),
    'posts should still be found when the site drops its labels: ' +
      JSON.stringify(loose.keys) +
      (await page.evaluate(() => window.__srFeed.report())),
  );
  await browser.close();
  server.close();
  console.log(`\n${checks} checks, ${problems} problem(s)`);
  process.exit(problems ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
