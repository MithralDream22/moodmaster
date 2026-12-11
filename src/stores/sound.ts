import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import merge from 'deepmerge';

import { sounds as soundCategories } from '@/data/sounds';
import { pickMany, random } from '@/helpers/random';
import {
  DEFAULT_NOISE_PARAMS,
  NOISE_PRESETS,
  type NoiseParams,
} from '@/lib/audio/noise/design';
import {
  DEFAULT_SOUNDSCAPE_SETTINGS,
  type SoundscapeSettings,
} from '@/lib/audio/soundscape/engine';

export type SoundValue = {
  /** Max playback-rate deviation in percent (0 = off) */
  drift: number;
  /** Max random silence between repetitions in seconds (0 = seamless loop) */
  gap: number;
  isFavorite: boolean;
  /** "Swell": slow volume rise and fall */
  isOscillating: boolean;
  isSelected: boolean;
  volume: number;
  /** Stereo wander width 0..1 (0 = off) */
  wander: number;
};

export type Variation = Pick<SoundValue, 'drift' | 'gap' | 'wander'> & {
  isOscillating: boolean;
};

export const VARIATION_DEFAULTS = {
  drift: 1.2,
  gap: 6,
  wander: 0.5,
};

export interface NoiseLayer {
  isSelected: boolean;
  params: NoiseParams;
  /** Preset id, or 'custom' once edited */
  preset: string;
  swell: boolean;
  volume: number;
}

export interface SoundscapeLayer {
  id: string | null;
  settings: SoundscapeSettings;
  volume: number;
}

export interface SleepAidLayer {
  isSelected: boolean;
  volume: number;
}

/** Generative layers saved alongside sample volumes in presets/share links. */
export interface Layers {
  sleepAid?: { volume: number } | null;
  noise?: Omit<NoiseLayer, 'isSelected'> | null;
  soundscape?: {
    id: string;
    settings: SoundscapeSettings;
    volume: number;
  } | null;
}

type SoundHistory = {
  isPlaying: boolean;
  noise: NoiseLayer;
  sleepAid: SleepAidLayer;
  soundscape: SoundscapeLayer;
  sounds: Record<string, SoundValue>;
};

interface SoundStore {
  getFavorites: () => Array<string>;
  getLayers: () => Layers;
  history: SoundHistory | null;
  isPlaying: boolean;
  lock: () => void;
  locked: boolean;
  noise: NoiseLayer;
  noSelected: () => boolean;
  override: (
    sounds: Record<string, number>,
    pushToHistory?: boolean,
    layers?: Layers,
  ) => void;
  pause: () => void;
  play: () => void;
  restoreHistory: () => void;
  select: (id: string) => void;
  selectedCount: () => number;
  setNoise: (noise: Partial<NoiseLayer>) => void;
  setSleepAid: (sleepAid: Partial<SleepAidLayer>) => void;
  sleepAid: SleepAidLayer;
  setNoiseParams: (params: Partial<NoiseParams>) => void;
  setNoisePreset: (id: string) => void;
  setSoundscape: (soundscape: Partial<SoundscapeLayer>) => void;
  setSoundscapeSettings: (settings: Partial<SoundscapeSettings>) => void;
  setVariation: (id: string, variation: Partial<Variation>) => void;
  setVolume: (id: string, volume: number) => void;
  shuffle: () => void;
  sounds: Record<string, SoundValue>;
  soundscape: SoundscapeLayer;
  toggleFavorite: (id: string) => void;
  toggleNoise: () => void;
  toggleOscillation: (id: string) => void;
  togglePlay: () => void;
  toggleSoundscape: (id: string) => void;
  unlock: () => void;
  unselect: (id: string) => void;
  unselectAll: (pushToHistory?: boolean) => void;
}

const DEFAULT_SOUND: Omit<SoundValue, 'isFavorite'> = {
  drift: 0,
  gap: 0,
  isOscillating: false,
  isSelected: false,
  volume: 0.5,
  wander: 0,
};

