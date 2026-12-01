import { describe, expect, it } from "vitest";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memTrackedStore, trackObject } from "../src/tracked";
import { memSignalStore, memRunStore, runRadarSweepBudgeted, ingestSignals, sweepCost } from "../src/signals";
import { memReviewPackStore, buildReviewPack, resolveItem, applyPack } from "../src/reviewpacks";
import { monthlyReport, freshnessState } from "../src/upreport";

const mk = () => {
  const courses = memCourseStore(), tracked = memTrackedStore(),
    signals = memSignalStore(), runs = memRunStore(), packs = memReviewPackStore();
  const c = publishCourse(courses, createCourse(courses, "o", { title: "C", region: "us" }),
    [{ title: "Unreal Engine basics", durationSec: 1, packageUri: "mem://a" }]);
  const o = trackObject(tracked, c.id, { kind: "tool", name: "Unreal Engine", sources: [
    { kind: "release_notes", url: "https://a.dev", cadenceDays: 30, trust: "primary" },
    { kind: "registry", url: "https://b.dev", cadenceDays: 30, trust: "secondary" },
    { kind: "vendor_blog", url: "https://c.dev", cadenceDays: 30, trust: "secondary" },
  ] });
  return { courses, tracked, signals, runs, packs, c, o };
};

const fetcher = async () => [{
  type: "new_version" as const, summary: "UE 5.6", confidence: "high" as const,
  evidence: [{ url: "https://a.dev", fetchedAt: 1 }],
}];

describe("UP-5: budget + monthly report + freshness", () => {
  it("budget caps the sweep; run recorded; report aggregates cost", async () => {
    const { courses, tracked, signals, runs, packs, c } = mk();
    const out = await runRadarSweepBudgeted(tracked, signals, runs, c.id, fetcher, 3);
    // sweepCost(check, kept): check=1 → cost 1; kept grows → later checks cost more
    expect(out.skipped).toBeGreaterThan(0);
    expect(out.run.acuCost).toBe(sweepCost(out.checked, out.kept.length));
    expect(runs.runsOf(c.id)).toHaveLength(1);
    const period = new Date().toISOString().slice(0, 7);
    const rep = monthlyReport(courses, signals, runs, packs, c.id, period)!;
    expect(rep.checked).toBe(out.checked);
    expect(rep.kept).toBe(out.kept.length);
    expect(rep.acuCost).toBe(out.run.acuCost);
    expect(rep.state).toBe("unchecked"); // never stamped
  });

  it("report counts accepted/pending/rejected; freshness flips fresh→checking", () => {
    const { courses, tracked, signals, runs, packs, c, o } = mk();
    ingestSignals(signals, c.id, [
      { objectId: o.id, type: "new_version", summary: "UE 5.6", confidence: "high", evidence: [{ url: "https://a.dev", fetchedAt: 1 }] },
      { objectId: o.id, type: "shutdown", summary: "service gone", confidence: "high", evidence: [{ url: "https://a.dev", fetchedAt: 1 }] },
    ]);
    const period = new Date().toISOString().slice(0, 7);
    const p = buildReviewPack(courses, tracked, signals, packs, c.id, period)!;
    resolveItem(packs, p.id, p.items[0]!.id, "accepted");
    resolveItem(packs, p.id, p.items[1]!.id, "rejected");
    applyPack(courses, packs, p.id);
    const rep = monthlyReport(courses, signals, runs, packs, c.id, period)!;
    expect(rep.accepted).toBe(1);
    expect(rep.rejected).toBe(1);
    expect(rep.state).toBe("fresh");
    // 46 days later → «проверяется»
    expect(freshnessState(c, Date.parse(`${period}-01T00:00:00Z`) + 46 * 86400e3)).toBe("checking");
  });

  it("zero budget → everything skipped, empty run", async () => {
    const { tracked, signals, runs, c } = mk();
    const out = await runRadarSweepBudgeted(tracked, signals, runs, c.id, fetcher, 0);
    expect(out.checked).toBe(0);
    expect(out.skipped).toBe(3);
    expect(out.kept).toHaveLength(0);
  });
});
