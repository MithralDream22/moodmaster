/**
 * Generative soundscape engine.
 *
 * A soundscape never repeats: harmony walks a weighted chord table with
 * smooth voice-leading, melodic tones arrive as a Poisson process (sometimes
 * as short phrases), and an optional soft pulse plays evolving Euclidean
 * rhythms. Everything is synthesized live with Web Audio — no samples.
 *
 * Adaptation (in the spirit of Endel):
 * - Time of day: brighter, slightly busier and faster around midday; darker,
 *   sparser and slower at night.
 * - Wind-down: the Sleep soundscape gets quieter, darker and sparser over
 *   its first half hour.
 * - User controls: density and brightness.
 */

import { getAudioGraph, rampParam, resumeAudio } from '../context';
import {
  getSoundscape,
  type BeatStyle,
  type SoundscapeDefinition,
  type TextureType,
} from './definitions';
import { createFdnReverb, type Reverb } from './reverb';
import {
  bassVoice,
  clap,
  createFilter,
  drone,
  getImpulse,
  getNoiseBuffer,
  getWaves,
  hat,
  kick,
  padVoice,
  playTone,
  pluck,
  rand,
  type Sustained,
  type Synth,
  synthBass,
} from './instruments';

export interface SoundscapeSettings {
  /** 0..1, 0.5 = as designed */
  brightness: number;
  /** Follow the time of day */
  circadian: boolean;
  /** Beat style per soundscape id (soundscapes with beats only) */
  beat: Record<string, BeatStyle>;
  /** Tempo per soundscape id, overriding its default */
  bpm: Record<string, number>;
  /** 0..1, 0.5 = as designed */
  density: number;
}

export const DEFAULT_SOUNDSCAPE_SETTINGS: SoundscapeSettings = {
  beat: {},
  bpm: {},
  brightness: 0.5,
  circadian: true,
  density: 0.5,
};

export const TEMPO_RANGE: [number, number] = [56, 140];

interface BeatParts {
  bass: boolean;
  clap: boolean;
  hats: boolean;
  kick: boolean;
  synth: boolean;
}

export interface SoundscapeInfo {
  bpm: number | null;
  daylight: number;
  key: string;
  windDown: number | null;
}

const LOOKAHEAD = 2.5; // seconds scheduled ahead
const TICK = 250; // ms

const NOTE_NAMES = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
];

const MODE_NAMES: Record<string, string> = {
  '0,2,3,5,7,8,10': 'aeolian',
  '0,2,3,5,7,9,10': 'dorian',
  '0,2,4,5,7,9,10': 'mixolydian',
  '0,2,4,5,7,9,11': 'major',
  '0,2,4,6,7,9,11': 'lydian',
};

/** 0 at 1 am, 1 at 1 pm, smooth in between. */
export function daylightAt(date = new Date()) {
  const hour = date.getHours() + date.getMinutes() / 60;
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * (hour - 1)) / 24);
}

function weightedPick<T>(items: Array<[T, number]>): T {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0);
  let r = Math.random() * total;

  for (const [item, weight] of items) {
    r -= weight;
    if (r <= 0) return item;
  }

  return items[items.length - 1][0];
}

/** Evenly distribute `hits` across `steps` (Bjorklund / Euclidean rhythm). */
function euclid(hits: number, steps: number, rotation: number) {
  const pattern: Array<boolean> = [];

  for (let i = 0; i < steps; i++) {
    pattern.push(((i + rotation) * hits) % steps < hits);
  }

  return pattern;
}

/* ===================================================================== */

export class SoundscapeInstance {
  private readonly synth: Synth;
  private readonly output: GainNode;
  private readonly level: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly sum: GainNode;
  private readonly reverbSend: GainNode;
  private readonly delaySend: GainNode;
  private readonly buses: {
    bass: GainNode;
    beatBass: GainNode;
    drums: GainNode;
    pad: GainNode;
    pulse: GainNode;
    synth: GainNode;
    texture: GainNode;
    tones: GainNode;
  };
  /** Gains ducked by the kick for a gentle sidechain pump */
  private readonly ducks: Array<GainNode> = [];
  private delays: Array<DelayNode> = [];

  private nextBeat = 0;
  private beatStep = 0;
  private parts: BeatParts = {
    bass: true,
    clap: true,
    hats: true,
    kick: true,
    synth: true,
  };
  private ghostHats: Array<boolean> = [];
  private synthGate: Array<boolean> = [];
  private arpMode: 'up' | 'updown' | 'random' = 'up';
  private arpIndex = 0;
  private arpDirection = 1;
  private readonly sources = new Set<AudioScheduledSourceNode>();

  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;

