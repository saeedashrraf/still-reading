// Small numeric helpers shared by the core: median, clamp, the normal density, a seeded random generator
// and a string hash. Used by tracker.js, simulate.js, profile.js and paper.js, and by the programs.

/**
 * The median of a list of numbers; NaN for an empty list. The list itself is not reordered.
 * @param {ArrayLike<number>} a
 * @returns {number}
 */
function median(a) {
  if (!a.length) return NaN;
  const s = Array.from(a).sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/**
 * x held between lo and hi.
 * @param {number} x
 * @param {number} lo
 * @param {number} hi
 * @returns {number}
 */
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const SQRT2PI = Math.sqrt(2 * Math.PI);

/**
 * The density of the normal distribution with mean m and standard deviation s, at y.
 * @param {number} y
 * @param {number} m
 * @param {number} s
 * @returns {number}
 */
const normal = (y, m, s) => Math.exp(-0.5 * ((y - m) / s) ** 2) / (s * SQRT2PI);

/**
 * A seeded random generator (mulberry32): the same seed always gives the same numbers, so simulated readers and
 * tests repeat exactly.
 * @param {number} seed
 * @returns {() => number} a function giving numbers from 0 (included) to 1 (excluded)
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A 32-bit hash of a string (FNV-1a): the same text always gives the same number.
 * @param {string} s
 * @returns {number} a whole number from 0 to 2^32 - 1
 */
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export { median, clamp, normal, mulberry32, hashString };
