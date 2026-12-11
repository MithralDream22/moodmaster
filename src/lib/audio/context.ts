/**
 * Shared Web Audio graph for every layer Moodmaster plays (samples, the noise
 * generator and generative soundscapes).
 *
 *   layer → layer bus → master gain (global volume) → fade gain (sleep timer)
 *         → soft limiter → destination
 *
 * Keeping everything on one AudioContext means the global volume, the sleep
 * timer fade and the limiter apply uniformly, and only one audio clock runs
 * (good for battery on mobile).
 */

import { useSettingsStore } from '@/stores/settings';
import { prefersLightEngine } from './performance';

let context: AudioContext | null = null;
let masterGain: GainNode | null = null;
let fadeGain: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let analyser: AnalyserNode | null = null;
let masterVolume = 1;

export interface AudioGraph {
  analyser: AnalyserNode;
  ctx: AudioContext;
  /** Connect every layer here. */
  input: GainNode;
}

export function isAudioSupported() {
  return (
    typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined'
  );
}

function buildGraph(ctx: AudioContext) {
  context = ctx;
  masterGain = ctx.createGain();
  masterGain.gain.value = masterVolume;
  fadeGain = ctx.createGain();
  limiter = ctx.createDynamicsCompressor();
  analyser = ctx.createAnalyser();

  // A gentle safety limiter: inaudible at normal levels, prevents clipping
  // when many layers are stacked at full volume.
  limiter.threshold.value = -4;
  limiter.knee.value = 4;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.3;

  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.85;

  masterGain.connect(fadeGain).connect(limiter).connect(ctx.destination);
  limiter.connect(analyser);
}

/**
 * Phones get a much larger audio buffer (and larger processing blocks where
 * the browser supports choosing them). By default Chrome on Android leaves
 * only a few milliseconds to fill each buffer, so any short CPU spike, such
 * as pulling down the notification shade, crackles. Ambient audio doesn't
 * mind the extra delay.
 */
export const PHONE_LATENCY = 0.2; // seconds
export const PHONE_RENDER_SIZE = 512; // frames

function contextOptions(): AudioContextOptions {
  if (prefersLightEngine(useSettingsStore.getState().audioQuality)) {
    return {
      latencyHint: PHONE_LATENCY,
      // Ignored by browsers that don't support it yet.
      renderSizeHint: PHONE_RENDER_SIZE,
    } as AudioContextOptions;
  }

  return { latencyHint: 'playback' };
}

/** What the browser actually granted, for the Settings diagnostics. */
export function audioDiagnostics() {
  if (!context) return null;

  const ctx = context as AudioContext & { renderQuantumSize?: number };

  return {
    baseLatencyMs: Math.round((ctx.baseLatency || 0) * 1000),
    outputLatencyMs: Math.round((ctx.outputLatency || 0) * 1000),
    renderQuantum: ctx.renderQuantumSize || 128,
    sampleRate: ctx.sampleRate,
  };
}

export function getAudioGraph(): AudioGraph {
  if (!context || !masterGain || !analyser) {
    buildGraph(new AudioContext(contextOptions()));

    if (window.navigator.audioSession) {
      window.navigator.audioSession.type = 'playback';
    }
  }

  return {
    analyser: analyser as AnalyserNode,
    ctx: context as AudioContext,
    input: masterGain as GainNode,
  };
}

/**
 * Benchmarks only: route the engine through an OfflineAudioContext so its
 * processing cost can be measured faster than real time.
 */
export function useContextForBenchmark(ctx: OfflineAudioContext) {
  buildGraph(ctx as unknown as AudioContext);
}

export function hasAudioGraph() {
  return context !== null;
}

export async function resumeAudio() {
  const { ctx } = getAudioGraph();

  if (ctx.state !== 'running') {
    try {
      await ctx.resume();
    } catch {
      // Autoplay policies may reject until the next user gesture.
    }
  }
}

export function setMasterVolume(volume: number) {
  masterVolume = Math.max(0, volume);
  if (!context || !masterGain) return;

  masterGain.gain.setTargetAtTime(
    Math.max(0, volume),
    context.currentTime,
    0.05,
  );
}

/**
 * Fade everything out over `duration` ms (used by the sleep timer).
 */
export function fadeOutAll(duration: number) {
  if (!context || !fadeGain) return;

  const now = context.currentTime;
  const param = fadeGain.gain;

  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(0, now + duration / 1000);
}

export function restoreFade() {
  if (!context || !fadeGain) return;

  const now = context.currentTime;

  fadeGain.gain.cancelScheduledValues(now);
  fadeGain.gain.setValueAtTime(fadeGain.gain.value, now);
  fadeGain.gain.linearRampToValueAtTime(1, now + 0.3);
}

/**
 * Smoothly set an AudioParam, cancelling anything scheduled after now.
 */
export function rampParam(
  param: AudioParam,
  value: number,
  ctx: BaseAudioContext,
  timeConstant = 0.05,
) {
  const now = ctx.currentTime;

  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.setTargetAtTime(value, now, timeConstant);
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  // Handy for inspecting levels from the dev console.
  (window as unknown as Record<string, unknown>).__moodistAudio = {
    getAudioGraph,
    useContextForBenchmark,
  };
}