  private tonic: number;
  private degree = 0;
  private voicing: Array<number> = [];
  private chordTones: Array<number> = [];
  private padVoices: Array<Sustained> = [];
  private bassVoiceRef: Sustained | null = null;

  private nextChord = 0;
  private nextTone = 0;
  private nextStep = 0;
  private nextWave = 0;
  private nextAir = 0;
  private step = 0;
  private pattern: Array<boolean> = [];
  private arpeggio = 0;
  private lastTone: number;

  private texture: {
    filter: BiquadFilterNode;
    gain: GainNode;
    type: TextureType;
  } | null = null;

  private stopped = false;
  private fdn: Reverb | null = null;
  private lastToneTarget = 0;
  private lastLevelTarget = 1;

  constructor(
    private readonly def: SoundscapeDefinition,
    private settings: SoundscapeSettings,
    destination: AudioNode,
    /** Phones: algorithmic reverb instead of convolution */
    light = false,
  ) {
    const { ctx } = getAudioGraph();

    this.synth = {
      ctx,
      light,
      track: node => {
        this.sources.add(node);
        node.addEventListener('ended', () => this.sources.delete(node));
      },
      waves: getWaves(ctx),
    };

    this.tonic = def.tonics[Math.floor(Math.random() * def.tonics.length)];
    this.lastTone = (def.tones.range[0] + def.tones.range[1]) / 2;

    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(destination);

    this.level = ctx.createGain();
    this.level.connect(this.output);

    this.tone = createFilter(ctx);
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.4;
    this.tone.frequency.value = this.toneCutoff();
    this.lastToneTarget = this.tone.frequency.value;
    this.tone.connect(this.level);

    this.sum = ctx.createGain();
    this.sum.connect(this.tone);

    // Space: convolution reverb + ping-pong delay
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1;
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = def.reverb.mix * 1.6;
    if (light) {
      this.fdn = createFdnReverb(ctx, def.reverb.decay);
      this.reverbSend.connect(this.fdn.input);
      this.fdn.output.connect(reverbReturn).connect(this.sum);
    } else {
      const reverb = ctx.createConvolver();
      reverb.buffer = getImpulse(ctx, def.reverb.decay);
      this.reverbSend.connect(reverb).connect(reverbReturn).connect(this.sum);
    }

    this.delaySend = ctx.createGain();
    this.createDelay(ctx, this.delaySend, this.sum, this.reverbSend);

    const bus = (
      dry: number,
      reverbAmount: number,
      delayAmount: number,
      duckable = false,
      bypassTone = false,
    ) => {
      const node = ctx.createGain();
      const dryGain = ctx.createGain();
      const reverbGain = ctx.createGain();
      const delayGain = ctx.createGain();

      dryGain.gain.value = dry;
      reverbGain.gain.value = reverbAmount;
      delayGain.gain.value = delayAmount;

      let out: AudioNode = node;

      if (duckable) {
        const duck = ctx.createGain();
        node.connect(duck);
        this.ducks.push(duck);
        out = duck;
      }

      // Drums skip the soundscape's tone filter so hats keep their air.
      out.connect(dryGain).connect(bypassTone ? this.level : this.sum);
      out.connect(reverbGain).connect(this.reverbSend);
      out.connect(delayGain).connect(this.delaySend);

      return node;
    };

    this.buses = {
      bass: bus(1, 0.1, 0, true),
      beatBass: bus(1, 0.04, 0),
      drums: bus(1, 0.1, 0, false, true),
      pad: bus(0.85, 0.55, 0, true),
      pulse: bus(0.8, 0.3, def.delay.mix * 1.2),
      synth: bus(0.7, 0.35, 0.45),
      texture: bus(1, 0.25, 0, true),
      tones: bus(0.65, 0.8, def.delay.mix * 2),
    };

    const beatLevel = def.beats?.level ?? 0;
    this.buses.drums.gain.value = beatLevel;
    this.buses.beatBass.gain.value = beatLevel * 0.6;
    this.buses.synth.gain.value = beatLevel * 0.75;

    this.buses.pad.gain.value = def.pad.level;
    this.buses.bass.gain.value = def.bass.level;
    this.buses.tones.gain.value = def.tones.level;
    this.buses.pulse.gain.value = def.pulse?.level ?? 0;
    this.buses.texture.gain.value = def.texture.level;
  }

