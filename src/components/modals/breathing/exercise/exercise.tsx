import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TbMinus, TbPlus } from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { BoxView } from '../box/box-view';
import {
  PHASE_NAMES,
  formatClock,
  planSession,
  sessionAt,
  type SessionState,
} from '../box/session';
import { beep, chime, speak, tick, vibrate } from '../box/cues';
import {
  BREATHING_PRESETS,
  useBreathingStore,
  type Pattern,
} from '@/stores/breathing';
import { cn } from '@/helpers/styles';

import styles from './exercise.module.css';

type Status = 'idle' | 'running' | 'paused' | 'done';

const PHASE_FIELDS = [
  'Breathe in',
  'Hold (full)',
  'Breathe out',
  'Hold (empty)',
];
const CHIMES = ['in', 'hold', 'out', 'hold'] as const;

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;

    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      .request('screen')
      .then(sentinel => {
        lock = sentinel;
      })
      .catch(() => {});

    return () => {
      void lock?.release();
    };
  }, [active]);
}

export function Exercise() {
  const settings = useBreathingStore();
  const { count, cue, lead, minutes, pattern, second, volume } = settings;

  const plan = useMemo(
    () => planSession(pattern, minutes, lead),
    [pattern, minutes, lead],
  );

  const [status, setStatus] = useState<Status>('idle');
  const [elapsed, setElapsed] = useState(0);

  const startRef = useRef(0); // performance.now() at (virtual) start
  const pausedAtRef = useRef(0);
  const lastKeyRef = useRef<string>('');
  const frameRef = useRef<number | null>(null);

  const state: SessionState | null =
    status === 'idle' ? null : sessionAt(plan, elapsed);

  useWakeLock(status === 'running');

  /* ---------------------------------------------------------- cues */

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const fireCues = useCallback((s: SessionState) => {
    const {
      count,
      cue,
      pattern,
      second,
      vibrate: buzz,
      volume,
    } = settingsRef.current;

    const key =
      s.kind === 'lead'
        ? `lead-${s.remaining}`
        : s.kind === 'done'
          ? 'done'
          : `${s.round}-${s.phase}-${s.second}`;

    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;

    if (s.kind === 'done') {
      if (cue === 'voice') speak('Well done', volume);
      else if (cue === 'chime') chime(volume, 'end');
      if (buzz) vibrate([200, 100, 200]);
      return;
    }

    if (s.kind === 'lead') {
      if (second === 'voice') speak(String(s.remaining), volume);
      else if (second === 'tick') tick(volume, false);
      else if (second === 'beep') beep(volume, false);
      return;
    }

    const phaseStart = s.second === 0;

    if (phaseStart && cue !== 'off') {
      if (cue === 'voice') speak(PHASE_NAMES[s.phase], volume);
      else chime(volume, CHIMES[s.phase]);
      if (buzz) vibrate(80);
      return;
    }

    if (phaseStart && buzz) vibrate(80);

    const shown = count === 'down' ? pattern[s.phase] - s.second : s.second + 1;

    if (second === 'voice') speak(String(shown), volume);
    else if (second === 'tick') tick(volume, phaseStart);
    else if (second === 'beep') beep(volume, phaseStart);
  }, []);

  /* --------------------------------------------------------- clock */

  useEffect(() => {
    if (status !== 'running') return;

    const loop = () => {
      const now = performance.now() - startRef.current;
      const s = sessionAt(plan, now);

      setElapsed(now);
      fireCues(s);

      if (s.kind === 'done') {
        setStatus('done');
        return;
      }

      frameRef.current = requestAnimationFrame(loop);
    };

    frameRef.current = requestAnimationFrame(loop);

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [status, plan, fireCues]);

  const start = () => {
    lastKeyRef.current = '';
    startRef.current = performance.now();
    setElapsed(0);
    setStatus('running');
  };

  const pause = useCallback(() => {
    pausedAtRef.current = performance.now();
    setStatus('paused');
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }, []);

  const resume = () => {
    startRef.current += performance.now() - pausedAtRef.current;
    setStatus('running');
  };

  const reset = () => {
    setStatus('idle');
    setElapsed(0);
    lastKeyRef.current = '';
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  };

  // Leaving the tab pauses the session, so it never runs on unseen.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && status === 'running') pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [status, pause]);

  /* -------------------------------------------------------- display */

  let title = 'Ready';
  let big = '';
  let phase = -1;
  let fraction = 0;

  if (state?.kind === 'lead') {
    title = 'Get ready';
    big = String(state.remaining);
  } else if (state?.kind === 'breathe') {
    title = PHASE_NAMES[state.phase];
    big = String(
      count === 'down' ? pattern[state.phase] - state.second : state.second + 1,
    );
    phase = state.phase;
    fraction = state.fraction;
  } else if (state?.kind === 'done') {
    title = 'Done';
  }

  const roundsLabel = Number.isFinite(plan.rounds)
    ? `${plan.rounds} round${plan.rounds === 1 ? '' : 's'}`
    : 'open-ended';

  let statusLine = `${pattern.join('-')}, ${
    minutes > 0 ? `${formatClock(plan.totalMs)} (${roundsLabel})` : 'open-ended'
  }`;

  if (state?.kind === 'breathe') {
    const sessionElapsed = elapsed - plan.leadMs;
    statusLine = Number.isFinite(plan.rounds)
      ? `Round ${state.round + 1} of ${plan.rounds}, ${formatClock(sessionElapsed)} of ${formatClock(plan.totalMs)}`
      : `Round ${state.round + 1}, ${formatClock(sessionElapsed)}`;
  } else if (state?.kind === 'done') {
    statusLine = `Finished ${roundsLabel} in ${formatClock(plan.totalMs)}`;
  }

  const editable = status === 'idle' || status === 'done';
  const presetId = BREATHING_PRESETS.find(
    p => p.pattern.join() === pattern.join(),
  )?.id;

  const setPhase = (index: number, delta: number) => {
    const next = [...pattern] as Pattern;
    next[index] = Math.max(
      index % 2 === 0 ? 1 : 0,
      Math.min(20, next[index] + delta),
    );
    settings.set({ pattern: next });
  };

  return (
    <div className={styles.exercise}>
      <BoxView
        big={big}
        fraction={fraction}
        pattern={pattern}
        phase={phase}
        title={title}
      />
      <p aria-live="assertive" className={styles.srOnly}>
        {title}
      </p>

      <p className={styles.status}>{statusLine}</p>

      <div className={styles.transport}>
        <button
          className={styles.secondary}
          disabled={status === 'idle'}
          type="button"
          onClick={reset}
        >
          Reset
        </button>
        <button
          className={styles.primary}
          type="button"
          onClick={
            status === 'running' ? pause : status === 'paused' ? resume : start
          }
        >
          {status === 'running'
            ? 'Pause'
            : status === 'paused'
              ? 'Resume'
              : status === 'done'
                ? 'Start again'
                : 'Start'}
        </button>
      </div>

      <div aria-label="Pattern" className={styles.presets} role="radiogroup">
        {BREATHING_PRESETS.map(preset => (
          <button
            aria-checked={presetId === preset.id}
            className={cn(presetId === preset.id && styles.selected)}
            disabled={!editable}
            key={preset.id}
            role="radio"
            type="button"
            onClick={() => settings.set({ pattern: [...preset.pattern] })}
          >
            <span>{preset.label}</span>
            <small>{preset.pattern.join('-')}</small>
          </button>
        ))}
      </div>

      <details className={styles.settings}>
        <summary>Customise</summary>

        <div className={styles.group}>
          <h3>Pattern</h3>
          {PHASE_FIELDS.map((label, index) => (
            <Stepper
              disabled={!editable}
              key={label}
              label={label}
              unit="s"
              value={pattern[index]}
              onChange={delta => setPhase(index, delta)}
            />
          ))}
        </div>

        <div className={styles.group}>
          <h3>Session</h3>
          <Stepper
            disabled={!editable}
            display={minutes === 0 ? 'Open-ended' : undefined}
            label="Length"
            unit="min"
            value={minutes}
            onChange={delta =>
              settings.set({
                minutes: Math.max(0, Math.min(120, minutes + delta)),
              })
            }
          />
          <Stepper
            disabled={!editable}
            label="Get-ready countdown"
            unit="s"
            value={lead}
            onChange={delta =>
              settings.set({ lead: Math.max(0, Math.min(10, lead + delta)) })
            }
          />
          <Choice
            label="Count"
            options={[
              ['up', `1 to ${pattern[0]}`],
              ['down', `${pattern[0]} to 1`],
            ]}
            value={count}
            onChange={value => settings.set({ count: value as 'up' | 'down' })}
          />
        </div>

        <div className={styles.group}>
          <h3>Sound</h3>
          <Choice
            label="Every second"
            options={[
              ['tick', 'Tick'],
              ['beep', 'Beep'],
              ['voice', 'Voice'],
              ['off', 'Off'],
            ]}
            value={second}
            onChange={value => settings.set({ second: value as typeof second })}
          />
          <Choice
            label="Phase change"
            options={[
              ['chime', 'Chime'],
              ['voice', 'Voice'],
              ['off', 'Off'],
            ]}
            value={cue}
            onChange={value => settings.set({ cue: value as typeof cue })}
          />
          <label className={styles.row}>
            <span>Volume</span>
            <span className={styles.slider}>
              <Slider
                ariaLabel="Cue volume"
                max={1}
                min={0}
                step={0.05}
                value={volume}
                onChange={value => settings.set({ volume: value })}
              />
            </span>
          </label>
          <label className={styles.check}>
            <input
              checked={settings.vibrate}
              type="checkbox"
              onChange={event =>
                settings.set({ vibrate: event.target.checked })
              }
            />
            Vibrate on each phase change (phones)
          </label>
        </div>
      </details>

      <p className={styles.safety}>
        Breathe gently and stop if you feel dizzy or unwell. Not for use while
        driving or in water.
      </p>
    </div>
  );
}

function Stepper({
  disabled,
  display,
  label,
  onChange,
  unit,
  value,
}: {
  disabled: boolean;
  display?: string;
  label: string;
  onChange: (delta: number) => void;
  unit: string;
  value: number;
}) {
  return (
    <div className={styles.row}>
      <span>{label}</span>
      <span className={styles.stepper}>
        <button
          aria-label={`Decrease ${label}`}
          disabled={disabled}
          type="button"
          onClick={() => onChange(-1)}
        >
          <TbMinus />
        </button>
        <output>{display ?? `${value} ${unit}`}</output>
        <button
          aria-label={`Increase ${label}`}
          disabled={disabled}
          type="button"
          onClick={() => onChange(1)}
        >
          <TbPlus />
        </button>
      </span>
    </div>
  );
}

function Choice({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  options: Array<[string, string]>;
  value: string;
}) {
  return (
    <div className={styles.choice}>
      <span>{label}</span>
      <div className={styles.segmented} role="radiogroup" aria-label={label}>
        {options.map(([id, text]) => (
          <button
            aria-checked={value === id}
            className={cn(value === id && styles.selected)}
            key={id}
            role="radio"
            type="button"
            onClick={() => onChange(id)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
