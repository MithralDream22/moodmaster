import { useMemo } from 'react';

import {
  designNoiseFilter,
  magnitudeAt,
  type NoiseParams,
} from '@/lib/audio/noise/design';

import styles from './spectrum.module.css';

const SAMPLE_RATE = 48000;
const F_MIN = 20;
const F_MAX = 20000;
const DB_RANGE = 60;
const WIDTH = 600;
const HEIGHT = 180;

const TICKS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];

const x = (f: number) =>
  (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * WIDTH;

const formatHz = (f: number) => (f >= 1000 ? `${f / 1000}k` : `${f}`);

/**
 * The shape of the current noise: power density per frequency, relative to
 * its loudest point, on a log frequency axis. White noise is a flat line.
 */
export function Spectrum({
  color,
  params,
}: {
  color: string;
  params: NoiseParams;
}) {
  const path = useMemo(() => {
    const sections = designNoiseFilter(params, SAMPLE_RATE);
    const points: Array<[number, number]> = [];

    for (let i = 0; i <= 240; i++) {
      const f = F_MIN * (F_MAX / F_MIN) ** (i / 240);
      const db = 20 * Math.log10(magnitudeAt(sections, f, SAMPLE_RATE) + 1e-12);
      points.push([x(f), db]);
    }

    const peak = Math.max(...points.map(([, db]) => db));

    return points.map(([px, db]) => {
      const relative = Math.max(-DB_RANGE, db - peak);
      return [px, (-relative / DB_RANGE) * HEIGHT] as [number, number];
    });
  }, [params]);

  const line = path
    .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
    .join(' ');
  const area = `0,${HEIGHT} ${line} ${WIDTH},${HEIGHT}`;
  const tinnitus =
    params.tinnitusMode !== 'off' ? x(params.tinnitusFrequency) : null;

  return (
    <figure className={styles.spectrum}>
      <svg
        aria-label="Noise spectrum"
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 -6 ${WIDTH} ${HEIGHT + 6}`}
      >
        {TICKS.map(f => (
          <line
            className={styles.grid}
            key={f}
            x1={x(f)}
            x2={x(f)}
            y1={-6}
            y2={HEIGHT}
          />
        ))}
        {[0.25, 0.5, 0.75].map(t => (
          <line
            className={styles.grid}
            key={t}
            x1={0}
            x2={WIDTH}
            y1={t * HEIGHT}
            y2={t * HEIGHT}
          />
        ))}
        <polygon fill={color} opacity={0.22} points={area} />
        <polyline
          fill="none"
          points={line}
          stroke={color}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        {tinnitus !== null && (
          <line
            className={styles.marker}
            x1={tinnitus}
            x2={tinnitus}
            y1={-6}
            y2={HEIGHT}
          />
        )}
      </svg>
      <div className={styles.axis} aria-hidden="true">
        {TICKS.map(f => (
          <span key={f} style={{ left: `${(x(f) / WIDTH) * 100}%` }}>
            {formatHz(f)}
          </span>
        ))}
      </div>
      <figcaption>
        Power at each frequency (Hz), loudest point at the top. White noise is
        flat; each grid line down is 15 dB quieter.
      </figcaption>
    </figure>
  );
}