  private createDelay(
    ctx: AudioContext,
    input: AudioNode,
    output: AudioNode,
    reverb: AudioNode,
  ) {
    const { feedback, time } = this.def.delay;
    const left = ctx.createDelay(4);
    const right = ctx.createDelay(4);
    const feedbackL = ctx.createGain();
    const feedbackR = ctx.createGain();
    const damp = createFilter(ctx);
    const merger = ctx.createChannelMerger(2);
    const wet = ctx.createGain();

    left.delayTime.value = time;
    right.delayTime.value = time;
    this.delays = [left, right];
    feedbackL.gain.value = feedback;
    feedbackR.gain.value = feedback;
    damp.type = 'lowpass';
    damp.frequency.value = 2800;
    wet.gain.value = 1;

    input.connect(damp).connect(left);
    left.connect(feedbackL).connect(right);
    right.connect(feedbackR).connect(left);

    left.connect(merger, 0, 0);
    right.connect(merger, 0, 1);
    merger.connect(wet);
    wet.connect(output);
    wet.connect(reverb);
  }

  /* ------------------------------------------------------- adaptation */

  private daylight() {
    return this.settings.circadian ? daylightAt() : 0.6;
  }

  /** 1 → 0 over the wind-down period, or null when not applicable. */
  windDown() {
    const minutes = this.def.windDownMinutes;
    if (!minutes || !this.startedAt) return null;

    const { ctx } = this.synth;
    const elapsed = (ctx.currentTime - this.startedAt) / 60;

    return Math.max(0, 1 - elapsed / minutes);
  }

  private densityFactor() {
    const user = 4 ** (this.settings.density * 2 - 1); // 0.25 … 4
    const circadian = 0.75 + 0.4 * this.daylight();
    const wind = this.windDown();

    return user * circadian * (wind === null ? 1 : 0.3 + 0.7 * wind);
  }

  private brightnessFactor() {
    const user = 2 ** ((this.settings.brightness - 0.5) * 2.4);
    const circadian = 0.72 + 0.42 * this.daylight();
    const wind = this.windDown();

    return user * circadian * (wind === null ? 1 : 0.55 + 0.45 * wind);
  }

  private tempoFactor() {
    return 0.94 + 0.08 * this.daylight();
  }

  private toneCutoff() {
    return Math.min(16000, Math.max(350, 6500 * this.brightnessFactor()));
  }

  /** Current tempo: the user's setting, else the default (pulse follows the day). */
  private tempo(): number | null {
    const override = this.settings.bpm?.[this.def.id];

    if (this.def.beats) return override ?? this.def.beats.bpm;
    if (this.def.pulse) {
      return override ?? this.def.pulse.bpm * this.tempoFactor();
    }

    return null;
  }

  bpm() {
    const tempo = this.tempo();
    return tempo === null ? null : Math.round(tempo);
  }

  beatStyle(): BeatStyle {
    if (!this.def.beats) return 'off';
    return this.settings.beat?.[this.def.id] ?? this.def.beats.defaultStyle;
  }

  info(): SoundscapeInfo {
    const mode = MODE_NAMES[this.def.mode.join(',')] ?? '';

    return {
      bpm: this.bpm(),
      daylight: this.daylight(),
      key: `${NOTE_NAMES[this.tonic % 12]} ${mode}`.trim(),
      windDown: this.windDown(),
    };
  }

  setSettings(settings: SoundscapeSettings) {
    this.settings = settings;
    this.applyModulation(0.8);
  }

  private applyModulation(timeConstant = 3) {
    const { ctx } = this.synth;

    // Only touch the parameters when the target actually moved, so they are
    // not kept under constant automation.
    const tone = this.toneCutoff();
    if (Math.abs(tone - this.lastToneTarget) > this.lastToneTarget * 0.01) {
      this.lastToneTarget = tone;
      rampParam(this.tone.frequency, tone, ctx, timeConstant);
    }

    const wind = this.windDown();
    if (wind !== null) {
      const level = 0.7 + 0.3 * wind;
      if (Math.abs(level - this.lastLevelTarget) > 0.005) {
        this.lastLevelTarget = level;
        rampParam(this.level.gain, level, ctx, timeConstant);
      }
    }
  }

  /* -------------------------------------------------------- lifecycle */

