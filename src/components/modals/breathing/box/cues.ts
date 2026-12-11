/**
 * Breathing cues, synthesized on the fly. They go straight to the speakers,
 * not through the mix, so the master volume and sleep-timer fade don't
 * silence them.
 */

/*
 * Cues use their own low-latency context so ticks stay in time with the
 * animation even when the main mix runs with a large buffer (phones).
 */
let cueContext: AudioContext | null = null;

function output(volume: number) {
  cueContext ??= new AudioContext({ latencyHint: 'interactive' });
  const ctx = cueContext;
  if (ctx.state !== 'running') void ctx.resume();
  const gain = ctx.createGain();
  gain.gain.value = volume;
  gain.connect(ctx.destination);
  return { ctx, gain };
}

function partial(
  ctx: AudioContext,
  out: AudioNode,
  frequency: number,
  level: number,
  attack: number,
  decay: number,
  at: number,
) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();

  osc.frequency.value = frequency;
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(level, at + attack);
  env.gain.setTargetAtTime(0, at + attack, decay);

  osc.connect(env).connect(out);
  osc.start(at);
  osc.stop(at + attack + decay * 7);
}

/** A short woodblock-ish click. */
export function tick(volume: number, accent: boolean) {
  const { ctx, gain } = output(volume);
  const f = accent ? 1650 : 1100;
  const at = ctx.currentTime + 0.005;

  partial(ctx, gain, f, 0.5, 0.001, 0.012, at);
  partial(ctx, gain, f * 2.31, 0.2, 0.001, 0.012, at);
}

/** A soft sine beep. */
export function beep(volume: number, accent: boolean) {
  const { ctx, gain } = output(volume);
  const at = ctx.currentTime + 0.005;

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.frequency.value = accent ? 990 : 660;
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(0.35, at + 0.01);
  env.gain.setValueAtTime(0.35, at + 0.07);
  env.gain.linearRampToValueAtTime(0, at + 0.11);
  osc.connect(env).connect(gain);
  osc.start(at);
  osc.stop(at + 0.12);
}

/** A bell: rising for in, middle for hold, falling for out, low gong at the end. */
export function chime(volume: number, kind: 'in' | 'hold' | 'out' | 'end') {
  const { ctx, gain } = output(volume);
  const f = { end: 392, hold: 659, in: 784, out: 523 }[kind];
  const len = kind === 'end' ? 3.5 : 1.4;
  const at = ctx.currentTime + 0.005;

  const ratios = [1, 2, 2.76, 5.4];
  const amps = [1, 0.45, 0.3, 0.12];
  const decays = [0.4, 0.25, 0.15, 0.07];

  ratios.forEach((ratio, i) => {
    partial(
      ctx,
      gain,
      f * ratio,
      (amps[i] / 1.87) * 0.7,
      0.003,
      (len * decays[i]) / 1.5,
      at,
    );
  });
}

export function speak(text: string, volume: number) {
  if (typeof speechSynthesis === 'undefined') return;

  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.95;
  utterance.volume = Math.min(1, volume * 1.2);
  speechSynthesis.speak(utterance);
}

export function vibrate(pattern: number | Array<number>) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate(pattern);
  }
}
