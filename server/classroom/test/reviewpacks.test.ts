import { describe, expect, it } from "vitest";
import { memCourseStore, createCourse, publishCourse, enroll } from "../src/courses";
import { memTrackedStore, trackObject } from "../src/tracked";
import { memSignalStore, ingestSignals } from "../src/signals";
import { memReviewPackStore, buildReviewPack, resolveItem, applyPack } from "../src/reviewpacks";

const courses = memCourseStore(), tracked = memTrackedStore(),
  signals = memSignalStore(), packs = memReviewPackStore();

const c = publishCourse(courses, createCourse(courses, "owner1", { title: "UE", region: "us" }),
  [{ title: "Intro to Unreal Engine", durationSec: 1, packageUri: "mem://a" },
   { title: "Cameras in Unreal", durationSec: 1, packageUri: "mem://b" },
   { title: "Lighting basics", durationSec: 1, packageUri: "mem://c" }]);
enroll(courses, "student1", c.id, "us");

const ue = trackObject(tracked, c.id, { kind: "tool", name: "Unreal Engine", version: "5.5",
  sources: [{ kind: "release_notes", url: "https://x.dev", cadenceDays: 30, trust: "primary" }] });
const rpm = trackObject(tracked, c.id, { kind: "service", name: "Ready Player Me",
  sources: [{ kind: "shutdown_notice", url: "https://x.dev", cadenceDays: 30, trust: "primary" }] });
const off = trackObject(tracked, c.id, { kind: "tool", name: "GoneTool",
  sources: [{ kind: "vendor_blog", url: "https://x.dev", cadenceDays: 1, trust: "primary" }] });
off.enabled = false; tracked.put(off);

const ev = [{ url: "https://x.dev", fetchedAt: 1 }];
ingestSignals(signals, c.id, [
  { objectId: ue.id, type: "new_version", summary: "UE 5.6 released", confidence: "high", evidence: ev },
  { objectId: rpm.id, type: "shutdown", summary: "RPM shut down", confidence: "high", evidence: ev },
  { objectId: off.id, type: "new_version", summary: "GoneTool 2.0", confidence: "low", evidence: ev },
]);

describe("UP-3: impact analysis → ReviewPack", () => {
  it("severity by type; targets from name mentions; disabled objects skipped; dedup across packs", () => {
    const p = buildReviewPack(courses, tracked, signals, packs, c.id)!;
    expect(p.items).toHaveLength(2); // disabled object's signal excluded
    const crit = p.items.find((i) => i.severity === "critical")!;
    expect(crit.signalId).toBe(signals.signalsOf(c.id).find((s) => s.objectId === rpm.id)!.id);
    const imp = p.items.find((i) => i.severity === "important")!;
    expect(imp.targets.map((t) => t.kind)).toContain("lesson");
    const hit = imp.targets.filter((t) => t.kind === "lesson");
    expect(hit).toHaveLength(1); // only "Intro to Unreal Engine" contains the full name
    expect(hit[0]!.note).toBe("Intro to Unreal Engine");
    expect(imp.patch.summary).toContain("5.5"); // teaches pinned version
    // second build: signals already pending in p are not re-queued
    const p2 = buildReviewPack(courses, tracked, signals, packs, c.id)!;
    expect(p2.items).toHaveLength(0);
    expect(packs.packsOf(c.id)).toHaveLength(2);
  });
});

describe("UP-4: approval flow", () => {
  it("accept/edit/reject; apply → changelog + freshness stamp; rejected critical re-nags", () => {
    const courses = memCourseStore(), tracked = memTrackedStore(),
      signals = memSignalStore(), packs = memReviewPackStore();
    const c = publishCourse(courses, createCourse(courses, "o", { title: "C", region: "us" }),
      [{ title: "Ready Player Me avatars", durationSec: 1, packageUri: "mem://a" }]);
    const o = trackObject(tracked, c.id, { kind: "service", name: "Ready Player Me",
      sources: [{ kind: "shutdown_notice", url: "https://x.dev", cadenceDays: 30, trust: "primary" }] });
    ingestSignals(signals, c.id, [
      { objectId: o.id, type: "shutdown", summary: "RPM closed", confidence: "high", evidence: [{ url: "https://x.dev", fetchedAt: 1 }] },
    ]);
    const p1 = buildReviewPack(courses, tracked, signals, packs, c.id, "2026-10")!;
    const item = p1.items[0]!;
    expect(item.severity).toBe("critical");

    // reject → not applied → re-nagged next cycle
    resolveItem(packs, p1.id, item.id, "rejected");
    const applied1 = applyPack(courses, packs, p1.id);
    expect(applied1.changelog).toHaveLength(0);
    expect(applied1.freshnessStamp).toBe("2026-10");
    const p2 = buildReviewPack(courses, tracked, signals, packs, c.id, "2026-11")!;
    expect(p2.items).toHaveLength(1); // critical returns
    expect(p2.items[0]!.patch.detail).toContain("re-nagged");

    // edit requires patch text; apply accepted/edited only
    expect(() => resolveItem(packs, p2.id, p2.items[0]!.id, "edited")).toThrow("PATCH_REQUIRED");
    resolveItem(packs, p2.id, p2.items[0]!.id, "edited", "Swap RPM → custom avatar constructor");
    const applied2 = applyPack(courses, packs, p2.id);
    expect(applied2.freshnessStamp).toBe("2026-11");
    expect(applied2.changelog).toHaveLength(1);
    expect(applied2.changelog[0]!.status).toBe("edited");
    expect(applied2.changelog[0]!.summary).toContain("custom avatar");
    // resolving twice is an error
    expect(() => resolveItem(packs, p2.id, p2.items[0]!.id, "accepted")).toThrow("ALREADY_RESOLVED");
  });
});