function createInitialSounds() {
  const initialSounds: Record<string, SoundValue> = {};

  soundCategories.categories.forEach(category => {
    category.sounds.forEach(sound => {
      initialSounds[sound.id] = { ...DEFAULT_SOUND, isFavorite: false };
    });
  });

  return initialSounds;
}

export const DEFAULT_NOISE: NoiseLayer = {
  isSelected: false,
  params: {
    ...DEFAULT_NOISE_PARAMS,
    ...NOISE_PRESETS.find(p => p.id === 'pink')?.params,
  },
  preset: 'pink',
  swell: false,
  volume: 0.5,
};

export const DEFAULT_SLEEP_AID: SleepAidLayer = {
  isSelected: false,
  volume: 0.6,
};

export const DEFAULT_SOUNDSCAPE: SoundscapeLayer = {
  id: null,
  settings: { ...DEFAULT_SOUNDSCAPE_SETTINGS },
  volume: 0.7,
};

/**
 * The recorded white/pink/brown noise loops were replaced by the noise
 * generator. Old presets, share links and saved mixes that used them get the
 * matching generator colour instead.
 */
const LEGACY_NOISE: Record<string, string> = {
  'brown-noise': 'brown',
  'pink-noise': 'pink',
  'white-noise': 'white',
};

export function legacyNoiseLayer(
  sounds: Record<string, number>,
): Layers['noise'] {
  const id = Object.keys(LEGACY_NOISE).find(key => key in sounds);
  if (!id) return null;

  const preset = LEGACY_NOISE[id];

  return {
    params: {
      ...DEFAULT_NOISE_PARAMS,
      ...NOISE_PRESETS.find(p => p.id === preset)?.params,
    },
    preset,
    swell: false,
    volume: sounds[id],
  };
}

/**
 * Deselect a sound and reset its volume. Favourite status and variation
 * settings (swell, drift, gaps, wander) stick to the sound, so a sound you
 * tuned once behaves the same way next time.
 */
function resetSound(sound: SoundValue): SoundValue {
  return { ...DEFAULT_SOUND, ...sound, isSelected: false, volume: 0.5 };
}

