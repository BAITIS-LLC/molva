// IN-2 «Командные квесты класса» (очередь 9, реш. 247): учитель делит класс на
// команды; квест засчитывается СУММОЙ вклада команды. Жёсткие границы:
//   - индивидуальных сравнений и рейтингов нет — per-user строки существуют
//     только для идемпотентного учёта вклада и НИКОГДА не сериализуются
//     (все выдачи — агрегаты по команде);
//   - видимость только внутри класса: ученик видит свой состав и только сумму
//     своей команды по каждому квесту; чужой класс/чужая школа — 404/403.

export interface ClassTeam {
  id: string;
  schoolId: string;
  classId: string;
  name: string;
  memberUserIds: string[];
  createdAt: number;
}

export const TEAM_QUEST_METRICS = ["complete_lesson", "pass_quiz", "review_cards", "submit_project"] as const;
export type TeamQuestMetric = (typeof TEAM_QUEST_METRICS)[number];
export const isTeamQuestMetric = (m: unknown): m is TeamQuestMetric => TEAM_QUEST_METRICS.includes(m as TeamQuestMetric);

export interface TeamQuest {
  id: string;
  schoolId: string;
  classId: string;
  title: string;
  metric: TeamQuestMetric;
  goal: number;
  createdByUserId: string;
  createdAt: number;
  doneAt: number | null;
}

export interface TeamContribution {
  questId: string;
  userId: string;
  count: number;
  updatedAt: number;
}

export interface TeamQuestStore {
  putTeam(t: ClassTeam): void;
  teamById(id: string): ClassTeam | undefined;
  teamsOfClass(classId: string): ClassTeam[];
  teamOfStudent(classId: string, userId: string): ClassTeam | undefined;
  deleteTeam(id: string): void;
  putQuest(q: TeamQuest): void;
  questById(id: string): TeamQuest | undefined;
  questsOfClass(classId: string): TeamQuest[];
  /** add `delta` to the member's personal counter; returns their new count */
  contribute(questId: string, userId: string, delta: number, at: number): number;
  /** hydrate/seed a counter row directly (pg boot path) */
  putContribution(c: TeamContribution): void;
  /** internal rows — aggregated views only; never serialized per-user */
  contributionsOfQuest(questId: string): TeamContribution[];
}

export function memTeamQuestStore(): TeamQuestStore {
  const teams = new Map<string, ClassTeam>();
  const quests = new Map<string, TeamQuest>();
  const contribs = new Map<string, TeamContribution>();
  const ck = (q: string, u: string) => `${q}:${u}`;
  return {
    putTeam: (t) => {
      // a student belongs to at most one team of the class — reshuffle moves them
      for (const o of teams.values()) {
        if (o.classId !== t.classId || o.id === t.id) continue;
        const rm = o.memberUserIds.filter((u) => !t.memberUserIds.includes(u));
        if (rm.length !== o.memberUserIds.length) teams.set(o.id, { ...o, memberUserIds: rm });
      }
      teams.set(t.id, t);
    },
    teamById: (id) => teams.get(id),
    teamsOfClass: (cid) => [...teams.values()].filter((t) => t.classId === cid),
    teamOfStudent: (cid, uid) => [...teams.values()].find((t) => t.classId === cid && t.memberUserIds.includes(uid)),
    deleteTeam: (id) => void teams.delete(id),
    putQuest: (q) => void quests.set(q.id, q),
    questById: (id) => quests.get(id),
    questsOfClass: (cid) => [...quests.values()].filter((q) => q.classId === cid),
    contribute: (questId, userId, delta, at) => {
      const c = contribs.get(ck(questId, userId)) ?? { questId, userId, count: 0, updatedAt: at };
      c.count += delta; c.updatedAt = at;
      contribs.set(ck(questId, userId), c);
      return c.count;
    },
    putContribution: (c) => void contribs.set(ck(c.questId, c.userId), c),
    contributionsOfQuest: (questId) => [...contribs.values()].filter((c) => c.questId === questId),
  };
}

/** Sum of CURRENT team members' contribution counters — aggregate-only view. */
export function teamTotal(store: TeamQuestStore, questId: string, team: ClassTeam | undefined): number {
  if (!team) return 0;
  const members = new Set(team.memberUserIds);
  return store.contributionsOfQuest(questId).filter((c) => members.has(c.userId)).reduce((s, c) => s + c.count, 0);
}