  start(fadeSeconds: number) {
    const { ctx } = this.synth;
    const at = ctx.currentTime + 0.05;

    this.startedAt = at;
    this.output.gain.setValueAtTime(0, at);
    this.output.gain.linearRampToValueAtTime(1, at + fadeSeconds);

    this.nextChord = at;
    this.nextTone = at + rand(4, 9);
    this.nextStep = at + 3;
    this.nextWave = at + 1;
    this.nextAir = at;
    this.nextBeat = at + 1;

    if (this.def.bass.mode === 'drone') {
      let root = this.tonic;
      while (root > 45) root -= 12;
      while (root < 33) root += 12;
      drone(this.synth, this.buses.bass, root, at, 0.38);
    }

    this.startTexture(at);
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK);
  }

  fadeOutAndStop(fadeSeconds: number) {
    if (this.stopped) return;

    const { ctx } = this.synth;
    const now = ctx.currentTime;

    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setValueAtTime(this.output.gain.value, now);
    this.output.gain.linearRampToValueAtTime(0, now + fadeSeconds);

    if (this.timer) clearInterval(this.timer);
    this.timer = null;

    setTimeout(() => this.destroy(), fadeSeconds * 1000 + 100);
  }

  destroy() {
    if (this.stopped) return;
    this.stopped = true;

    if (this.timer) clearInterval(this.timer);
    this.timer = null;

    this.sources.forEach(source => {
      try {
        source.stop();
      } catch {
        /* never started */
      }
    });
    this.sources.clear();
    this.fdn?.stop();
    this.output.disconnect();
  }

  /* -------------------------------------------------------- scheduler */

  /** Schedules everything due within the lookahead window. */
  tick() {
    if (this.stopped) return;

    const { ctx } = this.synth;
    const horizon = ctx.currentTime + LOOKAHEAD;

    this.applyModulation();

    // With beats on, harmony changes land on bar lines (see scheduleBeat).
    const quantised = this.beatStyle() !== 'off' && this.voicing.length > 0;

    while (!quantised && this.nextChord < horizon) {
      this.changeChord(this.nextChord);
      const [min, max] = this.def.chordDuration;
      const slow = 1.25 - 0.25 * this.daylight();
      this.nextChord += rand(min, max) * slow;
    }

    while (this.nextTone < horizon) {
      this.scheduleTones(this.nextTone);
      const rate = (this.def.tones.rate * this.densityFactor()) / 60;
      // Poisson arrivals, with a minimum spacing so tones never pile up.
      this.nextTone += Math.max(1.2, -Math.log(1 - Math.random()) / rate);
    }

    if (this.def.beats) {
      while (this.nextBeat < horizon) {
        const stepDuration = 60 / (this.tempo() ?? 100) / 4;
        this.scheduleBeat(this.nextBeat, stepDuration);
        this.nextBeat += stepDuration;
      }
    }

    if (this.def.pulse) {
      const stepDuration = 60 / (this.tempo() ?? 72) / 2;

      while (this.nextStep < horizon) {
        this.schedulePulse(this.nextStep);
        this.nextStep += stepDuration;
      }
    }

    this.tickTexture(horizon);
  }

  /* ------------------------------------------------------------ beats */

  /** Re-voice the groove every 8 bars so long sessions keep moving. */
  private arrange(style: BeatStyle, bar: number) {
    const density = Math.min(1.6, Math.max(0.35, this.densityFactor()));
    const rotation = Math.floor(rand(0, 16));

    this.parts = {
      bass: bar === 0 || Math.random() < 0.88,
      clap: style !== 'arpeggio' && Math.random() < 0.7,
      hats: bar === 0 || Math.random() < 0.6 + 0.25 * density,
      // An occasional 8-bar breakdown without the kick
      kick: bar === 0 || Math.random() > 0.12,
      synth: style === 'arpeggio' || Math.random() < 0.45 + 0.25 * density,
    };

    this.ghostHats = euclid(
      Math.max(1, Math.round(rand(3, 6) * density)),
      16,
      rotation,
    );

    const synthHits =
      style === 'arpeggio'
        ? Math.min(16, Math.round(rand(10, 14) * Math.min(1.15, density)))
        : Math.max(2, Math.round(rand(3, 5) * density));
    this.synthGate = euclid(synthHits, 16, Math.floor(rand(0, 16)));

    const modes = ['up', 'updown', 'random'] as const;
    this.arpMode = modes[Math.floor(Math.random() * modes.length)];
  }

  /** Chord tones spread across a register, for the sequence and bass. */
  private chordNotes(low: number, high: number) {
    const pcs = new Set(this.chordTones.map(t => (this.tonic + t) % 12));
    const notes: Array<number> = [];
    for (let m = low; m <= high; m++) if (pcs.has(m % 12)) notes.push(m);
    return notes;
  }

  private nextArpNote() {
    const notes = this.chordNotes(57, 81);
    if (!notes.length) return null;

    if (this.arpMode === 'random') {
      this.arpIndex = Math.floor(Math.random() * notes.length);
    } else if (this.arpMode === 'updown') {
      this.arpIndex += this.arpDirection;
      if (this.arpIndex >= notes.length - 1 || this.arpIndex <= 0) {
        this.arpDirection *= -1;
      }
    } else {
      this.arpIndex += 1;
    }

    this.arpIndex =
      ((this.arpIndex % notes.length) + notes.length) % notes.length;
    return notes[this.arpIndex];
  }

  private root(low: number) {
    let root = this.tonic + (this.chordTones[0] ?? 0);
    while (root >= low + 12) root -= 12;
    while (root < low) root += 12;
    return root;
  }

  private duck(at: number, velocity: number) {
    const depth = 1 - 0.42 * velocity;

    for (const gain of this.ducks) {
      gain.gain.setTargetAtTime(depth, at, 0.004);
      gain.gain.setTargetAtTime(1, at + 0.03, 0.09);
    }
  }

  private scheduleBeat(at: number, stepDuration: number) {
    const style = this.beatStyle();
    const step = this.beatStep % 16;
    const bar = Math.floor(this.beatStep / 16);
    this.beatStep++;

    if (step === 0) {
      // Harmony changes on the bar line when the groove is on.
      if (
        style !== 'off' &&
        (this.voicing.length === 0 || at >= this.nextChord - 0.01)
      ) {
        this.changeChord(at);
        const [min, max] = this.def.chordDuration;
        // Round chord lengths to whole bars.
        const barLength = stepDuration * 16;
        const bars = Math.max(2, Math.round(rand(min, max) / barLength));
        this.nextChord = at + bars * barLength;
      }

      if (bar % 8 === 0) this.arrange(style, bar);

      // Tempo-synced dotted-eighth delay while the groove plays.
      const delayTime =
        style === 'off' ? this.def.delay.time : stepDuration * 3;
      for (const delay of this.delays) {
        delay.delayTime.setTargetAtTime(Math.min(3.5, delayTime), at, 0.4);
      }
    }

    if (style === 'off') return;

    const p = this.parts;
    const swing =
      style === 'downtempo' && step % 2 === 1 ? stepDuration * 0.2 : 0;
    const t = at + swing;
    const bright = Math.sqrt(this.brightnessFactor());
    // Slow filter sweep over 32 bars
    const sweep =
      0.5 + 0.5 * Math.sin((2 * Math.PI * this.beatStep) / (16 * 32));
    const synthCutoff = (650 + 2600 * sweep) * bright;
    const bassCutoff = 320 * bright;
    const { beatBass, drums, synth } = this.buses;
    const s = this.synth;

    const playKick = (velocity: number) => {
      if (!p.kick) return;
      kick(s, drums, t, velocity);
      this.duck(t, velocity);
    };

    if (style === 'minimal') {
      if (step % 4 === 0) playKick(0.85);
      if (p.hats && step % 4 === 2)
        hat(s, drums, t, 0.34, step === 14 && bar % 2 === 1, 0.15);
      if (p.hats && this.ghostHats[step] && step % 4 !== 2) {
        hat(s, drums, t, 0.1, false, rand(-0.4, 0.4));
      }
      if (p.clap && (step === 4 || step === 12)) clap(s, drums, t, 0.32);
      if (p.bass && step % 4 === 2) {
        const root = this.root(36);
        const note = step === 14 && Math.random() < 0.3 ? root + 12 : root;
        synthBass(s, beatBass, note, t, stepDuration * 1.7, 0.5, bassCutoff);
      }
      if (p.synth && this.synthGate[step]) {
        const note = this.nextArpNote();
        if (note)
          pluck(s, synth, note, t, 0.32, synthCutoff, 0.2, rand(-0.5, 0.5));
      }
      return;
    }

    if (style === 'arpeggio') {
      if (step % 4 === 0) playKick(step % 8 === 0 ? 0.8 : 0.55);
      if (p.hats && step % 2 === 0)
        hat(s, drums, t, step % 4 === 2 ? 0.26 : 0.12, false, 0.2);
      if (p.bass && step % 8 === 0) {
        synthBass(
          s,
          beatBass,
          this.root(36),
          t,
          stepDuration * 7,
          0.42,
          bassCutoff * 0.8,
        );
      }
      if (p.synth && this.synthGate[step]) {
        const note = this.nextArpNote();
        if (note) {
          pluck(
            s,
            synth,
            note,
            t,
            step % 4 === 0 ? 0.36 : 0.26,
            synthCutoff,
            0.13,
            Math.sin(this.beatStep / 3) * 0.5,
          );
        }
      }
      return;
    }

    // Downtempo: half-time broken beat
    if (step === 0) playKick(0.9);
    if (step === 10) playKick(0.75);
    if (step === 7 && Math.random() < 0.45) playKick(0.45);
    if (p.clap && step === 8) clap(s, drums, t, 0.42);
    if (p.hats) {
      const accent = step % 4 === 2 ? 0.26 : step % 2 === 0 ? 0.16 : 0.09;
      if (step % 2 === 0 || this.ghostHats[step]) {
        hat(
          s,
          drums,
          t,
          accent,
          step === 14 && Math.random() < 0.4,
          rand(-0.3, 0.3),
        );
      }
    }
    if (p.bass) {
      const root = this.root(36);
      if (step === 0)
        synthBass(s, beatBass, root, t, stepDuration * 3, 0.5, bassCutoff);
      if (step === 3)
        synthBass(s, beatBass, root, t, stepDuration, 0.35, bassCutoff);
      if (step === 10)
        synthBass(s, beatBass, root + 7, t, stepDuration * 4, 0.42, bassCutoff);
    }
    if (p.synth && this.synthGate[step]) {
      const note = this.nextArpNote();
      if (note)
        pluck(s, synth, note, t, 0.3, synthCutoff * 0.8, 0.32, rand(-0.6, 0.6));
    }
  }

  /* ---------------------------------------------------------- harmony */

  private scaleTone(step: number) {
    const { mode } = this.def;
    const octave = Math.floor(step / mode.length);
    return (
      mode[((step % mode.length) + mode.length) % mode.length] + 12 * octave
    );
  }

  private buildChord(degree: number) {
    const tones = [0, 2, 4].map(step => this.scaleTone(degree + step));

    if (this.def.pad.extensions) {
      const r = Math.random();
      if (r < 0.45)
        tones.push(this.scaleTone(degree + 8)); // add 9
      else if (r < 0.75) tones.push(this.scaleTone(degree + 6)); // 7th
    }

    return tones;
  }

  /** Pick an octave for every chord tone, minimising movement. */
  private voice(tones: Array<number>) {
    const [low, high] = this.def.pad.range;
    const center = (low + high) / 2;
    const options = tones.map(interval => {
      const pc = (this.tonic + interval) % 12;
      const candidates: Array<number> = [];
      for (let m = low; m <= high; m++) if (m % 12 === pc) candidates.push(m);
      return candidates;
    });

    let best: Array<number> = [];
    let bestCost = Number.POSITIVE_INFINITY;

    const search = (index: number, chosen: Array<number>) => {
      if (index === options.length) {
        const sorted = [...chosen].sort((a, b) => a - b);
        let cost = 0;

        // Smooth voice-leading
        if (this.voicing.length) {
          sorted.forEach(note => {
            cost += Math.min(
              ...this.voicing.map(prev => Math.abs(prev - note)),
            );
          });
        } else {
          sorted.forEach(note => {
            cost += Math.abs(note - center) * 0.5;
          });
        }

        // Avoid muddy clusters: penalise seconds, especially down low
        for (let i = 1; i < sorted.length; i++) {
          const gap = sorted[i] - sorted[i - 1];
          if (gap <= 2) cost += sorted[i] < 60 ? 14 : 6;
          if (gap === 0) cost += 100;
        }

        // Keep the voicing from collapsing into a narrow band
        const span = sorted[sorted.length - 1] - sorted[0];
        if (span < 7) cost += 8;

        if (cost < bestCost) {
          bestCost = cost;
          best = sorted;
        }
        return;
      }

      for (const candidate of options[index]) {
        search(index + 1, [...chosen, candidate]);
      }
    };

    search(0, []);

    return best;
  }

  private changeChord(at: number) {
    const candidates = Object.entries(this.def.chords)
      .map(([degree, weight]) => [Number(degree), weight] as [number, number])
      .filter(
        ([degree]) => degree !== this.degree || this.voicing.length === 0,
      );

    this.degree = this.voicing.length === 0 ? 0 : weightedPick(candidates);
    this.chordTones = this.buildChord(this.degree);

    const voicing = this.voice(this.chordTones);
    const { attack, release } = this.def.pad;

    for (const voice of this.padVoices) voice.release(at, release);
    this.padVoices = voicing.map((midi, index) =>
      padVoice(this.synth, this.buses.pad, midi, at + index * rand(0.1, 0.6), {
        attack,
        cutoff: this.def.pad.cutoff * Math.sqrt(this.brightnessFactor()),
        level: (0.22 / Math.sqrt(voicing.length)) * rand(0.8, 1),
        pan: (index / Math.max(1, voicing.length - 1) - 0.5) * rand(0.6, 1.1),
      }),
    );
    this.voicing = voicing;

    if (this.def.bass.mode === 'root') {
      let root = this.tonic + this.chordTones[0];
      while (root > 47) root -= 12;
      while (root < 36) root += 12;

      this.bassVoiceRef?.release(at, release);
      this.bassVoiceRef = bassVoice(this.synth, this.buses.bass, root, at, {
        attack: attack * 0.8,
        level: 0.32,
      });
    }
  }

  /* ------------------------------------------------------------ tones */

  private toneCandidates(range: [number, number]) {
    const chordPcs = new Set(this.chordTones.map(t => (this.tonic + t) % 12));
    // Pentatonic-leaning colour notes: degrees 2, 3, 5, 6 of the mode
    const colourPcs = new Set(
      [1, 2, 4, 5].map(step => (this.tonic + this.scaleTone(step)) % 12),
    );
    const list: Array<[number, number]> = [];

    for (let m = range[0]; m <= range[1]; m++) {
      const pc = m % 12;
      if (chordPcs.has(pc)) list.push([m, 3]);
      else if (colourPcs.has(pc)) list.push([m, 1]);
    }

    return list;
  }

  private nextMelodic(range: [number, number], from: number, leap = 7) {
    const candidates = this.toneCandidates(range).map(
      ([m, weight]) =>
        [m, weight * Math.exp(-Math.abs(m - from) / leap)] as [number, number],
    );

    return candidates.length ? weightedPick(candidates) : from;
  }

  private scheduleTones(at: number) {
    const { phrase, range, timbre } = this.def.tones;
    const wind = this.windDown();
    // Sleep: drift lower as it winds down
    const shift = wind === null ? 0 : -Math.round((1 - wind) * 5);
    const shifted: [number, number] = [range[0] + shift, range[1] + shift];

    const count = Math.random() < phrase ? Math.floor(rand(2, 5)) : 1;
    let time = at;
    let note = this.nextMelodic(shifted, this.lastTone, 7);

    for (let i = 0; i < count; i++) {
      playTone(
        this.synth,
        this.buses.tones,
        note,
        time,
        timbre,
        rand(0.55, 0.9) * (i === 0 ? 1 : 0.85),
        rand(-0.65, 0.65),
      );

      this.lastTone = note;
      time += rand(0.35, 0.9) / this.tempoFactor();
      note = this.nextMelodic(shifted, note, 2.5);
    }
  }

  /* ------------------------------------------------------------ pulse */

  private schedulePulse(at: number) {
    const pulse = this.def.pulse;
    if (!pulse) return;

    if (this.step % 32 === 0 || this.pattern.length === 0) {
      if (this.pattern.length === 0 || Math.random() < 0.5) {
        const [min, max] = pulse.hits;
        const density = Math.min(1.6, this.densityFactor());
        const hits = Math.max(
          1,
          Math.min(8, Math.round(rand(min, max + 0.99) * density)),
        );
        this.pattern = euclid(hits, 16, Math.floor(rand(0, 16)));
      }
    }

    const index = this.step % 16;
    this.step++;

    if (!this.pattern[index]) return;

    const [low, high] = pulse.range;
    const tones = this.toneCandidates([low, high])
      .filter(([, weight]) => weight > 1)
      .map(([m]) => m);

    if (!tones.length) return;

    const accent = index === 0 || index === 8;
    this.arpeggio = accent ? 0 : this.arpeggio + 1;
    const note = tones[this.arpeggio % tones.length];

    playTone(
      this.synth,
      this.buses.pulse,
      note,
      at + rand(-0.008, 0.008),
      pulse.timbre,
      accent ? 0.85 : rand(0.45, 0.65),
      rand(-0.35, 0.35),
    );
  }

  /* ---------------------------------------------------------- texture */

  private startTexture(at: number) {
    const { type } = this.def.texture;
    if (type === 'none') return;

    const { ctx } = this.synth;
    const buffer = getNoiseBuffer(ctx);
    const source = ctx.createBufferSource();
    const filter = createFilter(ctx);
    const gain = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rand(0.92, 1.08);

    if (type === 'air') {
      // A soft, low "breath" rather than hiss: a narrower band kept below
      // ~1.5 kHz, then a fixed low-pass so nothing harsh gets through.
      filter.type = 'bandpass';
      filter.Q.value = 1.1;
      filter.frequency.value = 700;
      gain.gain.value = 0.7;
    } else {
      filter.type = 'lowpass';
      filter.Q.value = 0.3;
      filter.frequency.value = 300;
      gain.gain.value = 0.08;
    }

    if (type === 'air') {
      const soften = createFilter(ctx);
      soften.type = 'lowpass';
      soften.frequency.value = 2200;
      source
        .connect(filter)
        .connect(soften)
        .connect(gain)
        .connect(this.buses.texture);
    } else {
      source.connect(filter).connect(gain).connect(this.buses.texture);
    }
    source.start(at, Math.random() * buffer.duration);
    this.synth.track(source);

    this.texture = { filter, gain, type };
  }

  private tickTexture(horizon: number) {
    const texture = this.texture;
    if (!texture) return;

    if (texture.type === 'air') {
      while (this.nextAir < horizon) {
        const segment = rand(6, 12);
        // Tone may darken the air but never brightens it, and a brighter
        // setting makes it quieter so the instruments carry the change.
        const bright = this.brightnessFactor();
        const target = rand(380, 1400) * Math.min(1, Math.sqrt(bright));
        const level = rand(0.55, 0.9) / Math.max(1, bright);
        texture.filter.frequency.setTargetAtTime(
          target,
          this.nextAir,
          segment / 3,
        );
        texture.gain.gain.setTargetAtTime(level, this.nextAir, segment / 3);
        this.nextAir += segment;
      }
      return;
    }

    // Waves: slow swells of filtered noise
    while (this.nextWave < horizon) {
      const rise = rand(3, 5.5);
      const fall = rand(4.5, 7.5);
      const peak = rand(0.6, 1);
      const t = this.nextWave;
      const bright = Math.sqrt(this.brightnessFactor());

      texture.gain.gain.setTargetAtTime(peak, t, rise / 3);
      texture.gain.gain.setTargetAtTime(0.08, t + rise, fall / 3);
      texture.filter.frequency.setTargetAtTime(
        1400 * bright * peak,
        t,
        rise / 3,
      );
      texture.filter.frequency.setTargetAtTime(280, t + rise, fall / 3);

      this.nextWave += rise + fall + rand(0, 3);
    }
  }
}

