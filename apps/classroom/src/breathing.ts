// breathing.ts — IN-5 Breathing and rest pauses: a short guided breathing
// exercise shown between lessons / before an exam. STRICTLY local: no mood
// questions, no emotion tracking, nothing is sent to the server — the pause
// exists only on the student's screen (queue-9 spec).

export type BreathPhase = "inhale" | "hold" | "exhale";

/** Box-style cycle tuned for kids: 4s in — 4s hold — 6s out. */
export const PHASE_DUR: Record<BreathPhase, number> = { inhale: 4, hold: 4, exhale: 6 };
export const PHASE_ORDER: BreathPhase[] = ["inhale", "hold", "exhale"];
export const DEFAULT_CYCLES = 3;

export const CYCLE_SEC = PHASE_ORDER.reduce((s, p) => s + PHASE_DUR[p], 0);
export const totalSec = (cycles = DEFAULT_CYCLES) => cycles * CYCLE_SEC;

export interface BreathState {
  phase: BreathPhase;
  /** whole seconds left in the current phase (1..dur). */
  secLeft: number;
  /** 0..1 progress through the current phase. */
  phaseT: number;
  /** 1-based cycle number. */
  cycle: number;
  /** 0..1 scale hint for the circle (1 = full inhale). */
  scale: number;
  done: boolean;
}

/** Pure phase resolver — unit-testable, no timers. */
export function breathAt(elapsedMs: number, cycles = DEFAULT_CYCLES): BreathState {
  const total = totalSec(cycles) * 1000;
  if (elapsedMs >= total)
    return { phase: "exhale", secLeft: 0, phaseT: 1, cycle: cycles, scale: 0, done: true };
  const perCycle = elapsedMs % (CYCLE_SEC * 1000);
  const cycle = Math.floor(elapsedMs / (CYCLE_SEC * 1000)) + 1;
  let acc = 0;
  for (const phase of PHASE_ORDER) {
    const dur = PHASE_DUR[phase] * 1000;
    if (perCycle < acc + dur) {
      const inPhase = perCycle - acc;
      const phaseT = inPhase / dur;
      // circle grows on inhale, holds on hold, shrinks on exhale
      const scale = phase === "inhale" ? 0.55 + 0.45 * phaseT : phase === "hold" ? 1 : 1 - 0.45 * phaseT;
      return { phase, secLeft: Math.max(1, Math.ceil((dur - inPhase) / 1000)), phaseT, cycle, scale, done: false };
    }
    acc += dur;
  }
  return { phase: "exhale", secLeft: 0, phaseT: 1, cycle, scale: 0, done: true };
}
