// Claude client: the model fallback, remembering the model that answered, the errors and their texts, and the
// key kept in a stand-in userscript manager. Nothing is sent anywhere: a fake sender answers.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const { reader } = require('./load.js');

const R = reader('claude-client');
const answer = (text) => ({ status: 200, text: JSON.stringify({ content: [{ type: 'text', text }] }) });
const notFound = { status: 404, text: JSON.stringify({ error: { type: 'not_found_error', message: 'no' } }) };
/** A fake sender: answers by model name from `by`, and logs the models asked. */
const sender = (by, log) => async (body) => {
  log.push(body.model);
  return by[body.model] || notFound;
};
const deps = (o) => {
  const memo = { model: '' };
  return {
    memo,
    getKey: async () => 'sk-test',
    models: ['a', 'b', 'c'],
    remembered: () => memo.model,
    remember: (m) => (memo.model = m),
    ...o,
  };
};
const rejects = async (p) => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a failure');
};

module.exports = async () => {
  const log = [];
  const d = deps({ send: sender({ b: answer(' hello ') }, log) });
  const r = await R.askModels(d, 'hi', 900);
  test('claude client: an unknown model name moves on to the next; the answer is trimmed and remembered', () => {
    assert.deepEqual(r, { text: 'hello', model: 'b' });
    assert.deepEqual(log, ['a', 'b']);
    assert.equal(d.memo.model, 'b');
  });
  log.length = 0;
  await R.askModels(d, 'hi', 900);
  test('claude client: the model that answered is asked first next time', () => {
    assert.deepEqual(log, ['b']);
  });
  const bodies = [];
  await R.askModels(deps({ send: async (b, key) => (bodies.push([b, key]), answer('x')) }), () => 'made late', 1200);
  test('claude client: the request carries the model, the token limit, the message and the key', () => {
    assert.deepEqual(bodies[0], [
      { model: 'a', max_tokens: 1200, messages: [{ role: 'user', content: 'made late' }] },
      'sk-test',
    ]);
  });
  let made = 0;
  const codes = [
    await rejects(R.askModels(deps({ getKey: async () => '', send: sender({}, []) }), () => made++, 9)),
    await rejects(R.askModels(deps({ send: sender({ a: answer('  ') }, []) }), 'x', 9)),
    await rejects(R.askModels(deps({ send: sender({ a: { status: 401, text: '{}' } }, []) }), 'x', 9)),
    await rejects(R.askModels(deps({ send: sender({ a: { status: 429, text: '' } }, []) }), 'x', 9)),
    await rejects(R.askModels(deps({ send: sender({ a: { status: 529, text: '' } }, []) }), 'x', 9)),
    await rejects(R.askModels(deps({ send: sender({ a: { status: 0, text: 'timeout' } }, []) }), 'x', 9)),
    await rejects(
      R.askModels(deps({ send: sender({ a: { status: 400, text: '{"error":{"message":"bad"}}' } }, []) }), 'x', 9),
    ),
    await rejects(R.askModels(deps({ send: sender({}, []) }), 'x', 9)),
  ];
  test('claude client: each failure has its code; no key means nothing is made or sent', () => {
    assert.deepEqual(
      codes.map((e) => e.code),
      ['nokey', 'empty', 'key', 'busy', 'busy', 'net', 'api', 'model'],
    );
    assert.equal(codes[6].message, 'bad');
    assert.equal(made, 0);
  });
  test('claude client: the error texts', () => {
    const t = codes.map(R.claudeError);
    assert.equal(t[2], 'Anthropic did not accept the key.');
    assert.equal(t[3], 'Claude is busy or your key has hit its limit. Wait a minute, then try again.');
    assert.equal(t[5], 'Could not reach Anthropic from this browser.');
    assert.equal(t[6], 'Anthropic answered with an error: bad');
    assert.equal(t[7], 'None of the Claude models this reader knows are available to your key.');
    assert.equal(t[1], 'Claude sent back nothing.');
    assert.equal(R.claudeError({ code: 'api' }), 'Anthropic answered with an error.');
    assert.equal(
      R.claudeError({ code: 'api', message: 'x'.repeat(200) }).length,
      'Anthropic answered with an error: '.length + 160,
    );
  });

  // a stand-in userscript manager, and the test hook answering for Claude
  const store = {};
  const calls = [];
  global.GM = {
    getValue: async (k, d) => (k in store ? store[k] : d),
    setValue: (k, v) => (calls.push(['set', k, v]), (store[k] = v)),
    deleteValue: (k) => (calls.push(['delete', k]), delete store[k]),
  };
  global.window = { __srClaude: (body) => (body.model === 'm2' ? answer('ok') : notFound) };
  const G = reader('claude-client');
  const make = (deleteEmpty) =>
    G.makeClaudeClient({
      keyName: 'k',
      gmTimeout: 1,
      models: ['m1', 'm2'],
      remembered: () => '',
      remember() {},
      deleteEmpty,
    });
  const keep = make(false),
    drop = make(true);
  keep.setKey('sk-1');
  const kept = await keep.getKey();
  keep.setKey('');
  drop.setKey('sk-2');
  drop.setKey('');
  const gone = await drop.getKey();
  keep.setKey('sk-3');
  const asked = await keep.ask('hi', 5);
  delete global.GM;
  delete global.window;
  test('claude client: the key is kept in the userscript manager; an empty key is stored or deleted as asked', () => {
    assert.equal(G.keyWhere, "your userscript manager's storage");
    assert.equal(kept, 'sk-1');
    assert.deepEqual(calls, [
      ['set', 'k', 'sk-1'],
      ['set', 'k', ''],
      ['set', 'k', 'sk-2'],
      ['delete', 'k'],
      ['set', 'k', 'sk-3'],
    ]);
    assert.equal(gone, '');
    assert.equal(R.keyWhere, 'memory only, until this page is closed');
  });
  test('claude client: the test hook answers in place of Anthropic', () => {
    assert.deepEqual(asked, { text: 'ok', model: 'm2' });
  });
};