/* ===================================================================== */

/**
 * Owns the active soundscape, its volume and play/pause envelope, and
 * crossfades between soundscapes.
 */
export class SoundscapePlayer {
  private instance: SoundscapeInstance | null = null;
  private volume: GainNode | null = null;
  private envelope: GainNode | null = null;
  private id: string | null = null;
  private settings: SoundscapeSettings = { ...DEFAULT_SOUNDSCAPE_SETTINGS };
  private volumeValue = 0.6;
  private light = false;
  private wanted = false;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  private ensureGraph() {
    if (this.volume && this.envelope) return;

    const { ctx, input } = getAudioGraph();

    this.volume = ctx.createGain();
    this.envelope = ctx.createGain();
    this.volume.gain.value = this.volumeValue;
    this.envelope.gain.value = 0;
    this.volume.connect(this.envelope).connect(input);
  }

  private spawn(fadeSeconds: number) {
    const def = getSoundscape(this.id);
    if (!def || !this.volume) return;

    this.instance?.fadeOutAndStop(fadeSeconds);
    this.instance = new SoundscapeInstance(
      def,
      this.settings,
      this.volume,
      this.light,
    );
    this.instance.start(fadeSeconds);
  }

  setSoundscape(id: string | null) {
    if (id === this.id) return;
    this.id = id;

    if (!this.wanted) return;

    if (!id) {
      this.instance?.fadeOutAndStop(3);
      this.instance = null;
      return;
    }

    // Crossfade to the new soundscape
    this.spawn(5);
  }

