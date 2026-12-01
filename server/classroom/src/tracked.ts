/**
 * UP-1 — course radar: per-course watchlist of tracked objects, extracted from
 * lesson titles/knowledge terms, author-editable (ADR-UP D1/D2).
 * Signals themselves are UP-2; this milestone is the watchlist.
 */
import type { Course } from "./courses";

export type TrackedKind = "tool" | "api" | "service" | "standard" | "law" | "price" | "topic";
export interface Source {
  kind: "release_notes" | "registry" | "vendor_blog" | "shutdown_notice" | "arxiv";
  url: string;
  cadenceDays: number;       // how often an agent re-checks (default 30 — monthly module)
  trust: "primary" | "secondary";
}
export interface TrackedObject {
  id: string;
  courseId: string;
  kind: TrackedKind;
  name: string;             // "Unreal Engine", "MetaHuman"
  version?: string;         // pinned version taught; absent = track latest
  sources: Source[];        // whitelist only (ADR-UP D2)
  enabled: boolean;         // author can remove objects from the radar
  createdAt: number;
}

export interface TrackedStore {
  put(o: TrackedObject): void;
  objectsOf(courseId: string): TrackedObject[];
  byId(id: string): TrackedObject | undefined;
}
export function memTrackedStore(): TrackedStore {
  const m = new Map<string, TrackedObject>();
  return {
    put: (o) => void m.set(o.id, o),
    objectsOf: (cid) => [...m.values()].filter((o) => o.courseId === cid).sort((a, b) => a.name.localeCompare(b.name)),
    byId: (id) => m.get(id),
  };
}

const uuid = () => crypto.randomUUID();
const WHITELIST = new Set<Source["kind"]>(["release_notes", "registry", "vendor_blog", "shutdown_notice", "arxiv"]);

/** Add a tracked object manually (author). Dedupes on (courseId, lowercased name). */
export function trackObject(ts: TrackedStore, courseId: string,
  i: { kind: TrackedKind; name: string; version?: string; sources?: Source[] }): TrackedObject {
  const name = i.name.trim();
  if (!name) throw new Error("BAD_NAME");
  const dup = ts.objectsOf(courseId).find((o) => o.name.toLowerCase() === name.toLowerCase());
  if (dup) return dup;
  const sources = (i.sources ?? []).filter((s) => WHITELIST.has(s.kind) && /^https?:\/\//.test(s.url));
  const o: TrackedObject = {
    id: uuid(), courseId, kind: i.kind, name,
    ...(i.version ? { version: i.version } : {}),
    sources: sources.map((s) => ({ ...s, cadenceDays: s.cadenceDays ?? 30, trust: s.trust ?? "secondary" })),
    enabled: true, createdAt: Date.now(),
  };
  ts.put(o);
  return o;
}

/** Enable/disable a watchlist entry (author removes a false positive — never hard-deletes). */
export function setTrackedEnabled(ts: TrackedStore, id: string, enabled: boolean): TrackedObject {
  const o = ts.byId(id);
  if (!o) throw new Error("NO_TRACKED");
  o.enabled = enabled;
  ts.put(o);
  return o;
}

/**
 * Auto-extract candidate tracked objects from a course's lessons + glossary.
 * Heuristic (keep it deterministic, no NLP): matches lesson titles and glossary
 * terms against a keyword catalogue per course-curriculum tag (and generic
 * tool-like capitalized names). Pilot catalogue covers the UE course; courses
 * can extend via `extraHints`. Candidates land `enabled: true` — the author
 * prunes the list (ADR-UP D1: radar is a suggestion, author owns it).
 */
const UE_HINTS: { name: string; kind: TrackedKind; sources: Source[] }[] = [
  { name: "Unreal Engine", kind: "tool", sources: [
    { kind: "release_notes", url: "https://dev.epicgames.com/documentation/en-us/unreal-engine", cadenceDays: 30, trust: "primary" },
    { kind: "vendor_blog", url: "https://www.unrealengine.com/en-US/blog", cadenceDays: 30, trust: "secondary" },
  ] },
  { name: "Fab", kind: "service", sources: [
    { kind: "vendor_blog", url: "https://www.fab.com/", cadenceDays: 30, trust: "primary" },
  ] },
  { name: "MetaHuman", kind: "tool", sources: [
    { kind: "release_notes", url: "https://dev.epicgames.com/documentation/en-us/metahuman", cadenceDays: 30, trust: "primary" },
  ] },
  { name: "Twinmotion", kind: "tool", sources: [
    { kind: "release_notes", url: "https://dev.epicgames.com/documentation/en-us/twinmotion", cadenceDays: 30, trust: "secondary" },
  ] },
  { name: "UE hardware requirements", kind: "standard", sources: [
    { kind: "release_notes", url: "https://dev.epicgames.com/documentation/en-us/unreal-engine/hardware-and-software-specifications-for-unreal-engine", cadenceDays: 30, trust: "primary" },
  ] },
];

export function extractRadar(ts: TrackedStore, c: Course,
  extraHints: { name: string; kind: TrackedKind; sources?: Source[] }[] = []): TrackedObject[] {
  const haystack = [
    c.title, c.description,
    ...c.lessons.map((l) => l.title),
    ...(c.glossary ?? []).flatMap((g) => [g.term, g.definition]),
  ].join("\n").toLowerCase();
  const found: TrackedObject[] = [];
  const hints = [...UE_HINTS.map((h) => ({ ...h, sources: h.sources })), ...extraHints];
  for (const h of hints) {
    if (!haystack.includes(h.name.toLowerCase())) continue;
    found.push(trackObject(ts, c.id, { kind: h.kind, name: h.name, ...(h.sources ? { sources: h.sources } : {}) }));
  }
  return found; // dedup via trackObject → re-extraction is idempotent
}
