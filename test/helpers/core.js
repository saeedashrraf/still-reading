// The core (src/core/index.js) for tests and scripts that run under plain Node, bundled fresh from the source on
// each run: const core = require('../helpers/core.js').
module.exports = require('./src.js').loadSrc('src/core/index.js');
