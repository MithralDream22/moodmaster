/**
 * Small Web Audio synthesizers used by the generative soundscape engine.
 * Every scheduled source is registered through `track` so a soundscape can be
 * torn down instantly.
 */

import type { ToneTimbre } from './definitions';

export interface Synth {
  ctx: AudioContext;
  track: (node: AudioScheduledSourceNode) => void;
  waves: { soft: PeriodicWave; warm: PeriodicWave };
}

export const mtof = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export const rand = (min: number, max: number) =>
  min + Math.random() * (max - min);

/* ------------------------------------------------------------ wavetables */

const waveCache = new WeakMap<BaseAudioContext, Synth['waves']>();

export function getWaves(ctx: AudioContext): Synth['waves'] {
  const cached = waveCache.get(ctx);
  if (cached) return cached;

  const harmonics = 32;
  const real = new Float32Array(harmonics);
  const warm = new Float32Array(harmonics);
  const soft = new Float32Array(harmonics);

  for (let n = 1; n < harmonics; n++) {
    // Between a triangle and a saw: rich but never buzzy.
    warm[n] = 1 / n ** 1.65;
    soft[n] = n === 1 ? 1 : n === 2 ? 0.18 : n === 3 ? 0.06 : 0;
  }

  const waves = {
    soft: ctx.createPeriodicWave(real, soft),
    warm: ctx.createPeriodicWave(real, warm),
  };

  waveCache.set(ctx, waves);

  return waves;
}

/* ----------------------------------------------------------------- pads */

export interface Sustained {
  release: (at: number, duration: number) => void;
}

export function padVoice(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  options: { attack: number; cutoff: number; level: number; pan: number },
): Sustained {
  const { ctx, track, waves } = synth;
  const frequency = mtof(midi);

  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const panner = ctx.createStereoPanner();
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();

  // Gentle key tracking keeps high voices from getting too bright.
  const cutoff = options.cutoff * (1 + (midi - 60) / 60);

  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  filter.frequency.value = cutoff;

  lfo.frequency.value = rand(0.03, 0.09);
  lfoDepth.gain.value = cutoff * 0.35;
  lfo.connect(lfoDepth).connect(filter.frequency);

  panner.pan.value = options.pan;

  gain.gain.setValueAtTime(0, at);
  gain.gain.setTargetAtTime(options.level, at, options.attack / 3);

  const oscillators = [-1, 1].map(direction => {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(waves.warm);
    osc.frequency.value = frequency;
    osc.detune.value = direction * rand(4, 9);
    osc.connect(filter);
    return osc;
  });

  // A quiet sine an octave down gives the pad body.
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.frequency.value = frequency / 2;
  subGain.gain.value = 0.14;
  sub.connect(subGain).connect(filter);

  filter.connect(gain).connect(panner).connect(out);

  const sources = [...oscillators, sub, lfo];
  sources.forEach(source => {
    source.start(at);
    track(source);
  });

  return {
    release(releaseAt, duration) {
      gain.gain.setTargetAtTime(0, releaseAt, duration / 4);
      for (const source of sources) source.stop(releaseAt + duration * 1.6);
      sources[0].onended = () => panner.disconnect();
    },
  };
}

export function bassVoice(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  options: { attack: number; level: number },
): Sustained {
  const { ctx, track, waves } = synth;

  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.setPeriodicWave(waves.soft);
  osc.frequency.value = mtof(midi);
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  gain.gain.setValueAtTime(0, at);
  gain.gain.setTargetAtTime(options.level, at, options.attack / 3);

  osc.connect(filter).connect(gain).connect(out);
  osc.start(at);
  track(osc);

  return {
    release(releaseAt, duration) {
      gain.gain.setTargetAtTime(0, releaseAt, duration / 4);
      osc.stop(releaseAt + duration * 1.6);
      osc.onended = () => gain.disconnect();
    },
  };
}

/** Root + fifth drone with a slow, uneven breathing. */
export function drone(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  level: number,
): Sustained {
  const { ctx, track, waves } = synth;
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  filter.type = 'lowpass';
  filter.frequency.value = 520;

  gain.gain.setValueAtTime(0, at);
  gain.gain.setTargetAtTime(level, at, 3);

  const sources: Array<AudioScheduledSourceNode> = [];

  [
    [0, 1],
    [7, 0.45],
    [12, 0.25],
  ].forEach(([interval, amount]) => {
    const osc = ctx.createOscillator();
    const partGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();

    osc.setPeriodicWave(waves.soft);
    osc.frequency.value = mtof(midi + interval);
    osc.detune.value = rand(-3, 3);

    partGain.gain.value = amount * 0.8;
    lfo.frequency.value = rand(0.05, 0.12);
    lfoDepth.gain.value = amount * 0.2;
    lfo.connect(lfoDepth).connect(partGain.gain);

    osc.connect(partGain).connect(filter);
    sources.push(osc, lfo);
  });

  filter.connect(gain).connect(out);

  sources.forEach(source => {
    source.start(at);
    track(source);
  });

  return {
    release(releaseAt, duration) {
      gain.gain.setTargetAtTime(0, releaseAt, duration / 4);
      for (const source of sources) source.stop(releaseAt + duration * 1.6);
    },
  };
}

