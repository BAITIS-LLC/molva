/**
 * Workbench: "match the target" craft instruments.
 *
 * A quiz asks what you know. Craft is what you can see, hear and do. On the
 * workbench the learner is shown (or played) a target — a colour, a motion, a
 * lit form, a tone — and reproduces it with the controls. The server set the
 * target and scores how close the attempt is.
 *
 * Rules:
 *  - The score is the learner's own. It is compared only with their earlier
 *    scores (a short history and a best); there is no table of other people.
 *  - The target has to be shown to be matched, so a round is practice, not an
 *    exam: a round that reaches the pass mark earns a small fixed XP, with a
 *    daily cap. Nothing bigger hangs on it.
 *  - No timer and no speed bonus: these are judgement tasks, and a rushed eye
 *    learns nothing.
 */
import { randomInt } from "node:crypto";
import { uuid } from "./auth";
import type { DisciplineId } from "./disciplines";

export type InstrumentId = "colour-match" | "easing-match" | "light-match" | "pitch-ear";
export interface Control { id: string; label: string; min: number; max: number; step: number; start: number; unit?: string; scale?: "log" }
export interface Instrument {
  id: InstrumentId; title: string; trains: string; how: string;
  /** disciplines whose craft this trains */ disciplines: DisciplineId[];
  controls: Control[];
}
export const PASS_SCORE = 70;
export const PAID_ROUNDS_PER_DAY = 6;
export const ROUND_TTL_MS = 30 * 60_000;
const HISTORY = 20;

export const INSTRUMENTS: readonly Instrument[] = [
  {
    id: "colour-match", title: "Повторите цвет", trains: "Видеть тон, насыщенность и светлоту как три отдельные величины",
    how: "Двигайте три ползунка, пока ваш образец не совпадёт с заданным.",
    disciplines: ["visual-design", "3d-art", "animation", "game-design"],
    controls: [
      { id: "h", label: "Тон", min: 0, max: 359, step: 1, start: 180, unit: "°" },
      { id: "s", label: "Насыщенность", min: 0, max: 100, step: 1, start: 50, unit: "%" },
      { id: "l", label: "Светлота", min: 0, max: 100, step: 1, start: 50, unit: "%" },
    ],
  },
  {
    id: "easing-match", title: "Повторите движение", trains: "Читать тайминг и интервалы: где движение медленное, а где быстрое",
    how: "Верхняя точка движется по скрытой кривой. Настройте свою кривую так, чтобы нижняя точка двигалась так же.",
    disciplines: ["animation", "visual-design", "game-design", "game-engines"],
    controls: [
      { id: "x1", label: "Начало · время", min: 0, max: 1, step: 0.01, start: 0.25 },
      { id: "y1", label: "Начало · разгон", min: 0, max: 1, step: 0.01, start: 0.25 },
      { id: "x2", label: "Конец · время", min: 0, max: 1, step: 0.01, start: 0.75 },
      { id: "y2", label: "Конец · торможение", min: 0, max: 1, step: 0.01, start: 0.75 },
    ],
  },
  {
    id: "light-match", title: "Повторите свет", trains: "Определять направление ключевого света по тени на форме",
    how: "Поворачивайте и поднимайте свет, пока тени на вашем шаре не станут как на образце.",
    disciplines: ["3d-art", "game-engines", "animation", "visual-design"],
    controls: [
      { id: "az", label: "Поворот (влево ↔ вправо)", min: -80, max: 80, step: 1, start: 0, unit: "°" },
      { id: "el", label: "Высота (снизу ↔ сверху)", min: -60, max: 60, step: 1, start: 0, unit: "°" },
    ],
  },
  {
    id: "pitch-ear", title: "Повторите тон", trains: "Слышать, где звук находится в частотном диапазоне",
    how: "Послушайте образец и двигайте ползунок, пока ваш тон не зазвучит так же. Лучше в наушниках и негромко.",
    disciplines: ["sound-design"],
    controls: [{ id: "hz", label: "Частота", min: 100, max: 8000, step: 1, start: 1000, unit: " Гц", scale: "log" }],
  },
];
const BY_ID = new Map(INSTRUMENTS.map((i) => [i.id, i]));
export const instrumentsFor = (d: DisciplineId | null): Instrument[] => INSTRUMENTS.filter((i) => !d || i.disciplines.includes(d));

