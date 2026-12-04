/**
 * Filter design for the procedural noise generator.
 *
 * White noise is shaped by a fixed-length cascade of biquad sections:
 *
 *   [spectral slope × 2 cascades] [low cut ×2] [high cut ×2] [grey ×3] [tinnitus]
 *
 * The section count never changes, so the AudioWorklet can swap coefficients
 * while running (slider drags stay click-free). Unused sections are identity.
 *
 * The spectral slope is built from alternating first-order poles and zeros,
 * spaced every half octave between SLOPE_LOW and SLOPE_HIGH. Placing each zero
 * a fraction `a` of the way to the next pole yields an average tilt of
 * −6·a dB/oct (or +6·a with zeros first), accurate to a fraction of a dB.
 * This gives exact noise colours: −6 brown, −3 pink, 0 white, +3 blue,
 * +6 violet, and anything in between or beyond.
 */

export type TinnitusMode = 'off' | 'notch' | 'boost';

export interface NoiseParams {
  /** Inverse equal-loudness shaping (grey noise), 0..1 */
  grey: number;
  /** Low-pass corner in Hz (always ≤ 19 kHz) */
  highCut: number;
  /** High-pass corner in Hz (always ≥ 18 Hz) */
  lowCut: number;
  /** Spectral tilt in dB/octave, −12..+12 */
  slope: number;
  /** Centre frequency for tinnitus notch/boost in Hz */
  tinnitusFrequency: number;
  tinnitusMode: TinnitusMode;
  /** Width of the notch/boost band in octaves */
  tinnitusWidth: number;
  /** Stereo decorrelation, 0 = mono, 1 = fully independent channels */
  width: number;
}

export type Biquad = [
  b0: number,
  b1: number,
  b2: number,
  a1: number,
  a2: number,
];

const IDENTITY: Biquad = [1, 0, 0, 0, 0];

const SLOPE_LOW = 12; // Hz
const SLOPE_HIGH = 18000; // Hz
const SLOPE_RATIO = Math.SQRT2; // half-octave spacing
const SLOPE_SECTIONS = Math.ceil(
  Math.log(SLOPE_HIGH / SLOPE_LOW) / Math.log(SLOPE_RATIO),
);

export const SECTION_COUNT = SLOPE_SECTIONS * 2 + 2 + 2 + 3 + 1;

export const MIN_LOW_CUT = 18; // Hz
export const MAX_HIGH_CUT = 19000; // Hz

const TINNITUS_NOTCH_DB = -24;
const TINNITUS_BOOST_DB = 8;

/* ------------------------------------------------------------ primitives */

function prewarp(frequency: number, sampleRate: number) {
  const f = Math.min(frequency, sampleRate * 0.49);
  return 2 * sampleRate * Math.tan((Math.PI * f) / sampleRate);
}

/** Bilinear first-order section (s + wz) / (s + wp), unity gain at DC ratio. */
function firstOrder(
  zeroHz: number,
  poleHz: number,
  sampleRate: number,
): Biquad {
  const k = 2 * sampleRate;
  const wz = prewarp(zeroHz, sampleRate);
  const wp = prewarp(poleHz, sampleRate);
  const norm = k + wp;

  // Normalise so the section has unity gain at high frequencies (s → ∞).
  // Then the cascade is anchored at the top and normalised later anyway.
  return [(k + wz) / norm, (wz - k) / norm, 0, (wp - k) / norm, 0];
}

