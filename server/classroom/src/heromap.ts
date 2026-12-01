// heromap.ts — V-3 «Главная ученика = карта героя»: the student's current
// course as a quest map. Arcs = course sections (or one arc for a flat course);
// nodes = lessons in path order, then the section's check (gate) and, at the
// very end, the course exams as the boss. States are computed on the server
// from recorded facts only (progress, gate submissions, exam attempts,
// prologue placement) — the client never decides what is open.
//
// No comparisons with classmates and no scores: a node is done / current /
// open / locked (with a reason code) / boss.

import type { Course } from "./courses";

export type MapNodeState = "done" | "current" | "open" | "locked" | "boss";
export type LockReason = "gate" | "prev_gate";
export interface MapNode {
  id: string;
  kind: "lesson" | "check" | "boss";
  title: string;
  state: MapNodeState;
  lessonId?: string;
  /** locked nodes: why — `gate` + the check's title the student must pass first */
  reason?: LockReason;
  reasonTitle?: string;
  /** boss already beaten */
  cleared?: boolean;
  /** the prologue placed the student here */
  start?: boolean;
}
export interface MapArc { id: string; title: string; nodes: MapNode[] }
export interface HeroMap { courseId: string; title: string; arcs: MapArc[]; currentLessonId: string | null; doneLessons: number; totalLessons: number }

export interface HeroMapInput {
  course: Pick<Course, "id" | "title" | "lessons" | "sections">;
  /** lessons/sections already filtered to the student's program path */
  doneLessonIds: Set<string>;
  gates: { id: string; afterSectionId: string; title: string; accepted: boolean }[];
  exams: { id: string; title: string; passed: boolean }[];
  startLessonId: string | null;
}

export function buildHeroMap(i: HeroMapInput): HeroMap {
  const { course: c } = i;
  const lessons = [...c.lessons].sort((a, b) => a.ordinal - b.ordinal);
  const sections = [...c.sections].sort((a, b) => a.ordinal - b.ordinal);
  // a section is locked while any check after an EARLIER section is not accepted
  const blockingGate = (secOrdinal: number) =>
    i.gates.find((g) => {
      const gs = sections.find((s) => s.id === g.afterSectionId);
      return gs && gs.ordinal < secOrdinal && !g.accepted;
    });
  const groups: { id: string; title: string; ordinal: number; lessons: typeof lessons }[] = sections.length
    ? sections.map((s) => ({ id: s.id, title: s.title, ordinal: s.ordinal, lessons: lessons.filter((l) => l.sectionId === s.id) }))
        .filter((g) => g.lessons.length || i.gates.some((x) => x.afterSectionId === g.id))
    : [{ id: c.id, title: c.title, ordinal: 0, lessons }];
  // lessons outside any section ride in the first arc
  const loose = sections.length ? lessons.filter((l) => !l.sectionId || !sections.some((s) => s.id === l.sectionId)) : [];
  if (loose.length && groups[0]) groups[0].lessons = [...loose, ...groups[0].lessons];

  const isLocked = (sectionId: string | undefined) => {
    const s = sections.find((x) => x.id === sectionId);
    return s ? blockingGate(s.ordinal) : undefined;
  };
  // current = the placement start if it is still open, else the first open lesson
  const openLessons = lessons.filter((l) => !i.doneLessonIds.has(l.id) && !isLocked(l.sectionId));
  const current = (i.startLessonId && openLessons.find((l) => l.id === i.startLessonId)) || openLessons[0] || null;

  const arcs: MapArc[] = groups.map((g) => {
    const nodes: MapNode[] = g.lessons.map((l) => {
      const gate = isLocked(l.sectionId);
      const base = { id: l.id, kind: "lesson" as const, title: l.title, lessonId: l.id, ...(l.id === i.startLessonId ? { start: true } : {}) };
      if (i.doneLessonIds.has(l.id)) return { ...base, state: "done" as const };
      if (gate) return { ...base, state: "locked" as const, reason: "gate" as const, reasonTitle: gate.title };
      return { ...base, state: current && l.id === current.id ? "current" as const : "open" as const };
    });
    for (const gt of i.gates.filter((x) => x.afterSectionId === g.id)) {
      const before = isLocked(g.id);
      nodes.push({
        id: `gate:${gt.id}`, kind: "check", title: gt.title,
        state: gt.accepted ? "done" : before ? "locked" : "open",
        ...(before && !gt.accepted ? { reason: "prev_gate" as const, reasonTitle: before.title } : {}),
      });
    }
    return { id: g.id, title: g.title, nodes };
  });
  if (i.exams.length && arcs.length) {
    const last = arcs[arcs.length - 1]!;
    for (const e of i.exams) last.nodes.push({ id: `exam:${e.id}`, kind: "boss", title: e.title, state: "boss", ...(e.passed ? { cleared: true } : {}) });
  }
  return {
    courseId: c.id, title: c.title, arcs,
    currentLessonId: current?.id ?? null,
    doneLessons: lessons.filter((l) => i.doneLessonIds.has(l.id)).length,
    totalLessons: lessons.length,
  };
}
