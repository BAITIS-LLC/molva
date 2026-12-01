/**
 * IN-12 «Здоровое использование» — soft daily use limits + break reminders
 * (очередь 9, реш. 247).
 *
 * Contract:
 *  - School configures the policy (use-policy is a school setting, audited).
 *  - Limits are SOFT: nothing is ever blocked — the API only reports counters
 *    and suggestions; the student may always keep playing.
 *  - Break reminder after N CONSECUTIVE minutes — a gap longer than
 *    BEAT_GAP_MIN resets the streak; the UI then offers the IN-5 breathing
 *    pause. No mood is collected, no pressure metrics, no shame.
 *  - Minimal data: per-day minute counters only, kept for the current day
 *    (no history is needed to suggest a break).
 */

export interface UsePolicy { dailyLimitMin: number; breakAfterMin: number }

/** muse #116 🟡 DEBT: a school day is bounded by the SCHOOL's timezone, not
 *  UTC — in India the day flips at 05:30 IST, so 20:00 UTC is already
 *  "tomorrow". Region → default IANA zone (in → Asia/Kolkata; the product is
 *  India-first and the class server lives in the school's region). */
export const SCHOOL_TZ: Record<string, string> = {
  in: "Asia/Kolkata", eu: "Europe/Berlin", us: "America/New_York",
  asia: "Asia/Kolkata", mena: "Asia/Dubai", ru: "Europe/Moscow",
};
/** YYYY-MM-DD of `now` in the school's region timezone. */
// Building an Intl.DateTimeFormat is expensive (≈10% of server CPU under load when
// done per call), so there is one formatter per time zone; "en-CA" formats as YYYY-MM-DD.
const dayFormatters = new Map<string, Intl.DateTimeFormat>();
export function useDayFor(region: string | undefined, now: number = Date.now()): string {
  const tz = SCHOOL_TZ[region ?? ""] ?? "UTC";
  let f = dayFormatters.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); dayFormatters.set(tz, f); }
  const parts: Record<string, string> = {};
  for (const p of f.formatToParts(now)) parts[p.type] = p.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export interface UseStore {
  // muse #116 🟡 DEBT: the dead policies map is gone — School.usePolicy is
  // the single source of truth, read by the route at request time.
  beat(userId: string, day: string, deltaSec: number, gapMin?: number): { totalMin: number; streakMin: number };
  countersOf(userId: string, day: string): { totalMin: number; streakMin: number };
}

export const BEAT_GAP_MIN = 5; // pause longer than this ends the "consecutive" streak

export function checkPolicy(p: unknown): UsePolicy | string {
  const o = (p ?? {}) as Record<string, unknown>;
  const d = Number(o.dailyLimitMin), b = Number(o.breakAfterMin);
  if (!Number.isFinite(d) || d < 15 || d > 600) return "BAD_LIMIT"; // sane school window: 15 min … 10 h
  if (!Number.isFinite(b) || b < 5 || b > 120) return "BAD_BREAK";
  return { dailyLimitMin: Math.round(d), breakAfterMin: Math.round(b) };
}

type Counters = { totalSec: number; streakSec: number; lastBeatMs: number; day: string };

export function memUseStore(): UseStore {
  const counters = new Map<string, Counters>();
  return {
    beat(userId, day, deltaSec, gapMin = BEAT_GAP_MIN) {
      const key = `${userId}|${day}`;
      let c = counters.get(key);
      const now = Date.now();
      if (!c) c = { totalSec: 0, streakSec: 0, lastBeatMs: 0, day };
      if (c.lastBeatMs && now - c.lastBeatMs > gapMin * 60_000) c.streakSec = 0; // break taken → streak resets
      c.totalSec += deltaSec;
      c.streakSec += deltaSec;
      c.lastBeatMs = now;
      counters.set(key, c);
      // muse #116 🟡 DEBT: keep only the current day (the header promise) —
      // any row stamped another day is pruned on the next beat.
      for (const [k, v] of counters) if (v.day !== day) counters.delete(k);
      return { totalMin: Math.floor(c.totalSec / 60), streakMin: Math.floor(c.streakSec / 60) };
    },
    countersOf(userId, day) {
      const c = counters.get(`${userId}|${day}`);
      return { totalMin: Math.floor((c?.totalSec ?? 0) / 60), streakMin: Math.floor((c?.streakSec ?? 0) / 60) };
    },
  };
}
