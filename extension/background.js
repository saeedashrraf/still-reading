// Sends one request to Anthropic for the page, because a page on x.com or facebook.com is not allowed to call other sites itself.
// It only ever talks to api.anthropic.com, and only when the reader asks Claude for something.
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
