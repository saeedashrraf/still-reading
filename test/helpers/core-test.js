// The test function of the core and reader suites: runs a fixture test, counts it and names it. A failed
// assertion throws and stops the suite, so the first failure is the one reported.
'use strict';

const counts = { passed: 0 };
/** Runs one fixture test now; `fn` asserts and throws on failure. */
function test(name, fn) {
  fn();
  counts.passed++;
  console.log('  ok  ' + name);
}

module.exports = { test, counts };
