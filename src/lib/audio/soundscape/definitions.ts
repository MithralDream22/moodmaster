/**
 * Generative soundscape definitions — Moodmaster's take on Endel's
 * Focus / Relax / Sleep style adaptive soundscapes.
 *
 * Each soundscape is a recipe for the generative engine (engine.ts): a mode,
 * a chord-progression Markov table, and settings for the pad, bass/drone,
 * melodic tones, soft pulse, texture and space.
 */

export type ToneTimbre = 'glass' | 'bell' | 'keys' | 'bowl' | 'mallet';
export type TextureType = 'none' | 'air' | 'waves';
export type BeatStyle = 'off' | 'minimal' | 'arpeggio' | 'downtempo';

export const BEAT_STYLES: Array<{
  description: string;
  id: BeatStyle;
  label: string;
}> = [
  {
    description: 'Steady four-on-the-floor kick, offbeat hats, rolling bass',
    id: 'minimal',
    label: 'Minimal',
  },
  {
    description:
      'Constant sixteenth-note synth sequence with a slowly opening filter',
    id: 'arpeggio',
    label: 'Arpeggio',
  },
  {
    description: 'Half-time broken beat, swung hats, syncopated bass',
    id: 'downtempo',
    label: 'Downtempo',
  },
  { description: 'Just the drone and harmony', id: 'off', label: 'Off' },
];

export interface SoundscapeDefinition {
  bass: { level: number; mode: 'root' | 'drone' };
  /** Electronic drums, bass and synth sequence on a 16th-note grid */
  beats?: {
    bpm: number;
    defaultStyle: BeatStyle;
    level: number;
  };
  /** Seconds between chord changes [min, max] */
  chordDuration: [number, number];
  /** Scale degree (0-based) → weight. Markov-ish: never repeats the same chord twice */
  chords: Record<number, number>;
  colors: [string, string, string];
  delay: { feedback: number; mix: number; time: number };
  description: string;
  id: string;
  label: string;
  /** Mode intervals in semitones from the tonic */
  mode: Array<number>;
  pad: {
    /** Seconds */
    attack: number;
    /** Base low-pass cutoff in Hz */
    cutoff: number;
    level: number;
    /** Pad register as MIDI note range */
    range: [number, number];
    release: number;
    /** Add 9ths / 7ths for colour */
    extensions: boolean;
  };
  pulse: null | {
    bpm: number;
    level: number;
    /** Hits per 16 steps at default density [min, max] */
    hits: [number, number];
    range: [number, number];
    timbre: ToneTimbre;
  };
  reverb: { decay: number; mix: number };
  short: string;
  /** Gradually soften and slow down over this many minutes (sleep). */
  windDownMinutes: number | null;
  /** MIDI note choices for the tonic (one picked per session / time of day) */
  tonics: Array<number>;
  texture: { level: number; type: TextureType };
  tones: {
    level: number;
    /** Probability that a tone starts a short melodic phrase */
    phrase: number;
    /** Notes per minute at default density */
    rate: number;
    range: [number, number];
    timbre: ToneTimbre;
  };
}

const IONIAN = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];

