import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Seconds for: breathe in, hold (full), breathe out, hold (empty). 0 skips a phase. */
export type Pattern = [number, number, number, number];

export type SecondSound = 'tick' | 'beep' | 'voice' | 'off';
export type PhaseCue = 'chime' | 'voice' | 'off';

export interface BreathingPreset {
  id: string;
  label: string;
  pattern: Pattern;
}

export const BREATHING_PRESETS: Array<BreathingPreset> = [
  { id: 'box', label: 'Box', pattern: [4, 4, 4, 4] },
  { id: 'long-box', label: 'Long box', pattern: [6, 6, 6, 6] },
  { id: '478', label: '4-7-8', pattern: [4, 7, 8, 0] },
  { id: 'coherent', label: 'Coherent', pattern: [5, 0, 5, 0] },
];

export interface BreathingSettings {
  count: 'up' | 'down';
  cue: PhaseCue;
  /** Get-ready countdown in seconds */
  lead: number;
  /** Session length in minutes, 0 = open-ended */
  minutes: number;
  pattern: Pattern;
  second: SecondSound;
  vibrate: boolean;
  /** Cue volume 0..1 */
  volume: number;
}

interface BreathingStore extends BreathingSettings {
  set: (settings: Partial<BreathingSettings>) => void;
}

export const DEFAULT_BREATHING: BreathingSettings = {
  count: 'up',
  cue: 'chime',
  lead: 3,
  minutes: 5,
  pattern: [4, 4, 4, 4],
  second: 'tick',
  vibrate: false,
  volume: 0.7,
};

export const useBreathingStore = create<BreathingStore>()(
  persist(
    set => ({
      ...DEFAULT_BREATHING,
      set(settings) {
        set(settings);
      },
    }),
    {
      name: 'moodist-breathing',
      partialize: ({ set: _, ...settings }) => settings,
      storage: createJSONStorage(() => localStorage),
      version: 0,
    },
  ),
);
