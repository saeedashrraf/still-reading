// Memory check: which sentences of a finished text to ask about.
// Used by the results view after a reading.

/* ------------------------------------------------------------------ *
 * Memory check: which sentences to ask about
 * ------------------------------------------------------------------ */

// Up to three: one from each off-rhythm stretch (at most two), the rest from followed sentences spread over the text.
function pickQuizTargets(state, runs, chunks, n) {
  const isTimed = (st) => st === 'on' || st === 'off';
  const ok = (i) => chunks[i].kind !== 'block' && chunks[i].words >= 8 && isTimed(state[i]);
  const offs = [];
  const ons = [];
  for (let i = 0; i < n; i++) if (ok(i)) (state[i] === 'off' ? offs : ons).push(i);
  const dense = (a, b) => chunks[b].load - chunks[a].load;
  const pick = [];
  for (const r of runs) {
    const c = offs.filter((i) => i >= r.from && i <= r.to).sort(dense)[0];
    if (c !== undefined && pick.length < 2) pick.push(c);
  }
  const need = 3 - pick.length;
  const far = ons.filter((i) => !runs.some((r) => i >= r.from - 1 && i <= r.to + 1));
  const pool = far.length >= need ? far : ons;
  for (let k = 0; k < need; k++) {
    const lo = Math.floor((k * n) / need);
    const hi = Math.floor(((k + 1) * n) / need);
    const c = pool.filter((i) => i >= lo && i < hi && !pick.includes(i)).sort(dense)[0];
    if (c !== undefined) pick.push(c);
  }
  for (const i of pool.slice().sort(dense)) {
    if (pick.length >= 3) break;
    if (!pick.includes(i)) pick.push(i);
  }
  return pick.sort((a, b) => a - b);
}

export { pickQuizTargets };
