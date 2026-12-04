import { getAudioGraph, rampParam, resumeAudio } from '../context';
import { getAssetPath } from '@/helpers/path';

import {
  designNoiseFilter,
  normalisationGain,
  type NoiseParams,
} from './design';

const loadedContexts = new WeakSet<BaseAudioContext>();
let loading: Promise<void> | null = null;

async function ensureWorklet(ctx: AudioContext) {
  if (loadedContexts.has(ctx)) return;

  if (!loading) {
    loading = ctx.audioWorklet
      .addModule(getAssetPath('/worklets/noise-processor.js'))
      .then(() => {
        loadedContexts.add(ctx);
      })
      .finally(() => {
        loading = null;
      });
  }

  await loading;
}

/** Whether a parameter change is big enough to warrant a crossfade. */
function isLargeChange(a: NoiseParams, b: NoiseParams) {
  const ratio = (x: number, y: number) => Math.max(x / y, y / x);

  return (
    Math.abs(a.slope - b.slope) > 1.5 ||
    Math.abs(a.grey - b.grey) > 0.3 ||
    ratio(a.lowCut, b.lowCut) > 1.6 ||
    ratio(a.highCut, b.highCut) > 1.6 ||
    a.tinnitusMode !== b.tinnitusMode ||
    ratio(a.tinnitusFrequency, b.tinnitusFrequency) > 1.4 ||
    Math.abs(a.tinnitusWidth - b.tinnitusWidth) > 0.6
  );
}

/**
 * The procedural noise layer: AudioWorklet → swell → volume → envelope → bus.
 */
export class NoiseVoice {
  private node: AudioWorkletNode | null = null;
  private envelope: GainNode | null = null;
  private volume: GainNode | null = null;
  private swell: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private lfoDepth: GainNode | null = null;

  private params: NoiseParams;
  private sentParams: NoiseParams | null = null;
  private volumeValue = 0.5;
  private swellOn = false;
  private wanted = false;
  private starting: Promise<void> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(params: NoiseParams) {
    this.params = { ...params };
  }

  private async build() {
    if (this.node) return;

    const { ctx, input } = getAudioGraph();
    await ensureWorklet(ctx);

    if (this.node) return;

    this.node = new AudioWorkletNode(ctx, 'moodist-noise', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });

    this.swell = ctx.createGain();
    this.volume = ctx.createGain();
    this.envelope = ctx.createGain();
    this.lfo = ctx.createOscillator();
    this.lfoDepth = ctx.createGain();

    this.envelope.gain.value = 0;
    this.volume.gain.value = this.volumeValue;
    this.lfo.frequency.value = 1 / 13;
    this.lfoDepth.gain.value = 0;
    this.lfo.connect(this.lfoDepth).connect(this.swell.gain);
    this.lfo.start();

    this.node
      .connect(this.swell)
      .connect(this.volume)
      .connect(this.envelope)
      .connect(input);

    this.applySwell();
    this.sendParams(true);
  }

  private sendParams(reset = false) {
    if (!this.node) return;

    const { ctx } = getAudioGraph();
    const sections = designNoiseFilter(this.params, ctx.sampleRate);
    const gain = normalisationGain(sections, ctx.sampleRate);
    const large =
      reset || !this.sentParams || isLargeChange(this.sentParams, this.params);

    this.node.port.postMessage({
      gain,
      reset: large,
      sections: sections.flat(),
      width: this.params.width,
    });

    this.sentParams = { ...this.params };
  }

  private applySwell() {
    if (!this.swell || !this.lfoDepth) return;

    const { ctx } = getAudioGraph();

    rampParam(this.swell.gain, this.swellOn ? 0.75 : 1, ctx, 0.6);
    rampParam(this.lfoDepth.gain, this.swellOn ? 0.25 : 0, ctx, 0.6);
  }

  setParams(params: NoiseParams) {
    this.params = { ...params };
    this.sendParams();
  }

  setVolume(volume: number) {
    this.volumeValue = volume;
    if (!this.volume) return;

    rampParam(this.volume.gain, volume, getAudioGraph().ctx, 0.04);
  }

  setSwell(on: boolean) {
    this.swellOn = on;
    this.applySwell();
  }

  async play(fadeMs = 600) {
    this.wanted = true;
    void resumeAudio();

    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = null;

    if (!this.node) {
      this.starting ??= this.build().finally(() => {
        this.starting = null;
      });

      try {
        await this.starting;
      } catch (error) {
        console.error('Noise generator failed to start', error);
        return;
      }
    }

    if (!this.wanted || !this.envelope) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const param = this.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(1, now + fadeMs / 1000);
  }

  pause(fadeMs = 400) {
    this.wanted = false;
    if (!this.envelope) return;

    const { ctx } = getAudioGraph();
    const now = ctx.currentTime;
    const param = this.envelope.gain;

    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(0, now + fadeMs / 1000);

    // Tear the worklet down when idle so it uses no CPU.
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (!this.wanted) this.teardown();
    }, fadeMs + 200);
  }

  private teardown() {
    try {
      this.lfo?.stop();
    } catch {
      /* already stopped */
    }

    this.node?.disconnect();
    this.envelope?.disconnect();
    this.node = null;
    this.envelope = null;
    this.volume = null;
    this.swell = null;
    this.lfo = null;
    this.lfoDepth = null;
    this.sentParams = null;
  }

  dispose() {
    this.wanted = false;
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.teardown();
  }
}
