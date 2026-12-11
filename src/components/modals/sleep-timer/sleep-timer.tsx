import { useEffect, useState } from 'react';

import {
  Modal,
  ModalActions,
  ModalButton,
  ModalDescription,
  ModalHeader,
  ModalTitle,
} from '@/components/modal';
import { useSoundStore } from '@/stores/sound';
import { formatRemaining, useSleepTimerStore } from '@/stores/sleep-timer';

import styles from './sleep-timer.module.css';

interface SleepTimerModalProps {
  onClose: () => void;
  show: boolean;
}

/** Custom lengths; quick lengths and the countdown live in the mixer. */
export function SleepTimerModal({ onClose, show }: SleepTimerModalProps) {
  const endsAt = useSleepTimerStore(state => state.endsAt);
  const start = useSleepTimerStore(state => state.start);
  const cancel = useSleepTimerStore(state => state.cancel);

  const noSelected = useSoundStore(state => state.noSelected());
  const isPlaying = useSoundStore(state => state.isPlaying);
  const play = useSoundStore(state => state.play);

  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('45');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endsAt || !show) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [endsAt, show]);

  const totalMs =
    ((Number.parseInt(hours, 10) || 0) * 3600 +
      (Number.parseInt(minutes, 10) || 0) * 60) *
    1000;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (noSelected || totalMs <= 0) return;

    start(totalMs);
    if (!isPlaying) play();
    onClose();
  };

  return (
    <Modal show={show} onClose={onClose}>
      <ModalHeader>
        <div>
          <ModalTitle>Sleep timer</ModalTitle>
          <ModalDescription>
            {noSelected
              ? 'Add something to your mix first.'
              : 'Fade out and stop the mix after this long.'}
          </ModalDescription>
        </div>
      </ModalHeader>

      <form onSubmit={handleSubmit}>
        <div className={styles.controls}>
          {endsAt ? (
            <p className={styles.running}>
              Stops in {formatRemaining(endsAt - now)}
            </p>
          ) : (
            <div className={styles.inputs}>
              <Field label="Hours" max={23} value={hours} onChange={setHours} />
              <Field
                label="Minutes"
                max={59}
                value={minutes}
                onChange={setMinutes}
              />
            </div>
          )}

          <ModalActions>
            {endsAt ? (
              <ModalButton type="button" onClick={cancel}>
                Cancel timer
              </ModalButton>
            ) : (
              <ModalButton
                disabled={noSelected || totalMs <= 0}
                type="submit"
                variant="primary"
              >
                Start
              </ModalButton>
            )}
          </ModalActions>
        </div>
      </form>
    </Modal>
  );
}

interface FieldProps {
  label: string;
  max: number;
  onChange: (value: string) => void;
  value: string;
}

function Field({ label, max, onChange, value }: FieldProps) {
  const id = `sleep-${label.toLowerCase()}`;

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        className={styles.input}
        id={id}
        max={max}
        min="0"
        required
        type="number"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}
