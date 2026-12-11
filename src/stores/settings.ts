import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import merge from 'deepmerge';

import type { AudioQuality } from '@/lib/audio/performance';

interface SettingsStore {
  alarmVolume: number;
  /** Soundscape engine quality: 'auto' picks light on phones */
  audioQuality: AudioQuality;
  setAudioQuality: (quality: AudioQuality) => void;
  globalVolume: number;
  setAlarmVolume: (volume: number) => void;
  setGlobalVolume: (volume: number) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    set => ({
      alarmVolume: 1,
      audioQuality: 'auto',
      globalVolume: 1,

      setAudioQuality(quality: AudioQuality) {
        set({ audioQuality: quality });
      },

      setAlarmVolume(volume: number) {
        set({ alarmVolume: volume });
      },

      setGlobalVolume(volume: number) {
        set({ globalVolume: volume });
      },
    }),
    {
      merge: (persisted, current) =>
        merge(current, persisted as Partial<SettingsStore>),
      name: 'moodist-settings',
      partialize: state => ({
        alarmVolume: state.alarmVolume,
        audioQuality: state.audioQuality,
        globalVolume: state.globalVolume,
      }),
      skipHydration: true,
      storage: createJSONStorage(() => localStorage),
      version: 0,
    },
  ),
);