type Values = Record<string, number>;
const rnd = (min: number, max: number) => min + randomInt(0, 1_000_001) / 1_000_000 * (max - min);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A target that is neither trivial nor at the edge of the controls. */
export function newTarget(id: InstrumentId): Values {
  switch (id) {
    case "colour-match": return { h: Math.round(rnd(0, 359)), s: Math.round(rnd(25, 95)), l: Math.round(rnd(25, 78)) };
    case "easing-match": return { x1: r2(rnd(0.05, 0.9)), y1: r2(rnd(0, 1)), x2: r2(rnd(0.1, 0.95)), y2: r2(rnd(0, 1)) };
    case "light-match": {
      // never straight on: a frontal light leaves no shadow to read
      let az = 0, el = 0;
      while (Math.abs(az) < 15 && Math.abs(el) < 15) { az = Math.round(rnd(-70, 70)); el = Math.round(rnd(-50, 50)); }
      return { az, el };
    }
    case "pitch-ear": return { hz: Math.round(120 * Math.pow(2, rnd(0, 5.5))) }; // 120 Hz … ~5.4 kHz, even per octave
  }
}

// ---- scoring ---------------------------------------------------------------
/** HSL → OKLab, so that a distance is a distance the eye agrees with. */
export function hslToOklab(h: number, s: number, l: number): [number, number, number] {
  const S = s / 100, L = l / 100, a = S * Math.min(L, 1 - L);
  const f = (n: number) => { const k = (n + h / 30) % 12; return L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const [r, g, b] = [lin(f(0)), lin(f(8)), lin(f(4))];
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}
/** y of a CSS cubic-bezier(x1,y1,x2,y2) at time x, by bisection on the curve parameter. */
export function bezierY(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const at = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (at(mid, x1, x2) < x) lo = mid; else hi = mid; }
  return at((lo + hi) / 2, y1, y2);
}
const dir = (az: number, el: number): [number, number, number] => {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
};
const pct = (closeness: number) => Math.max(0, Math.min(100, Math.round(closeness * 100)));

