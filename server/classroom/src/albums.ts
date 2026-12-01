/**
 * Course card albums + lesson secrets.
 *
 * Album: every course has a fixed list of card slots, so a learner sees what
 * they found and what is still waiting (and where to look):
 *   lessons  — one knowledge card per lesson (the lesson id is the card unit)
 *   battle   — the teacher's battle cards for this course
 *   trophies — the boss of each class raid on this course + the three personal trophies
 *   secrets  — one hidden card per video lesson (title stays "???" until found)
 * Cards that come from elsewhere (homework, dungeons, the merchant) are listed
 * as extra finds; they never count as "missing".
 *
 * Secrets: at a moment chosen by the server (per learner and lesson) a small
 * symbol shows on the lesson video. The player cannot skip ahead past what was
 * watched, and the server only accepts a claim once at least that much real
 * time has passed since the secret was armed — so it is found by watching.
 * The reward is a rare secret card for the album, once per lesson.
 */
import { createHash } from "node:crypto";
import type { Course } from "./courses";
import type { UnitCard } from "./rpg";
import { PERSONAL_TROPHIES } from "./raid";

export const SECRET_MIN_LESSON_SEC = 60;
export const SECRET_VISIBLE_SEC = 10;
export const SECRET_ARM_TTL_MS = 6 * 3600_000;

const h = (s: string, salt: string) => createHash("sha256").update(`${salt}|${s}`).digest().readUInt32BE(0) / 0xffffffff;

/** Where and when the secret appears for this learner in this lesson (null: lesson too short for one). */
export function secretMomentOf(userId: string, lessonId: string, durationSec: number): { atSec: number; x: number; y: number } | null {
  if (durationSec < SECRET_MIN_LESSON_SEC) return null;
  const key = `${userId}|${lessonId}`;
  return {
    atSec: Math.floor(durationSec * (0.2 + 0.6 * h(key, "t"))), // never in the first or last fifth
    x: Math.round((0.08 + 0.8 * h(key, "x")) * 100) / 100,
    y: Math.round((0.12 + 0.6 * h(key, "y")) * 100) / 100,
  };
}
export const secretUnitId = (lessonId: string) => `secret:${lessonId}`;

/** Server-side stopwatch: when each learner was shown a lesson's secret schedule. */
export interface SecretSessions { arm(userId: string, lessonId: string, now: number): number; armedAt(userId: string, lessonId: string, now: number): number | undefined }
export const memSecretSessions = (): SecretSessions => {
  const m = new Map<string, number>();
  const live = (k: string, now: number) => { const t = m.get(k); return t !== undefined && now - t < SECRET_ARM_TTL_MS ? t : undefined; };
  return {
    // re-opening the lesson does not restart the clock while a session is live
    arm: (u, l, now) => { const k = `${u}:${l}`; const t = live(k, now); if (t !== undefined) return t; m.set(k, now); if (m.size > 100_000) m.delete(m.keys().next().value!); return now; },
    armedAt: (u, l, now) => live(`${u}:${l}`, now),
  };
};

export type SlotKind = "lesson" | "battle" | "trophy" | "secret";
export interface AlbumSlot {
  unitId: string; kind: SlotKind; title: string; hint: string; found: boolean;
  /** When the wording belongs to the client (i18n/skins, ADR-SKINS §3): render
   *  these keys instead of title/hint, with `vars` substituted. */
  titleKey?: string; hintKey?: string; vars?: Record<string, string>;
  card?: { cardId: string; title: string; rarity: string; activationLevel: number; mastery: number; artSvg: string };
}
export interface Album {
  courseId: string; title: string;
  sections: { id: SlotKind; title: string; slots: AlbumSlot[] }[];
  found: number; total: number; secretsFound: number; secretsTotal: number;
  extras: NonNullable<AlbumSlot["card"]>[];
}

const summary = (c: UnitCard) => ({ cardId: c.id, title: c.title, rarity: c.rarity, activationLevel: c.activationLevel ?? 1, mastery: c.mastery, artSvg: c.artSvg });

export function buildAlbum(
  course: Course,
  owned: UnitCard[],
  battleTemplates: { id: string; title: string }[],
  raids: { creatureId: string; bossName: string }[],
): Album {
  const mine = new Map(owned.filter((c) => c.courseId === course.id).map((c) => [c.unitId, c]));
  const byLesson = new Map(owned.filter((c) => c.courseId === course.id).map((c) => [c.droppedFrom, c]));
  const slot = (unitId: string, kind: SlotKind, title: string, hint: string, keys?: { titleKey?: string; hintKey?: string; vars?: Record<string, string> }): AlbumSlot => {
    // a lesson slot is also filled by a card of one of the lesson's knowledge units
    const c = mine.get(unitId) ?? (kind === "lesson" ? byLesson.get(unitId) : undefined);
    return c ? { unitId, kind, title: c.title, hint, found: true, card: summary(c), ...keys } : { unitId, kind, title, hint, found: false, ...keys };
  };
  const lessons = [...course.lessons].sort((a, b) => a.ordinal - b.ordinal);
  const bosses = [...new Map(raids.map((r) => [r.creatureId, r])).values()];
  const sections: Album["sections"] = [
    { id: "lesson", title: "Уроки", slots: lessons.map((l) => slot(l.id, "lesson", l.title, `Пройдите урок «${l.title}».`)) },
    { id: "battle", title: "Боевые карточки", slots: battleTemplates.map((t) => slot(`template:${t.id}:${course.id}`, "battle", t.title, "Боевая карточка преподавателя: она попадёт к вам в руку в боях этого курса.")) },
    { id: "trophy", title: "Трофеи", slots: bosses.flatMap((b) => [
      slot(`boss:${b.creatureId}`, "trophy", b.bossName, "", { hintKey: "classroom.album.hint.boss", vars: { boss: b.bossName } }),
      ...Object.entries(PERSONAL_TROPHIES).map(([kind, meta]) => slot(`boss:${b.creatureId}:${kind}`, "trophy", b.bossName, "",
        { titleKey: `classroom.raid.trophy.${kind}.card`, hintKey: `classroom.raid.trophy.${kind}.hint`, vars: { boss: b.bossName } })),
    ]) },
    { id: "secret", title: "Секреты", slots: lessons.filter((l) => l.durationSec >= SECRET_MIN_LESSON_SEC).map((l) => {
      const s = slot(secretUnitId(l.id), "secret", "???", `Смотрите урок «${l.title}» внимательно.`);
      return s;
    }) },
  ].filter((s) => s.slots.length > 0) as Album["sections"];
  const all = sections.flatMap((s) => s.slots);
  const known = new Set(all.flatMap((s) => [s.unitId, s.card ? owned.find((o) => o.id === s.card!.cardId)?.unitId ?? "" : ""]));
  const secrets = all.filter((s) => s.kind === "secret");
  const counted = all.filter((s) => s.kind !== "secret");
  return {
    courseId: course.id, title: course.title, sections,
    found: counted.filter((s) => s.found).length, total: counted.length,
    secretsFound: secrets.filter((s) => s.found).length, secretsTotal: secrets.length,
    extras: [...mine.values()].filter((c) => !known.has(c.unitId)).map(summary),
  };
}
