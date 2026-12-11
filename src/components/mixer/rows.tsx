import { useEffect, useState } from 'react';
import { TbAdjustmentsHorizontal, TbLoader2, TbX } from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { useSoundStore, VARIATION_DEFAULTS } from '@/stores/sound';
import { useLoadingStore } from '@/stores/loading';
import { BEAT_STYLES, getSoundscape } from '@/lib/audio/soundscape/definitions';
import { getSoundscapePlayer } from '@/lib/audio/players';
import { NOISE_PRESETS } from '@/lib/audio/noise/design';
import {
  TEMPO_RANGE,
  type SoundscapeInfo,
} from '@/lib/audio/soundscape/engine';
import { cn } from '@/helpers/styles';
import { noiseLabel } from './summary';

import styles from './rows.module.css';

function Chip({
  active,
  children,
  disabled,
  onClick,
  title,
}: {
  active: boolean;
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(styles.chip, active && styles.chipActive)}
      disabled={disabled}
      title={title}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  const locked = useSoundStore(state => state.locked);

  return (
    <button
      aria-label={`Remove ${label}`}
      className={styles.remove}
      disabled={locked}
      type="button"
      onClick={onClick}
    >
      <TbX />
    </button>
  );
}

/* --------------------------------------------------------- soundscape */

function useSoundscapeInfo(active: boolean) {
  const [info, setInfo] = useState<SoundscapeInfo | null>(null);

  useEffect(() => {
    if (!active) return;

    const update = () => setInfo(getSoundscapePlayer().info());
    update();
    const interval = setInterval(update, 2000);

    return () => clearInterval(interval);
  }, [active]);

  return info;
}

