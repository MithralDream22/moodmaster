import { useEffect, useState } from 'react';
import { TbZzz } from 'react-icons/tb/index';

import { useSoundStore } from '@/stores/sound';
import { formatRemaining, useSleepTimerStore } from '@/stores/sleep-timer';
import { dispatch } from '@/lib/event';
import { OPEN_MODAL } from '@/constants/events';

import styles from './sleep-timer-control.module.css';

const QUICK: Array<[number, string]> = [
  [15, '15 min'],
  [30, '30 min'],
  [60, '1 h'],
  [120, '2 h'],
];

/** Sleep timer, inline in the mixer: quick lengths, then a live countdown. */
export function SleepTimerControl() {
  const endsAt = useSleepTimerStore(state => state.endsAt);
  const duration = useSleepTimerStore(state => state.duration);
  const start = useSleepTimerStore(state => state.start);
  const extend = useSleepTimerStore(state => state.extend);
  const cancel = useSleepTimerStore(state => state.cancel);

  const noSelected = useSoundStore(state => state.noSelected());
  const isPlaying = useSoundStore(state => state.isPlaying);
  const play = useSoundStore(state => state.play);
  const locked = useSoundStore(state => state.locked);

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [endsAt]);

  const begin = (minutes: number) => {
    if (noSelected) return;
    start(minutes * 60_000);
    if (!isPlaying) play();
  };

  if (endsAt) {
    const remaining = Math.max(0, endsAt - now);
    const progress = duration > 0 ? 1 - remaining / duration : 0;

    return (
      <div className={styles.timer}>
        <div className={styles.row}>
          <TbZzz aria-hidden="true" />
          <span className={styles.label}>
            {locked ? 'Fading out' : 'Stops in'}{' '}
            <strong>{formatRemaining(remaining)}</strong>
          </span>
          <button
            disabled={locked}
            type="button"
            onClick={() => extend(15 * 60_000)}
          >
            +15 min
          </button>
          <button disabled={locked} type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
        <div aria-hidden="true" className={styles.track}>
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.timer}>
      <div className={styles.row}>
        <TbZzz aria-hidden="true" />
        <span className={styles.label}>Sleep timer</span>
      </div>
      <div className={styles.quick}>
        {QUICK.map(([minutes, label]) => (
          <button
            disabled={noSelected || locked}
            key={minutes}
            title={`Fade out and stop after ${label}`}
            type="button"
            onClick={() => begin(minutes)}
          >
            {label}
          </button>
        ))}
        <button
          disabled={noSelected || locked}
          title="Choose hours and minutes"
          type="button"
          onClick={() => dispatch(OPEN_MODAL, { name: 'sleepTimer' })}
        >
          Other
        </button>
      </div>
    </div>
  );
}
