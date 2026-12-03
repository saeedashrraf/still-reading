// Sends one request to Anthropic for the page, because a page on x.com or facebook.com is not allowed to call other sites itself.
// It only ever talks to api.anthropic.com, and only when the reader asks Claude for something.
// It also downloads the translator's engine and language packs (see the second listener) and keeps them.
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (!msg || msg.type !== 'sr-claude' || typeof msg.key !== 'string') return undefined;
  fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': msg.key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(msg.body),
  })
    .then(async (r) => send({ status: r.status, text: await r.text() }))
    .catch((e) => send({ status: 0, text: String(e) }));
  return true; // the answer comes later
});

// Downloads one file of the on-device translator (its engine, or part of a language pack) for the page and keeps
// it in this extension's own cache, so every site shares one copy. Only the two places those files are published
// are allowed. The bytes go back as base64, because a message cannot carry them as they are in every browser.
const TRANSLATE_FROM = [
  'https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@',
  'https://storage.googleapis.com/bergamot-models-sandbox/',
];
const BASE64_SLICE = 32768; // bytes turned into text at a time; larger slices overflow the call stack
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (!msg || msg.type !== 'sr-file' || typeof msg.url !== 'string') return undefined;
  if (!TRANSLATE_FROM.some((start) => msg.url.startsWith(start))) {
    send({ ok: false });
    return undefined;
  }
  (async () => {
    const cache = await caches.open('still-reading-translate').catch(() => null);
    let reply = cache && (await cache.match(msg.url));
    if (!reply) {
      reply = await fetch(msg.url, { credentials: 'omit' });
      if (!reply.ok) throw new Error('status ' + reply.status);
      if (cache) await cache.put(msg.url, reply.clone()).catch(() => {});
    }
    const bytes = new Uint8Array(await reply.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += BASE64_SLICE) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + BASE64_SLICE));
    }
    send({ ok: true, base64: btoa(binary) });
  })().catch(() => send({ ok: false }));
  return true; // the answer comes later
});
