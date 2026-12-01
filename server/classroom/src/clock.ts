/**
 * The classroom clock. Production reads the wall clock. Tests inject a fixed
 * instant so quiet hours do not depend on when the suite runs.
 */
export type Clock = () => Date;

let clock: Clock = () => new Date();

export function nowDate(): Date {
  return clock();
}

/** Pass null to restore the wall clock. Returns the previous clock. */
export function setClock(next: Clock | null): Clock {
  const prev = clock;
  clock = next ?? (() => new Date());
  return prev;
}
