/**
 * UP-5 — monthly course report + freshness state (ADR-UP D6):
 * what was checked/found/accepted this period + ACU cost; a course with no
 * stamp in 45+ days shows «проверяется».
 */
import type { CourseStore, Course } from "./courses";
import type { SignalStore, RunStore } from "./signals";
import type { ReviewPackStore } from "./reviewpacks";

/** "fresh" ≤45d after the stamp period; otherwise "checking"; never stamped → "unchecked". */
export function freshnessState(c: Course, now = Date.now()): "fresh" | "checking" | "unchecked" {
  if (!c.freshnessStamp) return "unchecked";
  const stampAt = Date.parse(`${c.freshnessStamp}-01T00:00:00Z`);
  return now - stampAt <= 45 * 24 * 3600 * 1000 ? "fresh" : "checking";
}

export interface MonthlyReport {
  courseId: string;
  period: string;
  checked: number;          // sources queried across the period's sweeps
  signalsFound: number;     // signals detected in the period
  kept: number;             // signals surviving ingest this period
  accepted: number;         // changelog entries written in the period
  rejected: number;         // items rejected in the period's packs
  pending: number;          // items still awaiting the teacher
  acuCost: number;
  acuBudget: number | null; // course cap (null = default 50)
  freshnessStamp?: string;
  state: "fresh" | "checking" | "unchecked";
}

export function monthlyReport(
  courses: CourseStore, signals: SignalStore, runs: RunStore,
  packs: ReviewPackStore, courseId: string, period: string,
): MonthlyReport | undefined {
  const c = courses.courseById(courseId);
  if (!c) return undefined;
  const periodRuns = runs.runsOf(courseId, period);
  const items = packs.packsOf(courseId).filter((p) => p.period === period).flatMap((p) => p.items);
  const report: MonthlyReport = {
    courseId, period,
    checked: periodRuns.reduce((n, r) => n + r.checked, 0),
    signalsFound: signals.signalsOf(courseId)
      .filter((s) => new Date(s.detectedAt).toISOString().slice(0, 7) === period).length,
    kept: periodRuns.reduce((n, r) => n + r.kept, 0),
    accepted: c.changelog.filter((e) => new Date(e.at).toISOString().slice(0, 7) === period).length,
    rejected: items.filter((i) => i.status === "rejected").length,
    pending: items.filter((i) => i.status === "pending").length,
    acuCost: periodRuns.reduce((n, r) => n + r.acuCost, 0),
    acuBudget: c.radarBudgetAcu ?? null,
    state: freshnessState(c),
  };
  if (c.freshnessStamp !== undefined) report.freshnessStamp = c.freshnessStamp;
  return report;
}
