import { getAudioGraph, rampParam, resumeAudio } from './context';
import { loadBuffer } from './buffers';

/**
 * Per-sound anti-repetition settings.
 *
 * - `swell`  slow volume rise and fall (the original Moodist feature)
 * - `drift`  max playback-rate deviation in percent. Pitch and speed move
 *            together like a slightly uneven tape, e.g. 1.5 = ±1.5 % (≈ ±26 cents)
 * - `gap`    max seconds of silence between repetitions. 0 = seamless loop
 * - `wander` how far the sound may drift across the stereo field (0..1)
 */
export interface Variation {
  drift: number;
  gap: number;
  swell: boolean;
  wander: number;
}

export const NO_VARIATION: Variation = {
  drift: 0,
  gap: 0,
  swell: false,
  wander: 0,
};

const SWELL_DEPTH = 0.3; // multiplier oscillates between 0.4 and 1, as before

const rand = (min: number, max: number) => min + Math.random() * (max - min);

interface Graph {
  envelope: GainNode; // play / pause fades
  lfo: OscillatorNode;
  lfoDepth: GainNode;
  panner: StereoPannerNode;
  swell: GainNode;
  volume: GainNode;
}

interface ActiveSource {
  gain: GainNode;
  source: AudioBufferSourceNode;
}

export class SampleVoice {
  private buffer: AudioBuffer | null = null;
  private graph: Graph | null = null;
  private sources = new Set<ActiveSource>();
  private loopSource: ActiveSource | null = null;

  private wanted = false;
  private running = false;
  private volumeValue = 0.5;
  private variation: Variation = { ...NO_VARIATION };
  private rate = 1;

  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private repTimer: ReturnType<typeof setTimeout> | null = null;
  private driftTimer: ReturnType<typeof setTimeout> | null = null;
  private wanderTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(
    private readonly src: string,
    private readonly onLoadingChange?: (loading: boolean) => void,
  ) {}

  /* ---------------------------------------------------------------- graph */

  private ensureGraph(): Graph {
    if (this.graph) return this.graph;

    const { ctx, input } = getAudioGraph();

    const volume = ctx.createGain();
    const envelope = ctx.createGain();
    const swell = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();

    envelope.gain.value = 0;
    volume.gain.value = this.volumeValue;
    swell.gain.value = 1;
    lfoDepth.gain.value = 0;

    // Each sound swells with a slightly different period so several swelling
    // sounds never lock into the same rhythm.
    lfo.frequency.value = 1 / rand(9, 14);
    lfo.connect(lfoDepth).connect(swell.gain);
    lfo.start();

    swell.connect(panner).connect(volume).connect(envelope).connect(input);

    this.graph = { envelope, lfo, lfoDepth, panner, swell, volume };
    this.applySwell();

    return this.graph;
  }

  /* ------------------------------------------------------------- controls */

  get isActive() {
    return this.wanted;
  }

  setVolume(volume: number) {
    this.volumeValue = volume;
    if (!this.graph) return;

    const { ctx } = getAudioGraph();
    rampParam(this.graph.volume.gain, volume, ctx, 0.04);
  }

  setVariation(next: Variation) {
    const previous = this.variation;
    this.variation = { ...next };

    if (!this.graph) return;

    if (previous.swell !== next.swell) this.applySwell();

    if (!this.running) return;

    const modeChanged = previous.gap > 0 !== next.gap > 0;

    if (modeChanged) {
      // Switch between seamless looping and spaced repetitions.
      this.restartSources();
    } else {
      if (previous.drift !== next.drift) this.restartDrift();
      if (previous.wander !== next.wander) this.restartWander();
    }
  }

  async play(fadeMs = 250) {
    if (this.disposed) return;

    this.wanted = true;
    this.clearStopTimer();
    void resumeAudio();

    if (!this.buffer) {
      this.onLoadingChange?.(true);

      try {
        this.buffer = await loadBuffer(this.src);
      } catch (error) {
        console.error(error);
        this.wanted = false;
        return;
      } finally {
        this.onLoadingChange?.(false);
      }

      if (!this.wanted || this.disposed) return;
    }

    const graph = this.ensureGraph();
    const { ctx } = getAudioGraph();

    if (!this.running) {
      this.running = true;
      this.startSources();
      this.restartDrift();
      this.restartWander();
    }

    const now = ctx.currentTime;
    const param = graph.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(1, now + Math.max(fadeMs, 10) / 1000);
  }

  pause(fadeMs = 250) {
    this.wanted = false;

    if (!this.graph || !this.running) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const param = this.graph.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(0, now + Math.max(fadeMs, 10) / 1000);

    this.clearStopTimer();
    this.stopTimer = setTimeout(() => {
      if (!this.wanted) this.stopSources();
    }, fadeMs + 60);
  }

  stop() {
    this.pause(20);
  }

  dispose() {
    this.disposed = true;
    this.wanted = false;
    this.clearStopTimer();
    this.stopSources();

    if (this.graph) {
      try {
        this.graph.lfo.stop();
      } catch {
        /* already stopped */
      }
      this.graph.envelope.disconnect();
      this.graph = null;
    }
  }

  /* -------------------------------------------------------------- sources */

  private startSources() {
    if (this.variation.gap > 0) {
      const { ctx } = getAudioGraph();
      this.scheduleRepetition(ctx.currentTime + 0.03);
    } else {
      this.startLoop();
    }
  }

