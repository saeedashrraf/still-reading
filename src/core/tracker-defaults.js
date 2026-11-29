// The tracker's settings: the numbers of its model of reading and of reading off the text (see tracker.js).
// Exported again by tracker.js, where the rest of the core and the programs take them from.

const DEFAULTS = {
  overhead: 0.35, // seconds per step spent tapping and finding the next sentence
  minRead: 0.15,
  priorMu: Math.log(60 / 240), // log seconds per standard word at 240 words a minute
  priorSigma: 0.28,
  priorN: 1, // weight of the prior pace, in steps
  priorSigmaN: 4,
  sigmaMin: 0.16,
  sigmaMax: 0.45,
  warmup: 6, // steps before it trusts its own picture of your pace
  window: 41, // steps used for the local pace (handles slow drift in speed)
  pOnOff: 0.06, // chance per step of leaving the text
  pOffOn: 0.25, // chance per step of coming back
  pOff0: 0.03,
  metronome: 0.6, // off-state tapping time, as a share of your time on a middling sentence
  sigmaMet: 0.4,
  wMet: 0.7,
  wStall: 0.15,
  wFlick: 0.15,
  stallShift: 1.0,
  stallSigma: 0.8,
  flickCenter: Math.log(0.3),
  flickSigma: 0.6,
  onOutlier: 0.06,
  onOutlierShift: 0.2,
  onOutlierSigma: 0.9,
  flagAt: 0.5, // filtered probability from which it may ask, if the sentence before was suspect too
  offAt: 0.5, // probability from which a step counts as off-rhythm
  onsetAt: 0.3, // looking back for where a lapse began, weaker evidence is enough
  rewindMargin: 1, // and go one sentence further back: the first sentence of a lapse rarely shows
  pauseAbs: 45, // a step this long (s) is treated as a break, not as reading
  pauseRel: 6,
};

export { DEFAULTS };