/* ---------------------------------------------------------------- tones */

interface FmPatch {
  attack: number;
  decay: number;
  index: number;
  modDecay: number;
  ratio: number;
}

const FM_PATCHES: Record<Exclude<ToneTimbre, 'bowl'>, FmPatch> = {
  bell: { attack: 0.004, decay: 6.5, index: 1.4, modDecay: 0.9, ratio: 3.5 },
  glass: { attack: 0.012, decay: 4.5, index: 0.7, modDecay: 1.4, ratio: 4 },
  keys: { attack: 0.004, decay: 3.2, index: 1.5, modDecay: 0.35, ratio: 1 },
  mallet: { attack: 0.002, decay: 0.9, index: 2.2, modDecay: 0.06, ratio: 4 },
};

function fmTone(
  synth: Synth,
  out: AudioNode,
  frequency: number,
  at: number,
  velocity: number,
  patch: FmPatch,
) {
  const { ctx, track } = synth;

  const carrier = ctx.createOscillator();
  const modulator = ctx.createOscillator();
  const modGain = ctx.createGain();
  const amp = ctx.createGain();

  carrier.frequency.value = frequency;
  modulator.frequency.value = frequency * patch.ratio;

  const peakIndex = frequency * patch.index * (0.6 + velocity * 0.4);
  modGain.gain.setValueAtTime(peakIndex, at);
  modGain.gain.setTargetAtTime(peakIndex * 0.06, at, patch.modDecay / 3);

  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(velocity, at + patch.attack);
  amp.gain.setTargetAtTime(0, at + patch.attack, patch.decay / 5);

  modulator.connect(modGain).connect(carrier.frequency);
  carrier.connect(amp).connect(out);

  const end = at + patch.attack + patch.decay * 1.2;

  [carrier, modulator].forEach(source => {
    source.start(at);
    source.stop(end);
    track(source);
  });

  carrier.onended = () => amp.disconnect();
}

/** Struck singing bowl: inharmonic partials, each slowly beating. */
function bowlTone(
  synth: Synth,
  out: AudioNode,
  frequency: number,
  at: number,
  velocity: number,
) {
  const { ctx, track } = synth;
  const amp = ctx.createGain();
  const decay = rand(10, 15);

  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(velocity, at + 0.06);
  amp.gain.setTargetAtTime(0, at + 0.06, decay / 5);
  amp.connect(out);

  const partials: Array<[number, number]> = [
    [1, 1],
    [2.76, 0.42],
    [5.4, 0.2],
    [8.93, 0.08],
  ];

  partials.forEach(([ratio, level], index) => {
    const beat = rand(0.6, 1.8);
    const partialGain = ctx.createGain();

    partialGain.gain.setValueAtTime(level, at);
    // Higher partials fade sooner.
    partialGain.gain.setTargetAtTime(0, at + 0.06, decay / (5 * (1 + index)));
    partialGain.connect(amp);

    [-0.5, 0.5].forEach(offset => {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency * ratio + offset * beat;
      osc.connect(partialGain);
      osc.start(at);
      osc.stop(at + decay * 1.3);
      track(osc);
    });
  });
}

export function playTone(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  timbre: ToneTimbre,
  velocity: number,
  pan: number,
) {
  const { ctx } = synth;
  const panner = ctx.createStereoPanner();

  panner.pan.value = pan;
  panner.connect(out);

  // Keep high notes from poking out.
  const weight = Math.max(0.35, 1 - Math.max(0, midi - 72) / 36);
  const v = velocity * weight;

  if (timbre === 'bowl') {
    bowlTone(synth, panner, mtof(midi), at, v);
  } else {
    fmTone(synth, panner, mtof(midi), at, v, FM_PATCHES[timbre]);
  }

  setTimeout(
    () => panner.disconnect(),
    Math.max(0, (at - ctx.currentTime + 20) * 1000),
  );
}

/* ----------------------------------------------------------- textures */

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** 12 s of stereo pink noise (Paul Kellet's filter), heavily filtered later. */
export function getNoiseBuffer(ctx: AudioContext) {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;

  const length = Math.floor(ctx.sampleRate * 12);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }

    // Crossfade the ends so the loop point is seamless.
    const fade = Math.floor(ctx.sampleRate * 0.5);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
  }

  noiseCache.set(ctx, buffer);

  return buffer;
}

const impulseCache = new Map<string, AudioBuffer>();

/** Procedural stereo reverb impulse that darkens as it decays. */
export function getImpulse(ctx: AudioContext, decay: number) {
  const key = `${ctx.sampleRate}:${decay}`;
  const cached = impulseCache.get(key);
  if (cached) return cached;

  const rate = ctx.sampleRate;
  const length = Math.floor(rate * decay);
  const preDelay = Math.floor(rate * 0.02);
  const buffer = ctx.createBuffer(2, length, rate);

  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let state = 0;

    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / (length - preDelay);
      const envelope = Math.exp(-6.9 * t) * (1 - t);
      const coefficient = 0.85 - 0.7 * t; // brighter early, darker tail

      state += coefficient * (Math.random() * 2 - 1 - state);
      data[i] = state * envelope;
    }
  }

  impulseCache.set(key, buffer);

  return buffer;
}