export const useSoundStore = create<SoundStore>()(
  persist(
    (set, get) => ({
      getFavorites() {
        const { sounds } = get();
        const ids = Object.keys(sounds);
        const favorites = ids.filter(id => sounds[id].isFavorite);

        return favorites;
      },

      getLayers() {
        const { noise, sleepAid, soundscape } = get();

        return {
          sleepAid: sleepAid.isSelected ? { volume: sleepAid.volume } : null,
          noise: noise.isSelected
            ? {
                params: noise.params,
                preset: noise.preset,
                swell: noise.swell,
                volume: noise.volume,
              }
            : null,
          soundscape: soundscape.id
            ? {
                id: soundscape.id,
                settings: soundscape.settings,
                volume: soundscape.volume,
              }
            : null,
        };
      },

      history: null,
      isPlaying: false,

      lock() {
        set({ locked: true });
      },

      locked: false,

      noise: DEFAULT_NOISE,

      noSelected() {
        const { noise, sleepAid, sounds, soundscape } = get();
        const keys = Object.keys(sounds);

        return (
          keys.every(key => !sounds[key].isSelected) &&
          !noise.isSelected &&
          !sleepAid.isSelected &&
          !soundscape.id
        );
      },

      override(newSounds, pushToHistory = false, givenLayers = {}) {
        const previous = get();
        const layers: Layers = givenLayers.noise
          ? givenLayers
          : { ...givenLayers, noise: legacyNoiseLayer(newSounds) };
        const sounds = Object.fromEntries(
          Object.entries(previous.sounds).map(([id, sound]) => [
            id,
            {
              ...resetSound(sound),
              isSelected: id in newSounds,
              volume: id in newSounds ? newSounds[id] : 0.5,
            },
          ]),
        );

        const noise: NoiseLayer = layers.noise
          ? {
              ...previous.noise,
              ...layers.noise,
              isSelected: true,
              params: { ...DEFAULT_NOISE_PARAMS, ...layers.noise.params },
            }
          : { ...previous.noise, isSelected: false };

        const soundscape: SoundscapeLayer = layers.soundscape
          ? {
              id: layers.soundscape.id,
              settings: {
                ...DEFAULT_SOUNDSCAPE_SETTINGS,
                ...layers.soundscape.settings,
              },
              volume: layers.soundscape.volume,
            }
          : { ...previous.soundscape, id: null };

        const sleepAid: SleepAidLayer = layers.sleepAid
          ? { isSelected: true, volume: layers.sleepAid.volume }
          : { ...previous.sleepAid, isSelected: false };

        set({
          history:
            pushToHistory && !previous.noSelected()
              ? {
                  isPlaying: previous.isPlaying,
                  noise: previous.noise,
                  sleepAid: previous.sleepAid,
                  soundscape: previous.soundscape,
                  sounds: previous.sounds,
                }
              : null,
          noise,
          sleepAid,
          sounds,
          soundscape,
        });
      },

      pause() {
        set({ isPlaying: false });
      },

      play() {
        set({ isPlaying: true });
      },

      restoreHistory() {
        const history = get().history;

        if (!history) return;

        set({
          history: null,
          isPlaying: history.isPlaying,
          noise: history.noise,
          sleepAid: history.sleepAid ?? DEFAULT_SLEEP_AID,
          sounds: history.sounds,
          soundscape: history.soundscape,
        });
      },

      select(id) {
        set({
          history: null,
          sounds: {
            ...get().sounds,
            [id]: { ...get().sounds[id], isSelected: true },
          },
        });
      },

      selectedCount() {
        const { noise, sleepAid, sounds, soundscape } = get();

        return (
          Object.values(sounds).filter(sound => sound.isSelected).length +
          (noise.isSelected ? 1 : 0) +
          (sleepAid.isSelected ? 1 : 0) +
          (soundscape.id ? 1 : 0)
        );
      },

      setNoise(partial) {
        set({ history: null, noise: { ...get().noise, ...partial } });
      },

      setSleepAid(partial) {
        set({ history: null, sleepAid: { ...get().sleepAid, ...partial } });
      },

      setNoiseParams(params) {
        const noise = get().noise;
        // Only colour changes make it a custom colour; tinnitus tuning and
        // stereo width are personal settings layered on any colour.
        const changesColour = (
          ['slope', 'grey', 'lowCut', 'highCut'] as const
        ).some(key => key in params && params[key] !== noise.params[key]);

        set({
          noise: {
            ...noise,
            params: { ...noise.params, ...params },
            preset: changesColour ? 'custom' : noise.preset,
          },
        });
      },

      setNoisePreset(id) {
        const preset = NOISE_PRESETS.find(p => p.id === id);
        if (!preset) return;

        const noise = get().noise;
        const { params } = noise;

        set({
          history: null,
          noise: {
            ...noise,
            // Colour settings come from the preset; personal tinnitus tuning
            // and stereo width are kept.
            params: {
              ...DEFAULT_NOISE_PARAMS,
              tinnitusFrequency: params.tinnitusFrequency,
              tinnitusMode: params.tinnitusMode,
              tinnitusWidth: params.tinnitusWidth,
              width: params.width,
              ...preset.params,
            },
            preset: id,
          },
        });
      },

      setSoundscape(partial) {
        set({ soundscape: { ...get().soundscape, ...partial } });
      },

      setSoundscapeSettings(settings) {
        const soundscape = get().soundscape;

        set({
          soundscape: {
            ...soundscape,
            settings: { ...soundscape.settings, ...settings },
          },
        });
      },

      setVariation(id, variation) {
        const sounds = get().sounds;

        set({
          sounds: {
            ...sounds,
            [id]: { ...sounds[id], ...variation },
          },
        });
      },

      setVolume(id, volume) {
        set({
          sounds: {
            ...get().sounds,
            [id]: { ...get().sounds[id], volume },
          },
        });
      },

      shuffle() {
        const sounds = { ...get().sounds };
        const ids = Object.keys(sounds);

        ids.forEach(id => {
          sounds[id] = resetSound(sounds[id]);
        });

        const randomIDs = pickMany(ids, 4);

        randomIDs.forEach(id => {
          sounds[id] = {
            ...sounds[id],
            isSelected: true,
            volume: random(0.2, 1),
          };
        });

        set({
          history: null,
          isPlaying: true,
          noise: { ...get().noise, isSelected: false },
          sleepAid: { ...get().sleepAid, isSelected: false },
          sounds,
          soundscape: { ...get().soundscape, id: null },
        });
      },

      sleepAid: DEFAULT_SLEEP_AID,

      sounds: createInitialSounds(),

      soundscape: DEFAULT_SOUNDSCAPE,

      toggleFavorite(id) {
        const sounds = get().sounds;
        const sound = sounds[id];

        set({
          history: null,
          sounds: {
            ...sounds,
            [id]: { ...sound, isFavorite: !sound.isFavorite },
          },
        });
      },

      toggleNoise() {
        const noise = get().noise;

        set({
          history: null,
          noise: { ...noise, isSelected: !noise.isSelected },
        });
      },

      toggleOscillation(id) {
        const sounds = get().sounds;
        const sound = sounds[id];

        set({
          sounds: {
            ...sounds,
            [id]: { ...sound, isOscillating: !sound.isOscillating },
          },
        });
      },

      togglePlay() {
        set({ isPlaying: !get().isPlaying });
      },

      toggleSoundscape(id) {
        const soundscape = get().soundscape;

        set({
          history: null,
          soundscape: {
            ...soundscape,
            id: soundscape.id === id ? null : id,
          },
        });
      },

      unlock() {
        set({ locked: false });
      },

      unselect(id) {
        set({
          sounds: {
            ...get().sounds,
            [id]: resetSound(get().sounds[id]),
          },
        });
      },

      unselectAll(pushToHistory = false) {
        const noSelected = get().noSelected();

        if (noSelected) return;

        const { noise, sleepAid, sounds, soundscape } = get();

        if (pushToHistory) {
          const history = {
            isPlaying: get().isPlaying,
            noise: structuredClone(noise),
            sleepAid: structuredClone(sleepAid),
            soundscape: structuredClone(soundscape),
            sounds: structuredClone(sounds),
          };
          set({ history });
        }

        set({
          noise: { ...noise, isSelected: false },
          sleepAid: { ...sleepAid, isSelected: false },
          sounds: Object.fromEntries(
            Object.entries(sounds).map(([id, sound]) => [
              id,
              resetSound(sound),
            ]),
          ),
          soundscape: { ...soundscape, id: null },
        });
      },
    }),
    {
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SoundStore>;

        // A saved mix that used the old recorded noise gets the matching
        // generator colour instead.
        if (saved.sounds && !saved.noise?.isSelected) {
          const selected = Object.fromEntries(
            Object.entries(saved.sounds)
              .filter(([, sound]) => sound?.isSelected)
              .map(([id, sound]) => [id, sound.volume]),
          );
          const noise = legacyNoiseLayer(selected);
          if (noise) {
            saved.noise = { ...current.noise, ...noise, isSelected: true };
          }
        }

        // Drop sounds that no longer exist (e.g. the old recorded noise).
        if (saved.sounds) {
          saved.sounds = Object.fromEntries(
            Object.entries(saved.sounds).filter(([id]) => id in current.sounds),
          );
        }

        return merge(current, saved as SoundStore, {
          // Arrays (none today) are replaced, not concatenated.
          arrayMerge: (_, source) => source,
        });
      },
      name: 'moodist-sounds',
      partialize: state => ({
        noise: state.noise,
        sleepAid: state.sleepAid,
        sounds: state.sounds,
        soundscape: state.soundscape,
      }),
      skipHydration: true,
      storage: createJSONStorage(() => localStorage),
      version: 0,
    },
  ),
);
