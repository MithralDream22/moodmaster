import type { Pattern } from '@/stores/breathing';

export const PHASE_NAMES = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
export const SIDE_LABELS = ['IN', 'HOLD', 'OUT', 'HOLD'];

export type SessionState =
  | { kind: 'lead'; remaining: number }
  | { kind: 'done' }
  | {
      fraction: number;
      kind: 'breathe';
      phase: number;
      /** Whole seconds into the phase */
      second: number;
      round: number;
    };

export interface SessionPlan {
  leadMs: number;
  pattern: Pattern;
  roundMs: number;
  /** Infinity when open-ended */
  rounds: number;
  totalMs: number;
}

/**
 * Session length is rounded up to whole rounds, so a session never ends
 * mid-breath.
 */
export function planSession(
  pattern: Pattern,
  minutes: number,
  lead: number,
): SessionPlan {
  const roundMs = pattern.reduce((sum, s) => sum + s, 0) * 1000;
  const rounds =
    minutes > 0 && roundMs > 0
      ? Math.max(1, Math.ceil((minutes * 60_000) / roundMs))
      : Number.POSITIVE_INFINITY;

  return {
    leadMs: lead * 1000,
    pattern,
    roundMs,
    rounds,
    totalMs: rounds * roundMs,
  };
}

/** Where the session is, `elapsed` ms after pressing start. */
export function sessionAt(plan: SessionPlan, elapsed: number): SessionState {
  if (elapsed < plan.leadMs) {
    return {
      kind: 'lead',
      remaining: Math.ceil((plan.leadMs - elapsed) / 1000),
    };
  }

  const t = elapsed - plan.leadMs;
  if (plan.roundMs <= 0 || t >= plan.totalMs) return { kind: 'done' };

  const round = Math.floor(t / plan.roundMs);
  let within = t - round * plan.roundMs;

  for (let phase = 0; phase < 4; phase++) {
    const ms = plan.pattern[phase] * 1000;
    if (ms === 0) continue;

    if (within < ms) {
      return {
        fraction: within / ms,
        kind: 'breathe',
        phase,
        round,
        second: Math.floor(within / 1000),
      };
    }

    within -= ms;
  }

  return { kind: 'done' };
}

export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
