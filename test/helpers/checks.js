// The one check counter every file of a suite shares: check(ok, message) counts a check and reports it if it fails.
'use strict';

const counts = { checks: 0, problems: [] };

/** Reports a problem without counting a check (used for page errors seen along the way). */
const note = (m) => {
  counts.problems.push(m);
  console.log('  PROBLEM: ' + m);
};

/** Counts one check, and reports its message if `ok` is false. */
const check = (ok, m) => {
  counts.checks++;
  if (!ok) note(m);
};

module.exports = { check, note, counts };
