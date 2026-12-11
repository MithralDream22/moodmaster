import { useEffect, useState } from 'react';

import { Slider } from '@/components/slider';
import { useSoundStore } from '@/stores/sound';
import {
  BEAT_STYLES,
  SOUNDSCAPES,
  getSoundscape,
} from '@/lib/audio/soundscape/definitions';
import { TEMPO_RANGE, daylightAt } from '@/lib/audio/soundscape/engine';
import { cn } from '@/helpers/styles';

import styles from './soundscapes-view.module.css';

function timeOfDay(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

const ADAPTATION: Record<string, string> = {
  afternoon: 'brightest and most active right now',
  evening: 'getting warmer, slower and sparser',
  morning: 'brightening and picking up gently',
  night: 'at its darkest, slowest and sparsest',
};

function useTimeOfDay() {
  const [phase, setPhase] = useState('afternoon');

  useEffect(() => {
    const update = () => setPhase(timeOfDay());
    update();
    const interval = setInterval(update, 60_000);
    return () => clearInterval(interval);
  }, []);

  return phase;
}

export function SoundscapesView() {
  const soundscape = useSoundStore(state => state.soundscape);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const locked = useSoundStore(state => state.locked);
  const toggleSoundscape = useSoundStore(state => state.toggleSoundscape);
  const setSettings = useSoundStore(state => state.setSoundscapeSettings);
  const play = useSoundStore(state => state.play);
  const phase = useTimeOfDay();

  const active = getSoundscape(soundscape.id);
  const { settings } = soundscape;

  const choose = (id: string) => {
    if (locked) return;
    const adding = soundscape.id !== id;
    toggleSoundscape(id);
    if (adding) play();
  };

  return (
    <div className={styles.view}>
      <div className={styles.grid}>
        {SOUNDSCAPES.map(def => {
          const selected = soundscape.id === def.id;
          const live = selected && isPlaying;

          return (
            <button
              aria-pressed={selected}
              className={cn(styles.card, selected && styles.selected)}
              key={def.id}
              style={
                {
                  '--c1': def.colors[0],
                  '--c2': def.colors[1],
                  '--c3': def.colors[2],
                } as React.CSSProperties
              }
              type="button"
              onClick={() => choose(def.id)}
            >
              <span
                aria-hidden="true"
                className={cn(styles.art, live && styles.live)}
              >
                <span className={styles.blobA} />
                <span className={styles.blobB} />
                <span className={styles.blobC} />
              </span>
              <span className={styles.text}>
                <span className={styles.name}>{def.label}</span>
                <span className={styles.short}>{def.short}</span>
                <span className={styles.description}>{def.description}</span>
              </span>
              <span className={styles.state}>
                {live ? 'Playing' : selected ? 'In your mix' : 'Add to mix'}
              </span>
            </button>
          );
        })}
      </div>

      <section
        aria-label="Soundscape settings"
        className={cn(styles.controls, !active && styles.muted)}
      >
        <div className={styles.controlsIntro}>
          <h2>{active ? `Shape ${active.label}` : 'Shape the soundscape'}</h2>
          <p>
            {active
              ? active.windDownMinutes
                ? `Winds down over its first ${active.windDownMinutes} minutes. Changes here apply immediately.`
                : 'Changes apply immediately and are remembered.'
              : 'Pick a soundscape above to adjust it.'}
          </p>
        </div>

        <label className={styles.control}>
          <span className={styles.controlLabel}>Density</span>
          <Slider
            ariaLabel="Density"
            disabled={!active}
            max={1}
            min={0}
            step={0.01}
            value={settings.density}
            onChange={density => setSettings({ density })}
          />
          <span className={styles.scale}>
            <span>Sparse</span>
            <span>Busy</span>
          </span>
        </label>

        <label className={styles.control}>
          <span className={styles.controlLabel}>Tone</span>
          <Slider
            ariaLabel="Brightness"
            disabled={!active}
            max={1}
            min={0}
            step={0.01}
            value={settings.brightness}
            onChange={brightness => setSettings({ brightness })}
          />
          <span className={styles.scale}>
            <span>Warm</span>
            <span>Bright</span>
          </span>
        </label>

        {active?.beats && (
          <div className={styles.control}>
            <span className={styles.controlLabel}>Beat</span>
            <div
              aria-label="Beat style"
              className={styles.segmented}
              role="radiogroup"
            >
              {BEAT_STYLES.map(style => {
                const current =
                  settings.beat?.[active.id] ?? active.beats?.defaultStyle;

                return (
                  <button
                    aria-checked={current === style.id}
                    className={cn(
                      current === style.id && styles.selectedOption,
                    )}
                    key={style.id}
                    role="radio"
                    title={style.description}
                    type="button"
                    onClick={() =>
                      setSettings({
                        beat: { ...settings.beat, [active.id]: style.id },
                      })
                    }
                  >
                    {style.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {active && (active.beats || active.pulse) && (
          <TempoControl
            defaultBpm={active.beats?.bpm ?? active.pulse?.bpm ?? 72}
            followsDay={!active.beats}
            value={settings.bpm?.[active.id]}
            onChange={bpm => {
              const next = { ...settings.bpm };
              if (bpm === null) delete next[active.id];
              else next[active.id] = bpm;
              setSettings({ bpm: next });
            }}
          />
        )}

        <label className={styles.toggle}>
          <input
            checked={settings.circadian}
            disabled={!active}
            type="checkbox"
            onChange={event => setSettings({ circadian: event.target.checked })}
          />
          <span className={styles.switch} aria-hidden="true" />
          <span>
            <span className={styles.controlLabel}>Follow the time of day</span>
            <span className={styles.toggleHint}>
              {settings.circadian
                ? `It's ${phase}, so the soundscape is ${ADAPTATION[phase]}.`
                : 'Off: the soundscape sounds the same at any hour.'}
            </span>
          </span>
        </label>

        <DaylightBar enabled={settings.circadian} />
      </section>
    </div>
  );
}

function TempoControl({
  defaultBpm,
  followsDay,
  onChange,
  value,
}: {
  defaultBpm: number;
  followsDay: boolean;
  onChange: (bpm: number | null) => void;
  value: number | undefined;
}) {
  const bpm = value ?? defaultBpm;

  return (
    <div className={styles.control}>
      <span className={styles.controlLabel}>
        Tempo <span className={styles.value}>{Math.round(bpm)} bpm</span>
      </span>
      <Slider
        ariaLabel="Tempo in beats per minute"
        max={TEMPO_RANGE[1]}
        min={TEMPO_RANGE[0]}
        step={1}
        value={bpm}
        onChange={onChange}
      />
      <span className={styles.scale}>
        <span>{TEMPO_RANGE[0]}</span>
        {value !== undefined ? (
          <button
            className={styles.reset}
            type="button"
            onClick={() => onChange(null)}
          >
            Reset to {defaultBpm}
            {followsDay ? ' (follows the day)' : ''}
          </button>
        ) : (
          <span>{followsDay ? 'Default, follows the day' : 'Default'}</span>
        )}
        <span>{TEMPO_RANGE[1]}</span>
      </span>
    </div>
  );
}

/** A small 24-hour strip showing how the soundscape adapts through the day. */
function DaylightBar({ enabled }: { enabled: boolean }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const points = Array.from({ length: 49 }, (_, i) => {
    const date = new Date(2000, 0, 1, 0, i * 30);
    const y = 1 - daylightAt(date);
    return `${(i / 48) * 100},${4 + y * 32}`;
  }).join(' ');

  const position = now
    ? ((now.getHours() + now.getMinutes() / 60) / 24) * 100
    : null;

  return (
    <figure className={cn(styles.daylight, !enabled && styles.muted)}>
      <svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 40">
        <polyline
          fill="none"
          points={points}
          vectorEffect="non-scaling-stroke"
        />
        {position !== null && (
          <line
            vectorEffect="non-scaling-stroke"
            x1={position}
            x2={position}
            y1="0"
            y2="40"
          />
        )}
      </svg>
      <figcaption>
        <span>Midnight</span>
        <span>Noon</span>
        <span>Midnight</span>
      </figcaption>
    </figure>
  );
}
