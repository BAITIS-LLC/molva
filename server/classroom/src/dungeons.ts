// IN-8 «Кооперативное подземелье и боссы» (очередь 9, реш. 247): a course module
// = a dungeon; the squad — the class team (IN-2) or, for a student with no team,
// the AI companions (IN-6) — clears task-rooms; the finale is a shared boss-exam.
// Every member's contribution is credited; there are no losers (a failed room
// just stays open — repeat it). Monsters and bosses are ORIGINAL creatures and
// images from the Panchatantra / folk tales ONLY — never gods, sacred figures,
// or characters of religious epics (Kali, Ravana, Hanuman, Arjuna — neither as
// bosses nor as hero classes). The creature roster is a whitelist: picking a
// boss outside it is structurally impossible, and every free-text field still
// passes the IN-4 BANNED_STORY_RE scan.

import { createHash } from "node:crypto";
import { normAnswer } from "./qrcards";
import { bannedStoryText } from "./storyworlds";
import { CREATURE_ROSTER, creatureById } from "./creatures";
import { checkCreatureText } from "./bestiary";
import { memRaidStore, type RaidStore } from "./raid";

// IN-8/IN-13 DEBT (claude #112/#117 🟡): the boss roster IS the shared
// bestiary roster (creatures.ts) — one source of truth, one stop-list.
export interface DungeonCreature { id: string; name: string; kind: "original" | "panchatantra" | "folk" }
export const DUNGEON_CREATURES: DungeonCreature[] = CREATURE_ROSTER.map(({ id, name, kind }) => ({ id, name, kind }));

export interface DungeonRoom { id: string; ordinal: number; title: string; prompt: string; answerMac: string }
export interface Dungeon {
  id: string; schoolId: string; classId: string; title: string;
  rooms: DungeonRoom[];
  boss: { creatureId: string; name: string; prompt: string; answerMac: string };
  createdByUserId: string; createdAt: number;
}
export interface DungeonSolve { dungeonId: string; roomId: string; userId: string; at: number } // roomId "boss" = the exam

const mac = (roomId: string, answer: string) =>
  createHash("sha256").update(`dg1|${roomId}|${normAnswer(answer)}`).digest("hex");
export const verifyRoomAnswer = (r: { id: string; answerMac: string }, answer: string) => mac(r.id, answer) === r.answerMac;

export interface DungeonStore {
  putDungeon(d: Dungeon): void;
  dungeonById(id: string): Dungeon | undefined;
  dungeonsOfClass(classId: string): Dungeon[];
  putSolve(s: DungeonSolve): void;
  solvesOfDungeon(dungeonId: string): DungeonSolve[];
  /** V-10 course boss raids ride on the dungeon store (same class/team scope) */
  raids: RaidStore;
}
export const memDungeonStore = (): DungeonStore => {
  const dungeons = new Map<string, Dungeon>();
  const solves: DungeonSolve[] = [];
  return {
    putDungeon: (d) => void dungeons.set(d.id, d),
    dungeonById: (id) => dungeons.get(id),
    dungeonsOfClass: (classId) => [...dungeons.values()].filter((d) => d.classId === classId),
    putSolve: (s) => void solves.push(s),
    solvesOfDungeon: (id) => solves.filter((s) => s.dungeonId === id),
    raids: memRaidStore(),
  };
};

/** Build a dungeon: whitelist boss creature; every free-text field scanned. */
export function makeDungeon(
  id: string, schoolId: string, classId: string, title: string,
  rooms: { title: string; prompt: string; answer: string }[],
  boss: { creatureId: string; prompt: string; answer: string },
  createdByUserId: string,
): Dungeon | { error: string; term?: string } {
  const creature = creatureById(boss.creatureId);
  if (!creature) return { error: "BAD_CREATURE" };
  if (rooms.length === 0) return { error: "BAD_ROOMS" };
  for (const r of rooms) {
    if (!r.title?.trim() || !r.prompt?.trim() || !r.answer?.trim()) return { error: "BAD_ROOM" };
    const term = bannedStoryText(`${r.title} ${r.prompt}`);
    if (term) return { error: "BANNED_MONSTER", term };
    const cterm = checkCreatureText(`${r.title} ${r.prompt}`);
    if (cterm) return { error: "BANNED_MONSTER", term: cterm };
  }
  for (const t of [title, boss.prompt]) {
    const term = bannedStoryText(t);
    if (term) return { error: "BANNED_MONSTER", term };
    const cterm = checkCreatureText(t);
    if (cterm) return { error: "BANNED_MONSTER", term: cterm };
  }
  const dRooms: DungeonRoom[] = rooms.map((r, i) => ({
    id: `${id}-r${i + 1}`, ordinal: i + 1, title: r.title.trim(), prompt: r.prompt.trim(), answerMac: mac(`${id}-r${i + 1}`, r.answer),
  }));
  return {
    id, schoolId, classId, title: title.trim(), rooms: dRooms,
    boss: { creatureId: creature.id, name: creature.name, prompt: boss.prompt.trim(), answerMac: mac(`${id}-boss`, boss.answer) }, // solves store roomId "boss"; the MAC is bound to this dungeon
    createdByUserId, createdAt: Date.now(),
  };
}

/** Room clears when at least one squad member solves it; boss opens when all
 * rooms are cleared. Solves are per-member — every contribution is credited.
 * For a student viewer (`viewerUserId`), contributions carry only their own
 * solves plus the AI-companion squad — never other students' userIds
 * (реш. 247: no individual comparisons between classmates). Staff omit the
 * parameter and get the full detail. */
export function dungeonProgress(d: Dungeon, solves: DungeonSolve[], viewerUserId?: string) {
  const solversByRoom = new Map<string, Set<string>>();
  for (const s of solves) {
    if (!solversByRoom.has(s.roomId)) solversByRoom.set(s.roomId, new Set());
    solversByRoom.get(s.roomId)!.add(s.userId);
  }
  const clearedRoomIds = d.rooms.filter((r) => (solversByRoom.get(r.id)?.size ?? 0) > 0).map((r) => r.id);
  const bossCleared = (solversByRoom.get("boss")?.size ?? 0) > 0;
  const visible = viewerUserId ? solves.filter((s) => s.userId === viewerUserId || s.userId.startsWith("companion:")) : solves;
  return {
    clearedRoomIds,
    bossOpen: clearedRoomIds.length === d.rooms.length,
    bossCleared,
    done: bossCleared && clearedRoomIds.length === d.rooms.length,
    contributions: visible.map((s) => ({ roomId: s.roomId, userId: s.userId, at: s.at })),
  };
}
