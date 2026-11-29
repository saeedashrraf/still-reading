// Memory check: which sentences of a finished text to ask about.
// Used by the Claude version's results view after a reading. Comparing answers on sentences read off pace with
// those on sentences followed is the point, so it picks from both.

// How many questions to ask, and how many of them may come from off-pace stretches.
const QUESTIONS = 3;
const MAX_FROM_STRETCHES = 2;
// The fewest words in a chunk worth asking about: a shorter one holds too little to remember.
const MIN_WORDS = 8;

/**
 * Up to three chunks to ask about: one from each off-pace stretch (at most two), the rest from followed chunks
 * spread over the text and, where there are enough, clear of the stretches. Only timed text chunks of at least
 * 8 words are asked about; among those, the densest first.
 * @param {string[]} state the tracker summary's state for each chunk ('on', 'off', 'skip', ...)
 * @param {Array<{ from: number, to: number }>} runs the off-pace stretches from the tracker summary
 * @param {Array<import('./text/steps.js').Chunk>} chunks
 * @param {number} n how many chunks were reached
 * @returns {number[]} chunk numbers, in text order
 */
function pickQuizTargets(state, runs, chunks, n) {
  const isTimed = (s) => s === 'on' || s === 'off';
  const askable = (i) => chunks[i].kind !== 'block' && chunks[i].words >= MIN_WORDS && isTimed(state[i]);
  const offPace = [];
  const followed = [];
  for (let i = 0; i < n; i++) if (askable(i)) (state[i] === 'off' ? offPace : followed).push(i);
  const densestFirst = (a, b) => chunks[b].load - chunks[a].load;
  const picks = [];
  for (const run of runs) {
    const best = offPace.filter((i) => i >= run.from && i <= run.to).sort(densestFirst)[0];
    if (best !== undefined && picks.length < MAX_FROM_STRETCHES) picks.push(best);
  }
  // the rest: the densest followed chunk in each of `need` equal parts of the text, away from the stretches
  const need = QUESTIONS - picks.length;
  const clear = followed.filter((i) => !runs.some((run) => i >= run.from - 1 && i <= run.to + 1));
  const pool = clear.length >= need ? clear : followed;
  for (let k = 0; k < need; k++) {
    const from = Math.floor((k * n) / need);
    const to = Math.floor(((k + 1) * n) / need);
    const best = pool.filter((i) => i >= from && i < to && !picks.includes(i)).sort(densestFirst)[0];
    if (best !== undefined) picks.push(best);
  }
  // a part with nothing to ask about leaves a gap: fill it from anywhere
  for (const i of pool.slice().sort(densestFirst)) {
    if (picks.length >= QUESTIONS) break;
    if (!picks.includes(i)) picks.push(i);
  }
  return picks.sort((a, b) => a - b);
}

export { pickQuizTargets };
