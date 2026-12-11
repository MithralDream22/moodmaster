import { SIDE_LABELS } from './session';
import type { Pattern } from '@/stores/breathing';

import styles from './box-view.module.css';

/*
 * The box, after cosmoslab58/box-breathing (MIT): a dot travels clockwise from
 * the bottom-left corner, one side per phase (up = in, across the top = hold,
 * down = out, along the bottom = hold), leaving a trail for the round. An
 * inner square swells on the in-breath and shrinks on the out-breath.
 */

const SIZE = 400;
const INSET = 62;
const L = INSET;
const T = INSET;
const R = SIZE - INSET;
const B = SIZE - INSET;
const SIDE = R - L;
const CX = SIZE / 2;
const CY = SIZE / 2;

// Corners in travel order: bottom-left, top-left, top-right, bottom-right
const CORNERS: Array<[number, number]> = [
  [L, B],
  [L, T],
  [R, T],
  [R, B],
];

const ease = (f: number) => (1 - Math.cos(Math.PI * f)) / 2;

interface BoxViewProps {
  big: string;
  /** 0..1 through the current phase */
  fraction: number;
  pattern: Pattern;
  /** -1 when not breathing (idle, get ready, done) */
  phase: number;
  title: string;
}

export function BoxView({
  big,
  fraction,
  pattern,
  phase,
  title,
}: BoxViewProps) {
  // Inner square: the breath itself
  const lo = 0.3;
  const hi = 0.86;
  const e = ease(fraction);
  const scale =
    phase === 0
      ? lo + (hi - lo) * e
      : phase === 1
        ? hi
        : phase === 2
          ? hi - (hi - lo) * e
          : lo;
  const half = (SIDE * scale) / 2;

  let dot: [number, number] = CORNERS[0];
  let trail = '';

  if (phase >= 0) {
    const points: Array<[number, number]> = [CORNERS[0]];
    for (let i = 0; i < phase; i++) points.push(CORNERS[(i + 1) % 4]);

    const from = CORNERS[phase];
    const to = CORNERS[(phase + 1) % 4];
    dot = [
      from[0] + (to[0] - from[0]) * fraction,
      from[1] + (to[1] - from[1]) * fraction,
    ];
    points.push(dot);

    trail = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }

  const gap = 26;
  const labels: Array<{ rotate: number; x: number; y: number }> = [
    { rotate: -90, x: L - gap, y: CY },
    { rotate: 0, x: CX, y: T - gap + 4 },
    { rotate: 90, x: R + gap, y: CY },
    { rotate: 0, x: CX, y: B + gap + 4 },
  ];

  return (
    <svg
      aria-hidden="true"
      className={styles.box}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <rect
        className={styles.breath}
        height={half * 2}
        rx={18}
        width={half * 2}
        x={CX - half}
        y={CY - half}
      />

      <rect className={styles.track} height={SIDE} width={SIDE} x={L} y={T} />

      {trail && <polyline className={styles.trail} points={trail} />}

      <circle className={styles.glow} cx={dot[0]} cy={dot[1]} r={16} />
      <circle className={styles.dot} cx={dot[0]} cy={dot[1]} r={8} />

      {labels.map((label, i) => (
        <text
          className={
            i === phase
              ? styles.sideActive
              : pattern[i] === 0
                ? styles.sideSkipped
                : styles.side
          }
          dominantBaseline="middle"
          key={`${SIDE_LABELS[i]}-${label.rotate}-${label.y}`}
          textAnchor="middle"
          transform={`rotate(${label.rotate} ${label.x} ${label.y})`}
          x={label.x}
          y={label.y}
        >
          {SIDE_LABELS[i]}
          {'  '}
          {pattern[i]}
        </text>
      ))}

      <text className={styles.title} textAnchor="middle" x={CX} y={CY - 38}>
        {title}
      </text>
      <text className={styles.big} textAnchor="middle" x={CX} y={CY + 52}>
        {big}
      </text>
    </svg>
  );
}
