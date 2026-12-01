// room.ts — V-6 «Комната урока» under the player: who of my team is in this
// lesson right now, and the team chat in quick phrases.
//
// Rules (Слава 22.10 + C-8 for minors):
//  - presence is only "in lesson / not" — no scores, no comparisons, no userIds
//    of classmates leave the server (display names only);
//  - chat v1 = quick phrases and reactions from a fixed list; free text is not
//    accepted at all here (the teacher-enabled free text comes with C-8 later);
//  - team-only (IN-2 class team), never one-to-one; the class teacher sees the
//    whole chat of the class; any message can be reported → teacher queue;
//  - quiet hours: sending is refused; retention 90 days (same as squad);
//  - AI companions answer only with labelled, whitelisted lines.

export const ROOM_RETENTION_MS = 90 * 24 * 3600 * 1000;
export const PRESENCE_TTL_MS = 90_000;      // beat every 60 s from the player
export const ROOM_RATE = { max: 6, windowMs: 60_000 };

/** Quick phrases — ids only on the wire; the client renders them via i18n. */
export const QUICK_PHRASES = ["help_this", "i_did_it", "boss_together", "almost_there", "good_job", "thanks"] as const;
export const REACTIONS = ["clap", "star", "strong"] as const;
export type PhraseId = (typeof QUICK_PHRASES)[number] | (typeof REACTIONS)[number];
export const isPhrase = (x: unknown): x is PhraseId =>
  (QUICK_PHRASES as readonly string[]).includes(x as string) || (REACTIONS as readonly string[]).includes(x as string);

/** Whitelisted, labelled companion lines (ids; text via i18n). */
export const COMPANION_LINES: Partial<Record<PhraseId, { companionId: string; line: string }>> = {
  help_this: { companionId: "hoot", line: "ai_try_simpler" },      // «Try "Explain simpler" on this part»
  i_did_it: { companionId: "spark", line: "ai_well_done" },
  boss_together: { companionId: "torti", line: "ai_team_ready" },
};

/** A reference to a shared game object, so every member sees it in their own skin
 *  (ADR-SKINS §5): "boss" renders via the skin lexicon, "zone" is a lesson topic
 *  (neutral wording for everyone). The server validates the shape; the client
 *  resolves the id against the party's live state. */
export type RoomRefType = "boss" | "zone";
export interface RoomRef { type: RoomRefType; id: string }
export const ROOM_REF_ID = /^[A-Za-z0-9:_-]{1,120}$/;
export const isRoomRef = (x: unknown): x is RoomRef => {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  return (r.type === "boss" || r.type === "zone") && typeof r.id === "string" && ROOM_REF_ID.test(r.id);
};

export interface RoomMessage {
  id: string;
  classId: string;
  teamId: string;
  lessonId: string;
  authorUserId: string | null;   // null = AI companion
  companionId?: string;
  phraseId: string;              // a QUICK_PHRASES/REACTIONS id or a COMPANION_LINES line id
  /** optional object reference attached to the phrase (ADR-SKINS §5) */
  ref?: RoomRef;
  reported: boolean;
  createdAt: number;
}

export interface RoomStore {
  put(m: RoomMessage): void;
  byId(id: string): RoomMessage | undefined;
  ofTeamLesson(teamId: string, lessonId: string): RoomMessage[];
  ofClass(classId: string): RoomMessage[];
  purge(now: number): number;
}

export function memRoomStore(): RoomStore {
  const m = new Map<string, RoomMessage>();
  const sorted = (xs: RoomMessage[]) => xs.sort((a, b) => a.createdAt - b.createdAt);
  return {
    put: (x) => void m.set(x.id, x),
    byId: (id) => m.get(id),
    ofTeamLesson: (t, l) => sorted([...m.values()].filter((x) => x.teamId === t && x.lessonId === l)),
    ofClass: (c) => sorted([...m.values()].filter((x) => x.classId === c)),
    purge: (now) => { let n = 0; for (const [k, v] of m) if (v.createdAt < now - ROOM_RETENTION_MS) { m.delete(k); n++; } return n; },
  };
}

/** Ephemeral presence: team × lesson → user → last beat. Never persisted. */
export class Presence {
  private beats = new Map<string, Map<string, number>>();
  beat(teamId: string, lessonId: string, userId: string, now = Date.now()) {
    const k = `${teamId}:${lessonId}`;
    let b = this.beats.get(k);
    if (!b) { b = new Map(); this.beats.set(k, b); }
    b.set(userId, now);
    for (const [u, t] of b) if (now - t > PRESENCE_TTL_MS) b.delete(u);
  }
  inLesson(teamId: string, lessonId: string, userId: string, now = Date.now()): boolean {
    const t = this.beats.get(`${teamId}:${lessonId}`)?.get(userId);
    return t !== undefined && now - t <= PRESENCE_TTL_MS;
  }
}

/** Sliding-window send limit per user. */
export class RoomRate {
  private hits = new Map<string, number[]>();
  allow(userId: string, now = Date.now()): boolean {
    const h = (this.hits.get(userId) ?? []).filter((t) => now - t < ROOM_RATE.windowMs);
    if (h.length >= ROOM_RATE.max) { this.hits.set(userId, h); return false; }
    h.push(now); this.hits.set(userId, h);
    return true;
  }
}
