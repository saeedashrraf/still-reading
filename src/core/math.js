// Small numeric helpers shared by the core: median, clamp, the normal density, a seeded random generator
// and a string hash. Used by tracker.js, simulate.js, profile.js and paper.js, and by the programs.

function median(a) {
  if (!a.length) return NaN;
  const s = Array.from(a).sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const SQRT2PI = Math.sqrt(2 * Math.PI);
const normal = (y, m, s) => Math.exp(-0.5 * ((y - m) / s) ** 2) / (s * SQRT2PI);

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
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export { median, clamp, normal, mulberry32, hashString };
