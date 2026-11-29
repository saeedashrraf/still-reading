// Checks the click: the tone (with a stand-in for the browser's audio), when it is counted, and the shared tones.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const R = require('./load.js').reader('sound');

/** A stand-in AudioContext that records the tones started. */
function fakeAudio(log) {
  return class {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 10;
      this.destination = {};
      log.made = (log.made || 0) + 1;
    }
    resume() {
      this.state = 'running';
      log.resumed = (log.resumed || 0) + 1;
    }
    createOscillator() {
      const o = { frequency: {}, connect() {}, start: (t) => (o.at = t), stop: (t) => log.tones.push([o, t]) };
      return o;
    }
    createGain() {
      const ramps = [];
      return {
        ramps,
        connect() {},
        gain: {
          setValueAtTime: (v, t) => ramps.push([v, t]),
          exponentialRampToValueAtTime: (v, t) => ramps.push([v, t]),
        },
      };
    }
  };
}

module.exports = () => {
  test('sound: a tone is a short sine, started after a delay; one audio context, resumed once', () => {
    const log = { tones: [] };
    global.window = { AudioContext: fakeAudio(log) };
    let tried = 0,
      played = 0;
    const blip = R.makeBlip({ isOn: () => true, onTry: () => tried++, onPlayed: () => played++ });
    blip(820, 0.07, 0.16);
    blip(1660, 0.09, 0.1, 0.07);
    assert.equal(log.made, 1);
    assert.equal(log.resumed, 1);
    assert.equal(log.tones.length, 2);
    const [osc, stop] = log.tones[1];
    assert.equal(osc.type, 'sine');
    assert.equal(osc.frequency.value, 1660);
    assert.equal(osc.at, 10.07);
    assert.equal(stop, 10.07 + 0.09 + 0.02);
    assert.deepEqual([tried, played], [2, 2]);
  });
  test('sound: off means nothing happens; without audio it is asked for but never played', () => {
    const log = { tones: [] };
    global.window = { AudioContext: fakeAudio(log) };
    let tried = 0,
      played = 0;
    R.makeBlip({ isOn: () => false, onTry: () => tried++, onPlayed: () => played++ })(820, 0.07, 0.16);
    assert.deepEqual([tried, played, log.tones.length], [0, 0, 0]);
    global.window = {};
    R.makeBlip({ isOn: () => true, onTry: () => tried++, onPlayed: () => played++ })(820, 0.07, 0.16);
    assert.deepEqual([tried, played], [1, 0]);
    delete global.window;
  });
  test('sound: the shared tones', () => {
    const calls = [];
    const S = R.commonSounds((...a) => calls.push(a));
    S.next();
    S.back();
    S.mark();
    S.ask();
    assert.deepEqual(calls, [
      [820, 0.07, 0.16],
      [560, 0.07, 0.12],
      [1250, 0.06, 0.12],
      [1660, 0.09, 0.1, 0.07],
      [660, 0.35, 0.12],
      [880, 0.45, 0.1, 0.12],
    ]);
  });
};