export const SOUNDSCAPES: Array<SoundscapeDefinition> = [
  {
    bass: { level: 0.21, mode: 'root' },
    chordDuration: [12, 20],
    chords: { 0: 3, 1: 1.5, 3: 2.5, 4: 1, 5: 2 },
    colors: ['#f6c177', '#eb6f92', '#9ccfd8'],
    delay: { feedback: 0.32, mix: 0.18, time: 0.625 },
    description:
      'Bright and steady with a soft, regular pulse that helps you settle into work without pulling your attention.',
    id: 'focus',
    label: 'Focus',
    mode: LYDIAN,
    pad: {
      attack: 5,
      cutoff: 1500,
      extensions: true,
      level: 0.42,
      range: [55, 76],
      release: 7,
    },
    pulse: {
      bpm: 72,
      hits: [4, 6],
      level: 0.3,
      range: [67, 84],
      timbre: 'mallet',
    },
    reverb: { decay: 5, mix: 0.35 },
    short: 'Steady pulse, bright',
    texture: { level: 0.1, type: 'air' },
    tonics: [50, 51, 52, 53],
    tones: {
      level: 0.33,
      phrase: 0.35,
      rate: 4,
      range: [72, 91],
      timbre: 'glass',
    },
    windDownMinutes: null,
  },
  {
    bass: { level: 0.2, mode: 'drone' },
    beats: { bpm: 108, defaultStyle: 'minimal', level: 0.34 },
    chordDuration: [26, 42],
    chords: { 0: 4, 3: 2, 6: 1.5, 2: 1 },
    colors: ['#3e8fb0', '#1d2b4a', '#7de2d1'],
    delay: { feedback: 0.45, mix: 0.2, time: 0.9 },
    description:
      'Minimal electronic: a steady synth groove over a low drone and slowly shifting harmony. Pick a beat style and set the tempo.',
    id: 'deep-focus',
    label: 'Deep Focus',
    mode: DORIAN,
    pad: {
      attack: 9,
      cutoff: 950,
      extensions: false,
      level: 0.46,
      range: [50, 70],
      release: 11,
    },
    pulse: null,
    reverb: { decay: 7, mix: 0.45 },
    short: 'Synth beats, drone',
    texture: { level: 0.06, type: 'air' },
    tonics: [48, 49, 50],
    tones: {
      level: 0.24,
      phrase: 0.1,
      rate: 1.6,
      range: [69, 86],
      timbre: 'bell',
    },
    windDownMinutes: null,
  },
  {
    bass: { level: 0.2, mode: 'root' },
    chordDuration: [10, 16],
    chords: { 0: 3, 1: 2, 3: 2.5, 4: 1.5, 5: 2 },
    colors: ['#ea9a97', '#f6c177', '#c4a7e7'],
    delay: { feedback: 0.25, mix: 0.16, time: 0.5 },
    description:
      'Warm and light with soft electric-piano phrases, like a quiet room with someone playing gently in the corner.',
    id: 'study',
    label: 'Study',
    mode: MIXOLYDIAN,
    pad: {
      attack: 4,
      cutoff: 1300,
      extensions: true,
      level: 0.34,
      range: [55, 74],
      release: 6,
    },
    pulse: {
      bpm: 64,
      hits: [2, 4],
      level: 0.18,
      range: [60, 76],
      timbre: 'keys',
    },
    reverb: { decay: 4, mix: 0.3 },
    short: 'Soft keys, warm',
    texture: { level: 0, type: 'none' },
    tonics: [53, 55, 56, 57],
    tones: {
      level: 0.36,
      phrase: 0.5,
      rate: 6,
      range: [67, 86],
      timbre: 'keys',
    },
    windDownMinutes: null,
  },
  {
    bass: { level: 0.22, mode: 'root' },
    chordDuration: [16, 26],
    chords: { 0: 3, 2: 1, 3: 3, 5: 2, 4: 1 },
    colors: ['#9ccfd8', '#31748f', '#f6c177'],
    delay: { feedback: 0.35, mix: 0.2, time: 0.75 },
    description:
      'Slow, open harmonies, warm swells and the hush of distant waves to help you unwind.',
    id: 'relax',
    label: 'Relax',
    mode: IONIAN,
    pad: {
      attack: 7,
      cutoff: 1150,
      extensions: true,
      level: 0.46,
      range: [52, 74],
      release: 9,
    },
    pulse: null,
    reverb: { decay: 7, mix: 0.45 },
    short: 'Open swells, waves',
    texture: { level: 0.22, type: 'waves' },
    tonics: [48, 50, 51, 53],
    tones: {
      level: 0.3,
      phrase: 0.3,
      rate: 3,
      range: [69, 88],
      timbre: 'bell',
    },
    windDownMinutes: null,
  },
  {
    bass: { level: 0.27, mode: 'drone' },
    chordDuration: [40, 70],
    chords: { 0: 5, 3: 1.5, 6: 1 },
    colors: ['#c4a7e7', '#6e6a86', '#f6c177'],
    delay: { feedback: 0.4, mix: 0.12, time: 1.1 },
    description:
      'A grounded drone with resonant singing-bowl tones and long, spacious decay. Barely changes, by design.',
    id: 'meditate',
    label: 'Meditate',
    mode: DORIAN,
    pad: {
      attack: 10,
      cutoff: 800,
      extensions: false,
      level: 0.38,
      range: [48, 67],
      release: 12,
    },
    pulse: null,
    reverb: { decay: 9, mix: 0.5 },
    short: 'Drone, singing bowls',
    texture: { level: 0.08, type: 'air' },
    tonics: [45, 47, 48],
    tones: {
      level: 0.45,
      phrase: 0,
      rate: 1.3,
      range: [57, 76],
      timbre: 'bowl',
    },
    windDownMinutes: null,
  },
  {
    bass: { level: 0.26, mode: 'drone' },
    chordDuration: [30, 52],
    chords: { 0: 4, 3: 2, 5: 2, 6: 1 },
    colors: ['#232136', '#3e8fb0', '#6e6a86'],
    delay: { feedback: 0.4, mix: 0.14, time: 1.2 },
    description:
      'Dark, slow and soft. Gradually winds down over the first half hour: fewer notes, warmer tone, quieter.',
    id: 'sleep',
    label: 'Sleep',
    mode: AEOLIAN,
    pad: {
      attack: 10,
      cutoff: 650,
      extensions: false,
      level: 0.44,
      range: [45, 64],
      release: 13,
    },
    pulse: null,
    reverb: { decay: 8, mix: 0.5 },
    short: 'Dark, winds down',
    texture: { level: 0.2, type: 'waves' },
    tonics: [45, 46, 47],
    tones: {
      level: 0.2,
      phrase: 0.1,
      rate: 1,
      range: [60, 79],
      timbre: 'glass',
    },
    windDownMinutes: 30,
  },
];

export function getSoundscape(id: string | null | undefined) {
  return SOUNDSCAPES.find(soundscape => soundscape.id === id) ?? null;
}
