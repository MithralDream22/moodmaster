import { useEffect, useRef } from 'react';

import { SLEEP_FADE_MS, useSleepTimerStore } from '@/stores/sleep-timer';
import { dispatch } from '@/lib/event';
import { FADE_OUT } from '@/constants/events';

/**
 * Runs the sleep timer independently of any UI: when the time is nearly up,
 * fades the whole mix out so it is silent exactly when the timer ends.
 */
export function SleepTimerRunner() {
  const endsAt = useSleepTimerStore(state => state.endsAt);
  const cancel = useSleepTimerStore(state => state.cancel);
  const fading = useRef(false);

  useEffect(() => {
    fading.current = false;
    if (!endsAt) return;

    const check = () => {
      const remaining = endsAt - Date.now();

      if (!fading.current && remaining <= SLEEP_FADE_MS) {
        fading.current = true;
        dispatch(FADE_OUT, { duration: Math.max(1000, remaining) });
      }

      if (remaining <= 0) cancel();
    };

    check();
    const interval = setInterval(check, 250);

    return () => clearInterval(interval);
  }, [endsAt, cancel]);

  return null;
}
