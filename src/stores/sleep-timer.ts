import { create } from 'zustand';

interface SleepTimerStore {
  /** True while a timer is set */
  active: boolean;
  cancel: () => void;
  /** Length of the current timer in ms, for progress display */
  duration: number;
  /** Epoch ms when playback stops; null when no timer is set */
  endsAt: number | null;
  extend: (ms: number) => void;
  start: (ms: number) => void;
}

export const useSleepTimerStore = create<SleepTimerStore>()((set, get) => ({
  active: false,

  cancel() {
    set({ active: false, duration: 0, endsAt: null });
  },

  duration: 0,
  endsAt: null,

  extend(ms) {
    const { duration, endsAt } = get();
    if (!endsAt) return;
    set({ duration: duration + ms, endsAt: endsAt + ms });
  },

  start(ms) {
    if (ms <= 0) return;
    set({ active: true, duration: ms, endsAt: Date.now() + ms });
  },
}));

/** Fade-out length at the end of a sleep timer. */
export const SLEEP_FADE_MS = 10_000;

export function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