  setSettings(settings: SoundscapeSettings) {
    this.settings = { ...settings };
    this.instance?.setSettings(this.settings);
  }

  /** Switch between the full and the light (phone) engine. */
  setLight(light: boolean) {
    if (light === this.light) return;
    this.light = light;

    // Rebuild the running soundscape with a crossfade.
    if (this.wanted && this.instance && this.volume) this.spawn(3);
  }

  setVolume(volume: number) {
    this.volumeValue = volume;
    if (this.volume)
      rampParam(this.volume.gain, volume, getAudioGraph().ctx, 0.05);
  }

  info(): SoundscapeInfo | null {
    return this.instance?.info() ?? null;
  }

  play(fadeMs = 1500) {
    this.wanted = true;
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = null;

    this.ensureGraph();
    void resumeAudio();

    if (!this.instance && this.id) this.spawn(fadeMs / 1000);
    if (!this.envelope) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const param = this.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(1, now + fadeMs / 1000);
  }

  pause(fadeMs = 1200) {
    this.wanted = false;
    if (!this.envelope) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const param = this.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(0, now + fadeMs / 1000);

    // Stop generating entirely once silent: no CPU use while paused.
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (this.wanted) return;
      this.instance?.destroy();
      this.instance = null;
    }, fadeMs + 150);
  }

  dispose() {
    this.wanted = false;
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.instance?.destroy();
    this.instance = null;
    this.envelope?.disconnect();
    this.volume = null;
    this.envelope = null;
  }
}