/** RBJ audio-EQ cookbook biquads. */
function rbj(
  type: 'lowpass' | 'highpass' | 'peaking' | 'lowshelf' | 'highshelf',
  frequency: number,
  sampleRate: number,
  { gainDb = 0, octaves = 1, q = Math.SQRT1_2 } = {},
): Biquad {
  const w0 =
    (2 * Math.PI * Math.min(frequency, sampleRate * 0.49)) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const A = 10 ** (gainDb / 40);

  let b0: number;
  let b1: number;
  let b2: number;
  let a0: number;
  let a1: number;
  let a2: number;

  switch (type) {
    case 'lowpass': {
      const alpha = sin / (2 * q);
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
    case 'highpass': {
      const alpha = sin / (2 * q);
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
    case 'peaking': {
      const alpha = sin * Math.sinh(((Math.LN2 / 2) * octaves * w0) / sin);
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
      break;
    }
    case 'lowshelf':
    case 'highshelf': {
      const alpha = (sin / 2) * Math.sqrt(2); // shelf slope S = 1
      const sqA = 2 * Math.sqrt(A) * alpha;
      const sign = type === 'lowshelf' ? 1 : -1;
      b0 = A * (A + 1 - sign * (A - 1) * cos + sqA);
      b1 = sign * 2 * A * (A - 1 - sign * (A + 1) * cos);
      b2 = A * (A + 1 - sign * (A - 1) * cos - sqA);
      a0 = A + 1 + sign * (A - 1) * cos + sqA;
      a1 = -sign * 2 * (A - 1 + sign * (A + 1) * cos);
      a2 = A + 1 + sign * (A - 1) * cos - sqA;
      break;
    }
  }

  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/* --------------------------------------------------------------- slope */

function slopeCascade(slope: number, sampleRate: number): Array<Biquad> {
  const sections: Array<Biquad> = [];
  const a = Math.min(1, Math.abs(slope) / 6);

  for (let i = 0; i < SLOPE_SECTIONS; i++) {
    if (a < 1e-4) {
      sections.push(IDENTITY);
      continue;
    }

    const corner = SLOPE_LOW * SLOPE_RATIO ** i;
    const offset = corner * SLOPE_RATIO ** a;

    sections.push(
      slope < 0
        ? firstOrder(offset, corner, sampleRate) // pole first → falling
        : firstOrder(corner, offset, sampleRate), // zero first → rising
    );
  }

  return sections;
}

/* -------------------------------------------------------------- design */

export function designNoiseFilter(
  params: NoiseParams,
  sampleRate: number,
): Array<Biquad> {
  const slope = Math.max(-12, Math.min(12, params.slope));
  const half = slope / 2;

  // Two cascades of up to ±6 dB/oct each → ±12 dB/oct total.
  const first = Math.abs(slope) > 6 ? half : slope;
  const second = Math.abs(slope) > 6 ? half : 0;

  const sections: Array<Biquad> = [
    ...slopeCascade(first, sampleRate),
    ...slopeCascade(second, sampleRate),
  ];

  // 4th-order Butterworth high-pass / low-pass (24 dB/oct).
  const butterworthQ = [0.5412, 1.3066];

  // Always band-limit to the audible range: infrasound and ultrasound carry
  // no useful sound but eat headroom (brown and violet especially).
  const lowCut = Math.max(MIN_LOW_CUT, params.lowCut);
  const highCut = Math.min(MAX_HIGH_CUT, params.highCut, sampleRate * 0.45);

  for (const q of butterworthQ) {
    sections.push(rbj('highpass', lowCut, sampleRate, { q }));
  }
  for (const q of butterworthQ) {
    sections.push(rbj('lowpass', highCut, sampleRate, { q }));
  }

  // Grey noise: approximate inverse equal-loudness contour — lift the lows,
  // dip the ear's most sensitive region, lift the very top a little.
  const grey = Math.max(0, Math.min(1, params.grey));

  if (grey > 0) {
    sections.push(
      rbj('lowshelf', 220, sampleRate, { gainDb: 13 * grey }),
      rbj('peaking', 3400, sampleRate, { gainDb: -8 * grey, octaves: 2 }),
      rbj('highshelf', 11000, sampleRate, { gainDb: 4 * grey }),
    );
  } else {
    sections.push(IDENTITY, IDENTITY, IDENTITY);
  }

  if (params.tinnitusMode !== 'off') {
    sections.push(
      rbj('peaking', params.tinnitusFrequency, sampleRate, {
        gainDb:
          params.tinnitusMode === 'notch'
            ? TINNITUS_NOTCH_DB
            : TINNITUS_BOOST_DB,
        octaves: Math.max(0.2, params.tinnitusWidth),
      }),
    );
  } else {
    sections.push(IDENTITY);
  }

  return sections;
}

/* ----------------------------------------------------------- analysis */

export function magnitudeAt(
  sections: Array<Biquad>,
  frequency: number,
  sampleRate: number,
) {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);

  let magnitude = 1;

  for (const [b0, b1, b2, a1, a2] of sections) {
    const nr = b0 + b1 * c1 + b2 * c2;
    const ni = -(b1 * s1 + b2 * s2);
    const dr = 1 + a1 * c1 + a2 * c2;
    const di = -(a1 * s1 + a2 * s2);

    magnitude *= Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
  }

  return magnitude;
}

function aWeighting(f: number) {
  const f2 = f * f;
  const ra =
    (12194 ** 2 * f2 * f2) /
    ((f2 + 20.6 ** 2) *
      Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) *
      (f2 + 12194 ** 2));

  return ra * 10 ** (2 / 20);
}

const WHITE_VARIANCE = 1 / 3; // uniform noise in [-1, 1]
const TARGET_A_WEIGHTED_RMS = 0.09;
const MAX_RMS = 0.22;

/**
 * Gain that gives every noise colour roughly the same perceived loudness
 * (A-weighted RMS), capped so very bass-heavy settings cannot overload.
 */
export function normalisationGain(sections: Array<Biquad>, sampleRate: number) {
  const nyquist = sampleRate / 2;
  const bottom = 2;
  const top = nyquist * 0.999;
  const steps = 720;

  let weighted = 0;
  let total = 0;
  let previousF = bottom;
  let previousW = 0;
  let previousT = 0;

  for (let i = 0; i <= steps; i++) {
    const f = bottom * (top / bottom) ** (i / steps);
    const m2 = magnitudeAt(sections, f, sampleRate) ** 2;
    const w = f <= 20000 ? m2 * aWeighting(f) ** 2 : 0;

    if (i > 0) {
      const df = f - previousF;
      weighted += ((w + previousW) / 2) * df;
      total += ((m2 + previousT) / 2) * df;
    }

    previousF = f;
    previousW = w;
    previousT = m2;
  }

  // Power spectral density of white noise is spread evenly up to Nyquist.
  const density = WHITE_VARIANCE / nyquist;
  const weightedRms = Math.sqrt(weighted * density);
  const rms = Math.sqrt(total * density);

  if (weightedRms <= 0 || rms <= 0) return 0;

  return Math.min(TARGET_A_WEIGHTED_RMS / weightedRms, MAX_RMS / rms);
}

/* ------------------------------------------------------------- presets */

export interface NoisePreset {
  description: string;
  id: string;
  label: string;
  params: Partial<NoiseParams>;
  /** Swatch colour used in the UI */
  tint: string;
}

export const DEFAULT_NOISE_PARAMS: NoiseParams = {
  grey: 0,
  highCut: MAX_HIGH_CUT,
  lowCut: MIN_LOW_CUT,
  slope: 0,
  tinnitusFrequency: 6000,
  tinnitusMode: 'off',
  tinnitusWidth: 1,
  width: 0.8,
};

export const NOISE_PRESETS: Array<NoisePreset> = [
  {
    description: 'Deep, rumbling. −6 dB/oct',
    id: 'brown',
    label: 'Brown',
    params: { slope: -6 },
    tint: '#8a5a3c',
  },
  {
    description: 'Balanced and natural. −3 dB/oct',
    id: 'pink',
    label: 'Pink',
    params: { slope: -3 },
    tint: '#e59aa8',
  },
  {
    description: 'Perceptually flat across the hearing range',
    id: 'grey',
    label: 'Grey',
    params: { grey: 1, slope: 0 },
    tint: '#9a9aa2',
  },
  {
    description: 'Equal energy per Hz. Flat',
    id: 'white',
    label: 'White',
    params: { slope: 0 },
    tint: '#e8e8ea',
  },
  {
    description: 'Airy and bright. +3 dB/oct',
    id: 'blue',
    label: 'Blue',
    params: { slope: 3 },
    tint: '#5b8def',
  },
  {
    description: 'High-frequency hiss. +6 dB/oct',
    id: 'violet',
    label: 'Violet',
    params: { slope: 6 },
    tint: '#9b6cf0',
  },
  {
    description: 'Violet with the harsh top rolled off above 12 kHz',
    id: 'soft-violet',
    label: 'Soft violet',
    params: { highCut: 12000, slope: 6 },
    tint: '#b79af5',
  },
  {
    description: 'Violet energy focused in the 2–12 kHz band',
    id: 'violet-band',
    label: 'Violet band',
    params: { highCut: 12000, lowCut: 2000, slope: 4.5 },
    tint: '#7d5ad8',
  },
];

export function paramsForPreset(id: string): NoiseParams {
  const preset = NOISE_PRESETS.find(p => p.id === id);

  return {
    ...DEFAULT_NOISE_PARAMS,
    ...(preset?.params ?? {}),
  };
}

/**
 * Colour name for an arbitrary slope, used to label custom settings.
 */
export function describeSlope(slope: number) {
  if (slope <= -7.5) return 'Deep brown';
  if (slope <= -4.5) return 'Brown';
  if (slope <= -1.5) return 'Pink';
  if (slope < 1.5) return 'White';
  if (slope < 4.5) return 'Blue';
  if (slope < 7.5) return 'Violet';
  return 'Ultra violet';
}
