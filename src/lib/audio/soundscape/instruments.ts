/**
 * Small Web Audio synthesizers used by the generative soundscape engine.
 * Every scheduled source is registered through `track` so a soundscape can be
 * torn down instantly.
 */

import type { ToneTimbre } from './definitions';

export interface Synth {
  ctx: AudioContext;
  /** Phones: fewer oscillators and filters per note */
  light: boolean;
  track: (node: AudioScheduledSourceNode) => void;
  waves: { soft: PeriodicWave; warm: PeriodicWave };
}

/**
 * A biquad whose parameters update once per 128-sample block instead of
 * every sample. Sweeps and LFOs sound the same, but filters under automation
 * cost far less, which matters on phones.
 */
export function createFilter(ctx: BaseAudioContext) {
  const filter = ctx.createBiquadFilter();
  filter.frequency.automationRate = 'k-rate';
  filter.Q.automationRate = 'k-rate';
  filter.gain.automationRate = 'k-rate';
  filter.detune.automationRate = 'k-rate';
  return filter;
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
  const filter = createFilter(ctx);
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

  filter.connect(gain).connect(panner).connect(out);

  const sources: Array<AudioScheduledSourceNode> = [...oscillators, lfo];

  // A quiet sine an octave down gives the pad body (skipped on phones).
  if (!synth.light) {
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.frequency.value = frequency / 2;
    subGain.gain.value = 0.14;
    sub.connect(subGain).connect(filter);
    sources.push(sub);
  }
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
  const filter = createFilter(ctx);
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
  const filter = createFilter(ctx);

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

    (synth.light ? [0] : [-0.5, 0.5]).forEach(offset => {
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

/* ------------------------------------------------------- electronic kit */

const whiteCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function getWhiteNoise(ctx: AudioContext) {
  const cached = whiteCache.get(ctx);
  if (cached) return cached;

  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  whiteCache.set(ctx, buffer);
  return buffer;
}

function noiseBurst(synth: Synth, at: number, duration: number) {
  const source = synth.ctx.createBufferSource();
  const buffer = getWhiteNoise(synth.ctx);
  source.buffer = buffer;
  source.start(at, Math.random() * (buffer.duration - duration - 0.01));
  source.stop(at + duration + 0.01);
  synth.track(source);
  return source;
}

/** Soft, round kick: a sine swept down from ~110 Hz with a tiny click. */
export function kick(
  synth: Synth,
  out: AudioNode,
  at: number,
  velocity: number,
) {
  const { ctx, track } = synth;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.frequency.setValueAtTime(110, at);
  osc.frequency.exponentialRampToValueAtTime(44, at + 0.11);
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(velocity * 0.7, at + 0.003);
  amp.gain.setTargetAtTime(0, at + 0.02, 0.085);

  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(at + 0.6);
  track(osc);
  osc.onended = () => amp.disconnect();

  if (synth.light) return;

  const click = noiseBurst(synth, at, 0.008);
  const clickFilter = createFilter(ctx);
  const clickGain = ctx.createGain();
  clickFilter.type = 'highpass';
  clickFilter.frequency.value = 2500;
  clickGain.gain.value = velocity * 0.12;
  click.connect(clickFilter).connect(clickGain).connect(out);
}

/** Closed (short) or open (longer) hi-hat from filtered noise. */
export function hat(
  synth: Synth,
  out: AudioNode,
  at: number,
  velocity: number,
  open: boolean,
  pan: number,
) {
  const { ctx } = synth;
  const length = open ? 0.16 : 0.045;
  const source = noiseBurst(synth, at, length);
  const highpass = createFilter(ctx);
  const band = createFilter(ctx);
  const amp = ctx.createGain();
  const panner = ctx.createStereoPanner();

  highpass.type = 'highpass';
  highpass.frequency.value = 7000;
  // Gentle dip at the top instead of a boost: softer, less hissy hats.
  band.type = 'highshelf';
  band.frequency.value = 11000;
  band.gain.value = -6;
  panner.pan.value = pan;

  amp.gain.setValueAtTime(velocity * 1.15, at);
  amp.gain.setTargetAtTime(0, at + 0.002, length / 4);

  if (synth.light) {
    // One filter, no panning: much cheaper per hit.
    highpass.frequency.value = 8000;
    source.connect(highpass).connect(amp).connect(out);
    source.onended = () => amp.disconnect();
    return;
  }

  source
    .connect(highpass)
    .connect(band)
    .connect(amp)
    .connect(panner)
    .connect(out);
  source.onended = () => panner.disconnect();
}

/** Soft clap: three quick noise bursts and a short tail. */
export function clap(
  synth: Synth,
  out: AudioNode,
  at: number,
  velocity: number,
) {
  const { ctx } = synth;
  const filter = createFilter(ctx);
  const amp = ctx.createGain();

  filter.type = 'bandpass';
  filter.frequency.value = 1400;
  filter.Q.value = 0.9;
  filter.connect(amp).connect(out);
  amp.gain.value = velocity;

  [0, 0.011, 0.023].forEach((offset, i) => {
    const t = at + offset;
    const burst = noiseBurst(synth, t, i === 2 ? 0.22 : 0.012);
    const env = ctx.createGain();
    env.gain.setValueAtTime(1, t);
    env.gain.setTargetAtTime(0, t + 0.001, i === 2 ? 0.05 : 0.004);
    burst.connect(env).connect(filter);
  });

  setTimeout(
    () => amp.disconnect(),
    Math.max(0, (at - ctx.currentTime + 1) * 1000),
  );
}

/** Short filtered saw bass with a sine sub underneath. */
export function synthBass(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  length: number,
  velocity: number,
  cutoff: number,
) {
  const { ctx, track } = synth;
  const saw = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  const filter = createFilter(ctx);
  const amp = ctx.createGain();
  const f = mtof(midi);

  saw.type = 'sawtooth';
  saw.frequency.value = f;
  sub.frequency.value = f;
  subGain.gain.value = 0.8;

  filter.type = 'lowpass';
  filter.Q.value = 3;
  filter.frequency.setValueAtTime(cutoff * 2.5, at);
  filter.frequency.setTargetAtTime(cutoff * 0.6, at, length / 3);

  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(velocity, at + 0.006);
  amp.gain.setValueAtTime(velocity * 0.8, at + length * 0.7);
  amp.gain.linearRampToValueAtTime(0, at + length);

  saw.connect(filter);
  sub.connect(subGain).connect(filter);
  filter.connect(amp).connect(out);

  for (const source of [saw, sub]) {
    source.start(at);
    source.stop(at + length + 0.02);
    track(source);
  }

  saw.onended = () => amp.disconnect();
}

/** Resonant synth pluck for arpeggios and stabs. */
export function pluck(
  synth: Synth,
  out: AudioNode,
  midi: number,
  at: number,
  velocity: number,
  cutoff: number,
  decay: number,
  pan: number,
) {
  const { ctx, track } = synth;
  const filter = createFilter(ctx);
  const amp = ctx.createGain();
  const panner = ctx.createStereoPanner();
  const f = mtof(midi);

  filter.type = 'lowpass';
  filter.Q.value = 6;
  filter.frequency.setValueAtTime(Math.min(16000, cutoff * 3.5), at);
  filter.frequency.setTargetAtTime(cutoff, at, decay / 3);

  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(velocity, at + 0.004);
  amp.gain.setTargetAtTime(0, at + 0.004, decay / 2.5);

  panner.pan.value = pan;

  const oscillators = (synth.light ? [0] : [-7, 7]).map((detune, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? 'sawtooth' : 'square';
    osc.frequency.value = f;
    osc.detune.value = detune;
    osc.connect(filter);
    return osc;
  });

  filter.connect(amp).connect(panner).connect(out);

  for (const osc of oscillators) {
    osc.start(at);
    osc.stop(at + decay * 3 + 0.05);
    track(osc);
  }

  oscillators[0].onended = () => panner.disconnect();
}
