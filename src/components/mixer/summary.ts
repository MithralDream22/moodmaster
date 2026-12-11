import { useMemo } from 'react';

import { useSoundStore } from '@/stores/sound';
import { sounds as soundCatalog } from '@/data/sounds';
import { getSoundscape } from '@/lib/audio/soundscape/definitions';
import { NOISE_PRESETS, describeSlope } from '@/lib/audio/noise/design';

export function noiseLabel(preset: string, slope: number) {
  const known = NOISE_PRESETS.find(p => p.id === preset);
  return known
    ? `${known.label} noise`
    : `${describeSlope(slope)} noise (custom)`;
}

/** Short human summary of the current mix, e.g. "Focus, violet noise and 2 sounds". */
export function useMixSummary() {
  const soundscapeId = useSoundStore(state => state.soundscape.id);
  const noise = useSoundStore(state => state.noise);
  const sleepAid = useSoundStore(state => state.sleepAid.isSelected);
  const sounds = useSoundStore(state => state.sounds);

  return useMemo(() => {
    const parts: Array<string> = [];
    const soundscape = getSoundscape(soundscapeId);

    if (soundscape) parts.push(soundscape.label);
    if (noise.isSelected) {
      const label = noiseLabel(noise.preset, noise.params.slope);
      parts.push(parts.length ? label.toLowerCase() : label);
    }

    if (sleepAid) parts.push(parts.length ? 'sleep aid' : 'Sleep aid');

    const selected = soundCatalog.categories
      .flatMap(category => category.sounds)
      .filter(sound => sounds[sound.id]?.isSelected);

    if (selected.length === 1) parts.push(selected[0].label);
    else if (selected.length > 1) parts.push(`${selected.length} sounds`);

    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0];

    return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  }, [soundscapeId, noise, sleepAid, sounds]);
}