export function SoundscapeRow({ onOpen }: { onOpen: () => void }) {
  const soundscape = useSoundStore(state => state.soundscape);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const setSoundscape = useSoundStore(state => state.setSoundscape);
  const setSettings = useSoundStore(state => state.setSoundscapeSettings);
  const def = getSoundscape(soundscape.id);
  const info = useSoundscapeInfo(isPlaying && Boolean(def));
  const [tuning, setTuning] = useState(false);

  if (!def) return null;

  const detail = [
    info?.key,
    info?.bpm ? `${info.bpm} bpm` : null,
    info && info.windDown !== null
      ? `winding down ${Math.round((1 - info.windDown) * 100)}%`
      : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className={styles.row}>
      <span
        aria-hidden="true"
        className={cn(styles.orb, isPlaying && styles.orbLive)}
        style={{
          background: `radial-gradient(circle at 30% 30%, ${def.colors[0]}, ${def.colors[1]} 55%, ${def.colors[2]})`,
        }}
      />
      <div className={styles.body}>
        <div className={styles.title}>
          <button className={styles.name} type="button" onClick={onOpen}>
            <span className={styles.display}>{def.label}</span>
          </button>
          <span className={styles.kind}>Soundscape</span>
          <Remove
            label={def.label}
            onClick={() => setSoundscape({ id: null })}
          />
        </div>
        {detail && <p className={styles.detail}>{detail}</p>}
        <Slider
          ariaLabel={`${def.label} volume`}
          max={1}
          min={0}
          step={0.01}
          value={soundscape.volume}
          onChange={volume => setSoundscape({ volume })}
        />
        <div className={styles.chips}>
          <Chip
            active={soundscape.settings.circadian}
            title="Brighter and busier by day, darker and sparser at night"
            onClick={() =>
              setSettings({ circadian: !soundscape.settings.circadian })
            }
          >
            Follow time of day
          </Chip>
          <button
            aria-expanded={tuning}
            aria-label={`Fine-tune ${def.label}`}
            className={cn(styles.tune, tuning && styles.chipActive)}
            title="Fine-tune"
            type="button"
            onClick={() => setTuning(t => !t)}
          >
            <TbAdjustmentsHorizontal />
          </button>
        </div>

        {tuning && (
          <div className={styles.tuning}>
            <label className={styles.param}>
              <span>
                Density <em>{densityLabel(soundscape.settings.density)}</em>
              </span>
              <Slider
                ariaLabel="Density"
                max={1}
                min={0}
                step={0.01}
                value={soundscape.settings.density}
                onChange={density => setSettings({ density })}
              />
            </label>
            {(def.beats || def.pulse) && (
              <label className={styles.param}>
                <span>
                  Tempo{' '}
                  <em>
                    {Math.round(
                      soundscape.settings.bpm?.[def.id] ??
                        def.beats?.bpm ??
                        def.pulse?.bpm ??
                        72,
                    )}{' '}
                    bpm
                  </em>
                </span>
                <Slider
                  ariaLabel="Tempo"
                  max={TEMPO_RANGE[1]}
                  min={TEMPO_RANGE[0]}
                  step={1}
                  value={
                    soundscape.settings.bpm?.[def.id] ??
                    def.beats?.bpm ??
                    def.pulse?.bpm ??
                    72
                  }
                  onChange={bpm =>
                    setSettings({
                      bpm: { ...soundscape.settings.bpm, [def.id]: bpm },
                    })
                  }
                />
              </label>
            )}
            {def.beats && (
              <div className={styles.param}>
                <span>Beat</span>
                <div className={styles.chips}>
                  {BEAT_STYLES.map(style => {
                    const current =
                      soundscape.settings.beat?.[def.id] ??
                      def.beats?.defaultStyle;

                    return (
                      <Chip
                        active={current === style.id}
                        key={style.id}
                        title={style.description}
                        onClick={() =>
                          setSettings({
                            beat: {
                              ...soundscape.settings.beat,
                              [def.id]: style.id,
                            },
                          })
                        }
                      >
                        {style.label}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            )}
            <label className={styles.param}>
              <span>
                Tone <em>{toneLabel(soundscape.settings.brightness)}</em>
              </span>
              <Slider
                ariaLabel="Brightness"
                max={1}
                min={0}
                step={0.01}
                value={soundscape.settings.brightness}
                onChange={brightness => setSettings({ brightness })}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}

function densityLabel(value: number) {
  if (value < 0.3) return 'sparse';
  if (value > 0.7) return 'busy';
  return 'as designed';
}

function toneLabel(value: number) {
  if (value < 0.3) return 'warm';
  if (value > 0.7) return 'bright';
  return 'as designed';
}

/* -------------------------------------------------------------- noise */

export function NoiseRow({ onOpen }: { onOpen: () => void }) {
  const noise = useSoundStore(state => state.noise);
  const setNoise = useSoundStore(state => state.setNoise);
  const preset = NOISE_PRESETS.find(p => p.id === noise.preset);
  const label = noiseLabel(noise.preset, noise.params.slope);

  const detail = [
    `${noise.params.slope > 0 ? '+' : ''}${noise.params.slope.toFixed(1)} dB/oct`,
    noise.params.tinnitusMode !== 'off'
      ? `${noise.params.tinnitusMode} at ${(noise.params.tinnitusFrequency / 1000).toFixed(1)} kHz`
      : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className={styles.row}>
      <span
        aria-hidden="true"
        className={styles.swatch}
        style={{ background: preset?.tint ?? 'var(--color-foreground-subtle)' }}
      />
      <div className={styles.body}>
        <div className={styles.title}>
          <button className={styles.name} type="button" onClick={onOpen}>
            {label}
          </button>
          <span className={styles.kind}>Generator</span>
          <Remove
            label="noise"
            onClick={() => setNoise({ isSelected: false })}
          />
        </div>
        <p className={styles.detail}>{detail}</p>
        <Slider
          ariaLabel="Noise volume"
          max={1}
          min={0}
          step={0.01}
          value={noise.volume}
          onChange={volume => setNoise({ volume })}
        />
        <div className={styles.chips}>
          <Chip
            active={noise.swell}
            title="Slowly raise and lower the volume"
            onClick={() => setNoise({ swell: !noise.swell })}
          >
            Swell
          </Chip>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ samples */

interface SampleRowProps {
  icon: React.ReactNode;
  id: string;
  label: string;
  src: string;
}

export function SampleRow({ icon, id, label, src }: SampleRowProps) {
  const sound = useSoundStore(state => state.sounds[id]);
  const setVolume = useSoundStore(state => state.setVolume);
  const setVariation = useSoundStore(state => state.setVariation);
  const unselect = useSoundStore(state => state.unselect);
  const locked = useSoundStore(state => state.locked);
  const isLoading = useLoadingStore(state => state.loaders[src]);
  const [tuning, setTuning] = useState(false);

  const toggle = (key: 'drift' | 'gap' | 'wander') =>
    setVariation(id, {
      [key]: sound[key] > 0 ? 0 : VARIATION_DEFAULTS[key],
    });

  const anyVariation =
    sound.isOscillating || sound.drift > 0 || sound.gap > 0 || sound.wander > 0;

  return (
    <div className={styles.row}>
      <span aria-hidden="true" className={styles.icon}>
        {isLoading ? <TbLoader2 className={styles.spin} /> : icon}
      </span>
      <div className={styles.body}>
        <div className={styles.title}>
          <span className={styles.name}>{label}</span>
          <Remove label={label} onClick={() => unselect(id)} />
        </div>
        <Slider
          ariaLabel={`${label} volume`}
          max={1}
          min={0}
          step={0.01}
          value={sound.volume}
          onChange={volume => setVolume(id, volume)}
        />
        <div className={styles.chips}>
          <Chip
            active={sound.isOscillating}
            disabled={locked}
            title="Slowly raise and lower the volume"
            onClick={() =>
              setVariation(id, { isOscillating: !sound.isOscillating })
            }
          >
            Swell
          </Chip>
          <Chip
            active={sound.drift > 0}
            disabled={locked}
            title="Let pitch and speed wander very slightly, like an uneven tape"
            onClick={() => toggle('drift')}
          >
            Drift
          </Chip>
          <Chip
            active={sound.gap > 0}
            disabled={locked}
            title="Play the sound once, then wait a random moment before the next repeat"
            onClick={() => toggle('gap')}
          >
            Gaps
          </Chip>
          <Chip
            active={sound.wander > 0}
            disabled={locked}
            title="Let the sound move slowly around the stereo field"
            onClick={() => toggle('wander')}
          >
            Wander
          </Chip>
          <button
            aria-expanded={tuning}
            aria-label={`Fine-tune variation for ${label}`}
            className={cn(styles.tune, tuning && styles.chipActive)}
            title="Fine-tune"
            type="button"
            onClick={() => setTuning(t => !t)}
          >
            <TbAdjustmentsHorizontal />
          </button>
        </div>

        {tuning && (
          <div className={styles.tuning}>
            <label className={styles.param}>
              <span>
                Drift <em>±{sound.drift.toFixed(1)}%</em>
              </span>
              <Slider
                ariaLabel="Drift amount"
                max={4}
                min={0}
                step={0.1}
                value={sound.drift}
                onChange={drift => setVariation(id, { drift })}
              />
            </label>
            <label className={styles.param}>
              <span>
                Gaps{' '}
                <em>
                  {sound.gap > 0 ? `up to ${sound.gap.toFixed(1)} s` : 'off'}
                </em>
              </span>
              <Slider
                ariaLabel="Maximum gap between repeats"
                max={30}
                min={0}
                step={0.5}
                value={sound.gap}
                onChange={gap => setVariation(id, { gap })}
              />
            </label>
            <label className={styles.param}>
              <span>
                Wander <em>{Math.round(sound.wander * 100)}%</em>
              </span>
              <Slider
                ariaLabel="Stereo wander width"
                max={1}
                min={0}
                step={0.05}
                value={sound.wander}
                onChange={wander => setVariation(id, { wander })}
              />
            </label>
            <p className={styles.hint}>
              {anyVariation
                ? 'Settings stay with this sound the next time you add it.'
                : 'Gaps suit short sounds like birds, chimes or bubbles. Drift and wander work on anything.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
