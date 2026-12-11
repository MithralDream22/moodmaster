/**
 * Moodist noise generator (AudioWorklet).
 *
 * Generates independent white noise per channel and shapes it with a cascade
 * of biquad sections designed on the main thread (src/lib/audio/noise/design.ts).
 * The noise never loops, so there is no repetition to notice.
 *
 * Messages: { sections: number[] (5 per section), gain: number,
 *             width: number, reset?: boolean }
 *
 * Small changes (slider drags) update coefficients in place. Large changes
 * (`reset`, e.g. switching from brown to violet) crossfade from the old filter
 * bank to a fresh one, so the level can never jump.
 */

const CROSSFADE_SAMPLES = 4096; // ~85 ms

/** Indices of sections that actually do something (identity ones are skipped). */
function activeSections(coefficients) {
  const active = [];
  for (let i = 0; i < coefficients.length / 5; i++) {
    const k = i * 5;
    const identity =
      coefficients[k] === 1 &&
      coefficients[k + 1] === 0 &&
      coefficients[k + 2] === 0 &&
      coefficients[k + 3] === 0 &&
      coefficients[k + 4] === 0;
    if (!identity) active.push(i);
  }
  return Int32Array.from(active);
}

function createBank(sections, gain) {
  const count = sections.length / 5;
  const coefficients = Float64Array.from(sections);

  return {
    active: activeSections(coefficients),
    coefficients,
    count,
    gain,
    state: [new Float64Array(count * 2), new Float64Array(count * 2)],
    targetGain: gain,
  };
}

function runBank(bank, x, channel) {
  const c = bank.coefficients;
  const s = bank.state[channel];
  const active = bank.active;

  for (let n = 0; n < active.length; n++) {
    const i = active[n];
    const k = i * 5;
    const j = i * 2;
    // Transposed direct form II
    const y = c[k] * x + s[j];
    s[j] = c[k + 1] * x - c[k + 3] * y + s[j + 1];
    s[j + 1] = c[k + 2] * x - c[k + 4] * y;
    x = y;
  }

  return x * bank.gain;
}

class NoiseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.bank = null;
    this.previous = null;
    this.fade = 1;
    this.width = 0.8;
    this.targetWidth = 0.8;
    this.seeds = [
      (Math.random() * 0xffffffff) | 1,
      (Math.random() * 0xffffffff) | 1,
    ];

    this.port.onmessage = event => {
      const { gain, reset, sections, width } = event.data;

      if (typeof width === 'number') this.targetWidth = width;

      if (sections) {
        const sameShape = this.bank && this.bank.count === sections.length / 5;

        if (!this.bank || reset || !sameShape) {
          if (this.bank) {
            this.previous = this.bank;
            this.fade = 0;
          }
          this.bank = createBank(sections, gain ?? 0);
          if (!this.previous) this.fade = 1;
        } else {
          this.bank.coefficients = Float64Array.from(sections);
          this.bank.active = activeSections(this.bank.coefficients);
          if (typeof gain === 'number') this.bank.targetGain = gain;
        }
      } else if (this.bank && typeof gain === 'number') {
        this.bank.targetGain = gain;
      }
    };
  }

  white(channel) {
    // xorshift32 → uniform in [-1, 1)
    let x = this.seeds[channel] | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seeds[channel] = x;

    return (x >>> 0) / 2147483648 - 1;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    const left = output[0];
    const right = output[1];
    const frames = left.length;
    const bank = this.bank;

    if (!bank) {
      left.fill(0);
      if (right) right.fill(0);
      return true;
    }

    const previous = this.previous;
    const step = 1 / CROSSFADE_SAMPLES;

    for (let n = 0; n < frames; n++) {
      // Smooth gain and width changes (~20 ms) so nothing clicks.
      bank.gain += (bank.targetGain - bank.gain) * 0.0012;
      this.width += (this.targetWidth - this.width) * 0.0012;

      const wa = this.white(0);
      const wb = this.white(1);

      let a = runBank(bank, wa, 0);
      let b = runBank(bank, wb, 1);

      if (previous) {
        // Equal-power crossfade: the noise is uncorrelated between banks.
        const t = this.fade;
        const gIn = Math.sin(t * Math.PI * 0.5);
        const gOut = Math.cos(t * Math.PI * 0.5);

        a = a * gIn + runBank(previous, wa, 0) * gOut;
        b = b * gIn + runBank(previous, wb, 1) * gOut;

        this.fade = Math.min(1, this.fade + step);
      }

      // Mid/side width with power compensation for uncorrelated channels.
      const w = this.width;
      const mid = (a + b) * 0.5;
      const side = (a - b) * 0.5 * w;
      const comp = Math.sqrt(2 / (1 + w * w));

      if (right) {
        left[n] = (mid + side) * comp;
        right[n] = (mid - side) * comp;
      } else {
        left[n] = mid * Math.SQRT2;
      }
    }

    if (previous && this.fade >= 1) this.previous = null;

    return true;
  }
}

registerProcessor('moodist-noise', NoiseProcessor);