/** 0–100: how close the attempt is to the target. 100 only for a match the eye or ear cannot tell apart. */
export function scoreAttempt(id: InstrumentId, target: Values, attempt: Values): number {
  switch (id) {
    case "colour-match": {
      const a = hslToOklab(target.h!, target.s!, target.l!), b = hslToOklab(attempt.h!, attempt.s!, attempt.l!);
      const dE = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      // about 0.02 is a just-noticeable difference; 0.3 is a different colour
      return pct(1 - Math.max(0, dE - 0.01) / 0.3);
    }
    case "easing-match": {
      let sum = 0;
      for (let i = 1; i < 20; i++) {
        const x = i / 20;
        sum += Math.abs(bezierY(x, target.x1!, target.y1!, target.x2!, target.y2!) - bezierY(x, attempt.x1!, attempt.y1!, attempt.x2!, attempt.y2!));
      }
      // mean gap between the two motions, as a share of the whole travel
      return pct(1 - Math.max(0, sum / 19 - 0.01) / 0.3);
    }
    case "light-match": {
      const a = dir(target.az!, target.el!), b = dir(attempt.az!, attempt.el!);
      const angle = (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
      return pct(1 - Math.max(0, angle - 2) / 60);
    }
    case "pitch-ear": {
      const octaves = Math.abs(Math.log2(attempt.hz! / target.hz!));
      // within a quarter-tone is a match; an octave and a half away is a miss
      return pct(1 - Math.max(0, octaves - 1 / 24) / 1.5);
    }
  }
}

// ---- store -----------------------------------------------------------------
export interface Round { id: string; userId: string; instrument: InstrumentId; target: Values; createdAt: number }
export interface BenchRecord {
  key: string; userId: string; instrument: InstrumentId;
  best: number; rounds: number; passes: number;
  /** latest scores, oldest first */ history: number[];
  /** day → paid rounds on that day (only today's entry is read) */ paidDay: string; paidCount: number;
  updatedAt: number;
}
export interface WorkbenchStore {
  rounds: Map<string, Round>;
  putRecord(r: BenchRecord): void;
  record(userId: string, instrument: InstrumentId): BenchRecord | undefined;
  recordsOf(userId: string): BenchRecord[];
}
export function memWorkbenchStore(): WorkbenchStore {
  const recs = new Map<string, BenchRecord>();
  return {
    rounds: new Map(),
    putRecord: (r) => { recs.set(r.key, r); },
    record: (u, i) => recs.get(`${u}|${i}`),
    recordsOf: (u) => [...recs.values()].filter((r) => r.userId === u),
  };
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export interface WorkbenchCtx {
  method: string; path: string; body: Record<string, unknown>;
  user: { id: string } | undefined;
  store: WorkbenchStore;
  /** discipline of the learner's course, if it has one */
  discipline(userId: string): DisciplineId | null;
  earn(userId: string, ref: string): void;
  xpPerRound: number;
  now?: number;
  /** tests fix the target */ target?: (id: InstrumentId) => Values;
}
type Res = { status: number; body: unknown };

export function handleWorkbench(ctx: WorkbenchCtx): Res | null {
  const { method, path, body, user, store } = ctx;
  if (path !== "/workbench" && !path.startsWith("/workbench/")) return null;
  if (!user) return { status: 401, body: { error: "UNAUTHORIZED" } };
  const now = ctx.now ?? Date.now(), me = user.id;
  const paidToday = () => store.recordsOf(me).filter((r) => r.paidDay === dayOf(now)).reduce((a, r) => a + r.paidCount, 0);
  const pub = (r: BenchRecord | undefined) => ({ best: r?.best ?? null, rounds: r?.rounds ?? 0, passes: r?.passes ?? 0, history: r?.history ?? [] });

  if (method === "GET" && path === "/workbench") {
    const d = ctx.discipline(me);
    const mine = instrumentsFor(d);
    return { status: 200, body: {
      discipline: d,
      // the instruments of the learner's discipline first; the rest stay open — a designer may train an ear too
      instruments: [...mine, ...INSTRUMENTS.filter((i) => !mine.includes(i))].map((i) => ({ ...i, forYourCourse: mine.includes(i), ...pub(store.record(me, i.id)) })),
      passScore: PASS_SCORE, xpPerRound: ctx.xpPerRound,
      paidRoundsLeftToday: Math.max(0, PAID_ROUNDS_PER_DAY - paidToday()),
    } };
  }

  if (method === "POST" && path === "/workbench/rounds") {
    const inst = BY_ID.get(String(body.instrument) as InstrumentId);
    if (!inst) return { status: 404, body: { error: "NO_INSTRUMENT" } };
    for (const [id, r] of store.rounds) if (now - r.createdAt > ROUND_TTL_MS || (r.userId === me && r.instrument === inst.id)) store.rounds.delete(id);
    const round: Round = { id: uuid(), userId: me, instrument: inst.id, target: (ctx.target ?? newTarget)(inst.id), createdAt: now };
    store.rounds.set(round.id, round);
    return { status: 201, body: { roundId: round.id, instrument: inst.id, target: round.target, controls: inst.controls } };
  }

  const m = /^\/workbench\/rounds\/([^/]+)\/attempt$/.exec(path);
  if (m && method === "POST") {
    const round = store.rounds.get(m[1]!);
    if (!round || round.userId !== me || now - round.createdAt > ROUND_TTL_MS) return { status: 404, body: { error: "NO_ROUND" } };
    const inst = BY_ID.get(round.instrument)!;
    const raw = (body.values && typeof body.values === "object" ? body.values : {}) as Record<string, unknown>;
    const values: Values = {};
    for (const c of inst.controls) {
      const v = Number(raw[c.id]);
      if (!Number.isFinite(v) || v < c.min || v > c.max) return { status: 400, body: { error: "BAD_VALUE", control: c.id } };
      values[c.id] = v;
    }
    store.rounds.delete(round.id); // one attempt per round: the answer is revealed below
    const score = scoreAttempt(inst.id, round.target, values);
    const prev = store.record(me, inst.id);
    const passed = score >= PASS_SCORE;
    const sameDay = prev?.paidDay === dayOf(now);
    const paid = passed && paidToday() < PAID_ROUNDS_PER_DAY;
    const rec: BenchRecord = {
      key: `${me}|${inst.id}`, userId: me, instrument: inst.id,
      best: Math.max(prev?.best ?? 0, score), rounds: (prev?.rounds ?? 0) + 1, passes: (prev?.passes ?? 0) + (passed ? 1 : 0),
      history: [...(prev?.history ?? []), score].slice(-HISTORY),
      paidDay: dayOf(now), paidCount: (sameDay ? prev!.paidCount : 0) + (paid ? 1 : 0),
      updatedAt: now,
    };
    store.putRecord(rec);
    if (paid) ctx.earn(me, round.id);
    return { status: 200, body: {
      score, passed, target: round.target, yours: values,
      personalBest: score > (prev?.best ?? -1) && (prev?.rounds ?? 0) > 0,
      xp: paid ? ctx.xpPerRound : 0, ...pub(rec),
      paidRoundsLeftToday: Math.max(0, PAID_ROUNDS_PER_DAY - paidToday()),
    } };
  }
  return { status: 404, body: { error: "NO_ROUTE" } };
}
