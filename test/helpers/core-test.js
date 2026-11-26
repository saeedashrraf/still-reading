// The test function of the core checks: runs a fixture test, counts it and names it. A failed assertion throws and
// stops the suite, as it always has.
'use strict';

const counts = { passed: 0 };
function test(name, fn) {
  fn();
  counts.passed++;
  console.log('  ok  ' + name);
}

module.exports = { test, counts };