  private restartSources() {
    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;

    // Fade out whatever is playing, then continue in the new mode.
    this.sources.forEach(({ gain, source }) => {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.4);
      try {
        source.stop(now + 0.45);
      } catch {
        /* not started */
      }
    });
    this.sources.clear();
    this.loopSource = null;
    this.clearRepTimer();
    this.startSources();
    this.restartDrift();
  }

  private createSource(rate: number) {
    const { ctx } = getAudioGraph();
    const graph = this.ensureGraph();

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();

    source.buffer = this.buffer;
    source.playbackRate.value = rate;
    source.connect(gain).connect(graph.swell);

    const entry: ActiveSource = { gain, source };
    this.sources.add(entry);

    source.onended = () => {
      this.sources.delete(entry);
      gain.disconnect();
    };

    return entry;
  }

  /** Seamless loop, starting at a random point so mixes never sound identical. */
  private startLoop() {
    if (!this.buffer) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const entry = this.createSource(this.rate);

    entry.source.loop = true;
    entry.gain.gain.setValueAtTime(0, now);
    entry.gain.gain.linearRampToValueAtTime(1, now + 0.15);
    entry.source.start(now, Math.random() * this.buffer.duration);

    this.loopSource = entry;
  }

  /**
   * Gap mode: play the sample once, then wait a random time before the next
   * repetition. Each repetition gets its own small pitch/speed offset when
   * drift is enabled, so short samples (birds, chimes, bubbles) never repeat
   * exactly.
   */
  private scheduleRepetition(startAt: number) {
    if (!this.buffer || !this.running) return;

    const { ctx } = getAudioGraph();
    const { drift, gap } = this.variation;

    const start = Math.max(startAt, ctx.currentTime + 0.02);
    const rate = drift > 0 ? 1 + rand(-drift, drift) / 100 : 1;
    const duration = this.buffer.duration / rate;
    const fade = Math.min(1, Math.max(0.02, duration * 0.04));

    const entry = this.createSource(rate);
    const param = entry.gain.gain;

    param.setValueAtTime(0, start);
    param.linearRampToValueAtTime(1, start + fade);
    param.setValueAtTime(1, start + duration - fade);
    param.linearRampToValueAtTime(0, start + duration);

    entry.source.start(start);
    entry.source.stop(start + duration + 0.01);

    const next = start + duration + rand(Math.min(0.5, gap), gap);
    const wait = Math.max(0, (next - ctx.currentTime - 1.5) * 1000);

    this.clearRepTimer();
    this.repTimer = setTimeout(() => this.scheduleRepetition(next), wait);
  }

  private stopSources() {
    this.running = false;
    this.clearRepTimer();
    this.clearDriftTimer();
    this.clearWanderTimer();

    this.sources.forEach(({ gain, source }) => {
      try {
        source.stop();
      } catch {
        /* not started yet */
      }
      gain.disconnect();
    });
    this.sources.clear();
    this.loopSource = null;
  }

  /* ----------------------------------------------------------- modulation */

  private applySwell() {
    if (!this.graph) return;

    const { ctx } = getAudioGraph();
    const on = this.variation.swell;

    rampParam(this.graph.swell.gain, on ? 1 - SWELL_DEPTH : 1, ctx, 0.6);
    rampParam(this.graph.lfoDepth.gain, on ? SWELL_DEPTH : 0, ctx, 0.6);
  }

  /** Slow random walk of the playback rate while looping. */
  private restartDrift() {
    this.clearDriftTimer();

    const step = () => {
      if (!this.running) return;

      const { ctx } = getAudioGraph();
      const amount = this.variation.drift / 100;
      const segment = rand(5, 11);
      const target = amount > 0 ? 1 + rand(-amount, amount) : 1;
      const loop = this.loopSource;

      this.rate = target;

      if (loop && this.variation.gap === 0) {
        const now = ctx.currentTime;
        const param = loop.source.playbackRate;

        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(target, now + segment);
      }

      if (amount > 0) {
        this.driftTimer = setTimeout(step, segment * 1000);
      }
    };

    step();
  }

  /** Slow random walk across the stereo field. */
  private restartWander() {
    this.clearWanderTimer();

    const step = () => {
      if (!this.graph || !this.running) return;

      const { ctx } = getAudioGraph();
      const width = Math.min(1, Math.max(0, this.variation.wander));
      const segment = rand(6, 14);
      const target = width > 0 ? rand(-width, width) : 0;
      const now = ctx.currentTime;
      const param = this.graph.panner.pan;

      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(target, now + (width > 0 ? segment : 1));

      if (width > 0) {
        this.wanderTimer = setTimeout(step, segment * 1000);
      }
    };

    step();
  }

  /* --------------------------------------------------------------- timers */

  private clearStopTimer() {
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = null;
  }

  private clearRepTimer() {
    if (this.repTimer) clearTimeout(this.repTimer);
    this.repTimer = null;
  }

  private clearDriftTimer() {
    if (this.driftTimer) clearTimeout(this.driftTimer);
    this.driftTimer = null;
  }

  private clearWanderTimer() {
    if (this.wanderTimer) clearTimeout(this.wanderTimer);
    this.wanderTimer = null;
  }
}
