/**
 * App-wide singletons for the generative layers. Constructing them does not
 * touch the AudioContext; that happens on first play.
 */
import { NoiseVoice } from './noise/noise-voice';
import { DEFAULT_NOISE_PARAMS } from './noise/design';
import { SoundscapePlayer } from './soundscape/engine';

let noise: NoiseVoice | null = null;
let soundscape: SoundscapePlayer | null = null;

export function getNoiseVoice() {
  noise ??= new NoiseVoice(DEFAULT_NOISE_PARAMS);
  return noise;
}

export function getSoundscapePlayer() {
  soundscape ??= new SoundscapePlayer();
  return soundscape;
}
