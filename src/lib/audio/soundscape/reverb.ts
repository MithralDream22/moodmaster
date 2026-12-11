/**
 * A lightweight algorithmic reverb for phones: an 8-line feedback delay
 * network (Householder feedback matrix) with per-line damping and slow
 * delay modulation to avoid metallic ringing. It costs a small fraction of a
 * long ConvolverNode, which is what made soundscapes stutter on Android.
 */

export interface Reverb {
  input: AudioNode;
  output: AudioNode;
  /** Stop the modulation oscillators (call when tearing down). */
  stop: () => void;
}

// Mutually prime-ish delay lengths in ms, spread to avoid shared echoes.
const LINES_MS = [29.7, 37.1, 41.1, 43.7, 53.3, 59.9, 67.7, 73.1];

export function createFdnReverb(ctx: BaseAudioContext, decay: number): Reverb {
  const n = LINES_MS.length;

  const input = ctx.createGain();
  const output = ctx.createGain();
  const preDelay = ctx.createDelay(0.1);
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const householder = ctx.createGain();

  preDelay.delayTime.value = 0.02;
  householder.gain.value = -2 / n;
  output.gain.value = 0.3;

  input.connect(preDelay).connect(splitter);
  merger.connect(output);

  const oscillators: Array<OscillatorNode> = [];
  const delays: Array<DelayNode> = [];

  for (let i = 0; i < n; i++) {
    const seconds = LINES_MS[i] / 1000;
    const delay = ctx.createDelay(0.2);
    const feedback = ctx.createGain();

    // One-pole lowpass (no resonance, so the loop gain can never exceed 1):
    // high frequencies die away faster, like a real room.
    const pole = Math.exp((-2 * Math.PI * (5200 - i * 250)) / ctx.sampleRate);
    const damp = ctx.createIIRFilter([1 - pole], [1, -pole]);

    delay.delayTime.value = seconds;

    // Gain per pass so the tail falls 60 dB over `decay` seconds.
    feedback.gain.value = 10 ** ((-3 * seconds) / Math.max(0.3, decay));

    // Left input feeds even lines, right input feeds odd lines.
    splitter.connect(delay, i % 2);

    delay.connect(damp).connect(feedback);
    feedback.connect(delay); // the diagonal of the Householder matrix
    feedback.connect(householder); // ... minus 2/N of every line
    feedback.connect(merger, 0, i % 2);

    // Gentle, slow delay modulation on half the lines breaks up ringing.
    if (i % 2 === 0) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 0.07 + i * 0.013;
      depth.gain.value = 0.0006;
      lfo.connect(depth).connect(delay.delayTime);
      lfo.start();
      oscillators.push(lfo);
    }

    delays.push(delay);
  }

  for (const delay of delays) householder.connect(delay);

  return {
    input,
    output,
    stop() {
      for (const osc of oscillators) {
        try {
          osc.stop();
        } catch {
          /* already stopped */
        }
      }
    },
  };
}
