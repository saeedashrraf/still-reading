// Stand-ins for the page platform of the Claude version: Claude, the per-reader database, the viewer's identity
// and file saving. installPlatform runs inside the page (newPage adds it as an init script), so it may use only
// what it is given. Claude's stand-in recognises each prompt by a phrase in it.
'use strict';

// The stand-in's answer to a question: headings, a list, a code block, and markup that must never run.
const ANSWER = [
  '## Short answer',
  'Bread goes stale faster in the fridge because cold speeds up the way its starch hardens.',
  '',
  'Fresh bread holds water inside soft starch. As it cools, the starch slowly packs back into firm crystals and pushes the water out. That change runs fastest a little above freezing, which is exactly where a fridge sits.',
  '',
  '## What to do instead',
  '1. Keep bread for the next two days at room temperature in a paper bag.',
  '2. Freeze what you will not eat soon, because freezing stops the change almost completely.',
  '3. Toast or warm a stale slice, which loosens the starch again for a short while.',
  '',
  '```',
  'room: 2 days   fridge: 1 day   freezer: 3 months',
  '```',
  '',
  'Mould is a separate problem. A fridge does slow mould down, so in a hot and humid kitchen the trade can still be worth it. I cannot check current food-safety guidance from here, so treat the numbers as rough.',
  '',
  'The short version is simple. Cold but not frozen is the worst place for the texture of bread. Either keep it out on the counter or freeze it properly, and never choose the middle. <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>',
].join('\n');

/**
 * Installs the stand-ins as window.claude. Test hooks it leaves: __calls (prompts sent), __tiers (model tiers
 * asked for), __mode ('rate' makes Claude refuse), __db and __dbSet (the database), __saved (files saved);
 * __fig, __short and __noModel change single answers.
 * @param {{ seed?: object, answer: string }} opts the database to start with, and the answer to a question
 */
function installPlatform(opts) {
  window.__calls = [];
  window.__mode = 'ok';
  window.__db = opts.seed || {};
  window.__saved = [];
  const reply = (textIn) => {
    if (textIn.includes('array of strings')) {
      const n = (textIn.match(/^\d+\. before:/gm) || []).length;
      return JSON.stringify(
        Array.from({ length: n }, (_, k) => 'Note ' + (k + 1) + ': starch hardens fastest just above freezing.'),
      );
    }
    if (textIn.includes('Reply with JSON only')) {
      const n = Number((textIn.match(/followed by (\d+) numbered/) || [0, 3])[1]);
      return (
        'Here you go:\n' +
        JSON.stringify(
          Array.from({ length: n }, (_, k) => ({
            target: k + 1,
            question: 'What does target ' + (k + 1) + ' say?',
            options: ['The right thing', 'A wrong thing', 'Another wrong thing'],
            answer: 0,
          })),
        )
      );
    }
    if (textIn.includes('small figure')) {
      if (typeof window.__fig === 'function') return window.__fig(textIn);
      if (window.__fig) return window.__fig;
      return textIn.includes('Passage:\nBread goes stale faster') && !/Passage:\n[^\n]*\. [A-Z]/.test(textIn)
        ? '{"kind":"compare","title":"Fridge against counter","sides":[{"title":"In the fridge","points":["Starch sets sooner","Stale in a day"]},{"title":"On the counter","points":["Starch sets slowly"]}]}'
        : 'Sure:\n{"kind":"flow","title":"How bread goes stale","items":[{"label":"Bread cools","note":"the starch starts to set"},{"label":"Water moves out of the starch"},{"label":"The crumb turns hard"}]}';
    }
    if (textIn.includes('about half its length'))
      return (
        window.__short ||
        'Bread goes stale faster in the fridge than on the counter. Cold makes the starch set sooner.\n\nFreeze what you will not eat in two days. Toast it straight from the freezer.'
      );
    if (textIn.includes('Explain what it is saying'))
      return 'This part says cold bread goes hard sooner. Starch is the main stuff in flour. When it cools it packs tight and squeezes water out.';
    if (textIn.includes('Say it another way'))
      return 'Cold makes the starch in bread stiffen sooner. That is all this part says.';
    if (textIn.includes('Write a short profile'))
      return 'This reader marks concrete instructions and numbers, and passes over background. The pattern is fairly clear.\n- Lead with what to do.\n- Give the number.\n- Keep background to one sentence.';
    return opts.answer;
  };
  const sample = async (input, o) => {
    o = o || {};
    window.__calls.push(input);
    (window.__tiers = window.__tiers || []).push(o.modelTier);
    if (window.__mode === 'rate') throw { code: 'rate_limited', message: 'slow down' };
    const textIn = typeof input === 'string' ? input : input[input.length - 1].content;
    const out = reply(textIn);
    if (o.onText) o.onText({ text: out.slice(0, 30), delta: out.slice(0, 30) });
    await new Promise((r) => setTimeout(r, 40));
    if (o.onText) o.onText({ text: out, delta: '' });
    return {
      text: out,
      truncated: false,
      modelApplied: window.__noModel ? undefined : 'claude-stand-in-' + (o.modelTier || 'default'),
    };
  };
  const listeners = {};
  const snapOf = (p) => ({
    id: p.split('/').pop(),
    exists: p in window.__db,
    data: () => (p in window.__db ? Object.freeze(JSON.parse(JSON.stringify(window.__db[p]))) : undefined),
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const fire = (p) => (listeners[p] || []).forEach((fn) => fn(snapOf(p)));
  window.__dbSet = (p, d) => {
    window.__db[p] = JSON.parse(JSON.stringify(d));
    fire(p);
  };
  const doc = (p) => ({
    id: p.split('/').pop(),
    path: p,
    get: async () => snapOf(p),
    set: async (d) => {
      await new Promise((r) => setTimeout(r, 15));
      window.__dbSet(p, d);
    },
    onSnapshot: (next) => {
      (listeners[p] = listeners[p] || []).push(next);
      setTimeout(() => next(snapOf(p)), 5);
      return () => {};
    },
  });
  const caps = {
    sample,
    db: { doc },
    user: { id: async () => 'u_test' },
    downloads: {
      save: async (req) => {
        window.__saved.push({ filename: req.filename, data: req.data });
        return { status: 'saved' };
      },
    },
  };
  window.claude = { use: (name) => new Promise((r) => setTimeout(() => r(caps[name] || null), 20)) };
}

module.exports = { ANSWER, installPlatform };
