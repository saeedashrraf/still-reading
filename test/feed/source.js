// The feed reader's extension files read as text: the manifest names files that exist, the scripts build nothing
// from markup and name no address but Anthropic's, and the extension asks for Anthropic and nothing else.
// Needs no browser.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { dir } = require('../helpers/feed.js');
const { check } = require('../helpers/checks.js');

module.exports = async () => {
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
        (u) =>
          u === 'https://api.anthropic.com' ||
          u === 'https://claude.ai' ||
          u === 'https://cdn.jsdelivr.net' ||
          u === 'https://storage.googleapis.com',
      ),
    'the scripts should build nothing from markup and name no address but Anthropic and the two hosts of the translator: ' +
      (src.match(/https?:\/\/[a-z0-9.-]+/g) || []).join(' '),
  );
  check(
    manifest.host_permissions.join() ===
      'https://api.anthropic.com/*,https://cdn.jsdelivr.net/*,https://storage.googleapis.com/*' &&
      fs.existsSync(path.join(dir, manifest.background.service_worker)),
    "the extension should ask for Anthropic and the translator's two hosts, and nothing else",
  );
};
