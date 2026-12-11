import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface SleepAidVideo {
  author: string;
  /** Seconds, learned the first time the video loads */
  duration?: number;
  id: string;
  title: string;
  /** Set when YouTube refuses to play it (removed, private, not embeddable) */
  unavailable?: boolean;
}

export const DEFAULT_SLEEP_AID_VIDEOS: Array<SleepAidVideo> = [
  {
    author: 'Niccyan',
    id: 'fDAnmujWlsM',
    title: 'The Art of War read by Joshua Graham',
  },
  {
    author: 'pannenkoek2012',
    id: 'vgDRSQnd8yw',
    title: 'Every Yoshi Glitch in Super Mario 64',
  },
];

interface SleepAidLibrary {
  addVideo: (video: SleepAidVideo) => boolean;
  /** User agreed to load content from YouTube */
  consent: boolean;
  removeVideo: (id: string) => void;
  setConsent: (consent: boolean) => void;
  updateVideo: (id: string, partial: Partial<SleepAidVideo>) => void;
  videos: Array<SleepAidVideo>;
}

/** The user's list of sleep aid videos (persisted). */
export const useSleepAidLibrary = create<SleepAidLibrary>()(
  persist(
    (set, get) => ({
      addVideo(video) {
        if (get().videos.some(v => v.id === video.id)) return false;
        set({ videos: [...get().videos, video] });
        return true;
      },
      consent: false,
      removeVideo(id) {
        set({ videos: get().videos.filter(v => v.id !== id) });
      },
      setConsent(consent) {
        set({ consent });
      },
      updateVideo(id, partial) {
        set({
          videos: get().videos.map(v =>
            v.id === id ? { ...v, ...partial } : v,
          ),
        });
      },
      videos: DEFAULT_SLEEP_AID_VIDEOS,
    }),
    {
      name: 'moodist-sleep-aid',
      partialize: ({ consent, videos }) => ({ consent, videos }),
      storage: createJSONStorage(() => localStorage),
      version: 0,
    },
  ),
);

interface SleepAidNowPlaying {
  /** Video currently loaded in the player */
  currentId: string | null;
  /** Ask the player to switch to a video (nonce makes repeats count) */
  request: { id: string; nonce: number } | null;
  requestVideo: (id: string) => void;
  setCurrent: (id: string | null) => void;
}

/** Runtime state shared between the player and the Sleep aid view. */
export const useSleepAidNowPlaying = create<SleepAidNowPlaying>()(set => ({
  currentId: null,
  request: null,
  requestVideo(id) {
    set({ request: { id, nonce: Date.now() } });
  },
  setCurrent(currentId) {
    set({ currentId });
  },
}));
