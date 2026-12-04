import { useEffect, useRef, useState } from 'react';
import {
  TbEar,
  TbPlayerPlayFilled,
  TbPlayerStopFilled,
} from 'react-icons/tb/index';

import { Slider } from '@/components/slider';
import { Spectrum } from './spectrum';

import { useSoundStore } from '@/stores/sound';
import {
  MAX_HIGH_CUT,
  MIN_LOW_CUT,
  NOISE_PRESETS,
  describeSlope,
  type TinnitusMode,
} from '@/lib/audio/noise/design';
import { getAudioGraph, resumeAudio } from '@/lib/audio/context';
import { cn } from '@/helpers/styles';

import styles from './noise-view.module.css';

/* log-scale helpers for frequency sliders */
const toLog = (f: number, min: number, max: number) =>
  Math.log(f / min) / Math.log(max / min);
const fromLog = (t: number, min: number, max: number) =>
  Math.round(min * (max / min) ** t);

const formatHz = (f: number) =>
  f >= 1000
    ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz`
    : `${Math.round(f)} Hz`;

const TINNITUS_MIN = 500;
const TINNITUS_MAX = 16000;

/**
 * A quiet sine tone at the chosen frequency, to help find the pitch of
 * one's tinnitus before notching or masking it.
 */
function usePitchMatcher(frequency: number) {
  const [on, setOn] = useState(false);
  const nodes = useRef<{ gain: GainNode; osc: OscillatorNode } | null>(null);

  useEffect(() => {
    if (!on) return;

    const { ctx, input } = getAudioGraph();
    void resumeAudio();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.025, ctx.currentTime + 0.3);
    osc.connect(gain).connect(input);
    osc.start();
    nodes.current = { gain, osc };

    return () => {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.2);
      osc.stop(now + 0.25);
      nodes.current = null;
    };
  }, [on]); // eslint-disable-line

  useEffect(() => {
    const current = nodes.current;
    if (!current) return;
    const { ctx } = getAudioGraph();
    current.osc.frequency.setTargetAtTime(frequency, ctx.currentTime, 0.03);
  }, [frequency]);

  return [on, setOn] as const;
}

export function NoiseView() {
  const noise = useSoundStore(state => state.noise);
  const isPlaying = useSoundStore(state => state.isPlaying);
  const locked = useSoundStore(state => state.locked);
  const setNoise = useSoundStore(state => state.setNoise);
  const setParams = useSoundStore(state => state.setNoiseParams);
  const setPreset = useSoundStore(state => state.setNoisePreset);
  const play = useSoundStore(state => state.play);

  const { params } = noise;
  const preset = NOISE_PRESETS.find(p => p.id === noise.preset);
  const color = preset?.tint ?? 'var(--color-foreground)';
  const live = noise.isSelected && isPlaying;

  const [matching, setMatching] = usePitchMatcher(params.tinnitusFrequency);

  const toggleNoise = () => {
    if (locked) return;
    if (noise.isSelected) {
      setNoise({ isSelected: false });
    } else {
      setNoise({ isSelected: true });
      play();
    }
  };

  const choosePreset = (id: string) => {
    if (locked) return;
    setPreset(id);
    if (!noise.isSelected) {
      setNoise({ isSelected: true });
      play();
    }
  };

  const slopeLabel = `${params.slope > 0 ? '+' : ''}${params.slope.toFixed(1)} dB/oct`;

  return (
    <div className={styles.view}>
      <section className={styles.hero}>
        <div className={styles.power}>
          <button
            aria-pressed={noise.isSelected}
            className={cn(styles.powerButton, noise.isSelected && styles.on)}
            disabled={locked}
            type="button"
            onClick={toggleNoise}
          >
            {noise.isSelected ? <TbPlayerStopFilled /> : <TbPlayerPlayFilled />}
            {noise.isSelected ? 'Remove noise' : 'Add noise to mix'}
          </button>
          <div className={styles.volume}>
            <span>Volume</span>
            <Slider
              ariaLabel="Noise volume"
              max={1}
              min={0}
              step={0.01}
              value={noise.volume}
              onChange={volume => setNoise({ volume })}
            />
          </div>
          <label className={styles.check}>
            <input
              checked={noise.swell}
              type="checkbox"
              onChange={event => setNoise({ swell: event.target.checked })}
            />
            Swell slowly
          </label>
        </div>

        <div className={cn(styles.graph, live && styles.live)}>
          <div className={styles.graphHeader}>
            <strong>
              {preset
                ? preset.label
                : `Custom (${describeSlope(params.slope).toLowerCase()})`}
            </strong>
            <span>{slopeLabel}</span>
          </div>
          <Spectrum color={color} params={params} />
        </div>
      </section>

      <section aria-labelledby="noise-colours" className={styles.section}>
        <h2 id="noise-colours">Colour</h2>
        <div className={styles.presets}>
          {NOISE_PRESETS.map(p => (
            <button
              aria-pressed={noise.preset === p.id}
              className={cn(
                styles.preset,
                noise.preset === p.id && styles.selected,
              )}
              key={p.id}
              type="button"
              onClick={() => choosePreset(p.id)}
            >
              <span
                aria-hidden="true"
                className={styles.tint}
                style={{ background: p.tint }}
              />
              <span className={styles.presetName}>{p.label}</span>
              <span className={styles.presetDescription}>{p.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="noise-shape" className={styles.section}>
        <h2 id="noise-shape">Shape</h2>
        <div className={styles.controls}>
          <div className={styles.control}>
            <div className={styles.label}>
              <span>Tilt</span>
              <em>
                {slopeLabel}, {describeSlope(params.slope).toLowerCase()}
              </em>
            </div>
            <Slider
              ariaLabel="Spectral tilt"
              max={12}
              min={-12}
              step={0.5}
              value={params.slope}
              onChange={slope => setParams({ slope })}
            />
            <div className={styles.scale}>
              <span>Deeper</span>
              <span>White</span>
              <span>Brighter</span>
            </div>
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>Equal loudness</span>
              <em>{Math.round(params.grey * 100)}%</em>
            </div>
            <Slider
              ariaLabel="Equal-loudness shaping"
              max={1}
              min={0}
              step={0.05}
              value={params.grey}
              onChange={grey => setParams({ grey })}
            />
            <p className={styles.hint}>
              Compensates for the ear's sensitivity so no range stands out. At
              100% white noise becomes grey noise.
            </p>
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>Low cut</span>
              <em>
                {params.lowCut <= MIN_LOW_CUT ? 'off' : formatHz(params.lowCut)}
              </em>
            </div>
            <Slider
              ariaLabel="Low cut frequency"
              max={1}
              min={0}
              step={0.005}
              value={toLog(params.lowCut, MIN_LOW_CUT, 4000)}
              onChange={t =>
                setParams({ lowCut: fromLog(t, MIN_LOW_CUT, 4000) })
              }
            />
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>High cut</span>
              <em>
                {params.highCut >= MAX_HIGH_CUT
                  ? 'off'
                  : formatHz(params.highCut)}
              </em>
            </div>
            <Slider
              ariaLabel="High cut frequency"
              max={1}
              min={0}
              step={0.005}
              value={toLog(params.highCut, 500, MAX_HIGH_CUT)}
              onChange={t =>
                setParams({ highCut: fromLog(t, 500, MAX_HIGH_CUT) })
              }
            />
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>Stereo width</span>
              <em>{Math.round(params.width * 100)}%</em>
            </div>
            <Slider
              ariaLabel="Stereo width"
              max={1}
              min={0}
              step={0.05}
              value={params.width}
              onChange={width => setParams({ width })}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="noise-tinnitus" className={styles.section}>
        <h2 id="noise-tinnitus">
          <TbEar aria-hidden="true" /> Tinnitus tuning
        </h2>
        <p className={styles.intro}>
          Find the pitch of your tinnitus with the matching tone, then either
          cut a gap in the noise around it (notch) or add energy there to cover
          it (boost). Your tuning is kept when you change colour. If you're
          working with an audiologist, ask which approach they recommend for
          you.
        </p>

        <div className={styles.controls}>
          <div className={styles.control}>
            <div className={styles.label}>
              <span>Mode</span>
            </div>
            <div className={styles.segmented} role="radiogroup">
              {(['off', 'notch', 'boost'] as Array<TinnitusMode>).map(mode => (
                <button
                  aria-checked={params.tinnitusMode === mode}
                  className={cn(
                    params.tinnitusMode === mode && styles.selected,
                  )}
                  key={mode}
                  role="radio"
                  type="button"
                  onClick={() => setParams({ tinnitusMode: mode })}
                >
                  {mode === 'off'
                    ? 'Off'
                    : mode === 'notch'
                      ? 'Notch'
                      : 'Boost'}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>Pitch</span>
              <em>{formatHz(params.tinnitusFrequency)}</em>
            </div>
            <Slider
              ariaLabel="Tinnitus frequency"
              max={1}
              min={0}
              step={0.002}
              value={toLog(
                params.tinnitusFrequency,
                TINNITUS_MIN,
                TINNITUS_MAX,
              )}
              onChange={t =>
                setParams({
                  tinnitusFrequency: fromLog(t, TINNITUS_MIN, TINNITUS_MAX),
                })
              }
            />
            <button
              aria-pressed={matching}
              className={cn(styles.match, matching && styles.selected)}
              type="button"
              onClick={() => setMatching(m => !m)}
            >
              {matching ? 'Stop matching tone' : 'Play matching tone'}
            </button>
          </div>

          <div className={styles.control}>
            <div className={styles.label}>
              <span>Width</span>
              <em>
                {params.tinnitusWidth.toFixed(1)} octave
                {params.tinnitusWidth === 1 ? '' : 's'}
              </em>
            </div>
            <Slider
              ariaLabel="Notch or boost width"
              max={2}
              min={0.3}
              step={0.1}
              value={params.tinnitusWidth}
              onChange={tinnitusWidth => setParams({ tinnitusWidth })}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
