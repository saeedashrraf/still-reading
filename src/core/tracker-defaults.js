// The tracker's numbers: the settings of its model of reading on and off the text (DEFAULTS), and a few fixed
// numbers of the model (see tracker.js). tracker.js exports DEFAULTS again, and simulate.js, time.js and the
// programs (through index.js) take it from there. Changing one changes when every reader puts the probe:
// test/core/simulate.js and scripts/tune.js show the effect on simulated readers.

/**
 * The model's settings; any of them can be changed for one tracker (new Tracker(chunks, opts)). "Pace" is log
 * seconds per standard word; spreads (sigma) are standard deviations of log seconds.
 */
const DEFAULTS = {
  overhead: 0.35, // seconds per chunk spent tapping and finding the next sentence
  minRead: 0.15, // seconds: the least reading time counted once the overhead is taken off
  priorMu: Math.log(60 / 240), // the pace assumed before any is measured: 240 words a minute
  priorSigma: 0.28, // the spread assumed before any is measured
  priorN: 1, // weight of the assumed pace, in chunks
  priorSigmaN: 4, // weight of the assumed spread, in chunks
  sigmaMin: 0.16, // the measured spread is held between these two
  sigmaMax: 0.45,
  warmup: 6, // timed chunks before it trusts its own picture of your pace
  window: 41, // chunks used for the local pace (handles slow drift in speed)
  pOnOff: 0.06, // chance per chunk of leaving the text
  pOffOn: 0.25, // chance per chunk of coming back
  pOff0: 0.03, // chance of being off the text at the first chunk
  metronome: 0.6, // off-state tapping time, as a share of your time on a middling sentence
  sigmaMet: 0.4, // spread of that tapping
  // Off the text, a time is one of three kinds, with these weights: steady tapping (Met), a stall far longer than
  // the chunk needs (Stall), or a flick past it in well under a second (Flick).
  wMet: 0.7,
  wStall: 0.15,
  wFlick: 0.15,
  stallShift: 1.0, // a stall: this much (in log seconds) above the expected time
  stallSigma: 0.8,
  flickCenter: Math.log(0.3), // a flick: about 0.3 seconds, whatever the chunk holds
  flickSigma: 0.6,
  // On the text, a share of times is allowed to be odd (a reread, a hard word) without counting as off.
  onOutlier: 0.06,
  onOutlierShift: 0.2,
  onOutlierSigma: 0.9,
  flagAt: 0.5, // filtered probability from which it may ask, if the sentence before was suspect too
  offAt: 0.5, // probability from which a chunk counts as off pace
  onsetAt: 0.3, // looking back for where an off-pace stretch began, weaker evidence is enough
  rewindMargin: 1, // and go one sentence further back: the first sentence of a stretch rarely shows
  pauseAbs: 45, // a chunk this long (s) is treated as a break, not as reading
  pauseRel: 6, // so is one over this many times its expected time (and over 12 s)
};

// Fixed numbers of the model, not offered as settings.
// A chunk is a pause only if it also took more than this many seconds: on a very short chunk, a few times the
// expected time can still be reading.
const PAUSE_MIN_SECONDS = 12;
// Timed chunks needed before the spread is measured rather than assumed.
const MIN_FOR_SPREAD = 3;
// Turns a median absolute deviation into a standard deviation, for normally spread times.
const MAD_TO_SIGMA = 1.4826;
// Timed chunks within the window needed before the local pace replaces the pace over the whole text.
const MIN_LOCAL = 9;
// The least an emission density may be, so that one wild time cannot make either state impossible.
const DENSITY_FLOOR = 1e-12;
// The furthest back, in chunks, a rewind looks for where a stretch began.
const MAX_REWIND = 12;
// A stretch of a single chunk counts only from this probability of "off" on.
const LONE_RUN_SURE = 0.8;

export {
  DEFAULTS,
  PAUSE_MIN_SECONDS,
  MIN_FOR_SPREAD,
  MAD_TO_SIGMA,
  MIN_LOCAL,
  DENSITY_FLOOR,
  MAX_REWIND,
  LONE_RUN_SURE,
};
