import { createHash, sign as cryptoSign, verify as cryptoVerify, createPublicKey } from "crypto";
import type { ServerIdentity } from "./classerver";

// ---------- IN-3 «QR-квесты в школе» (очередь 9) ----------
// Учитель печатает QR-карточки: payload подписан ключом класс-сервера и привязан
// к уроку (lessonId) или командному квесту (questId, IN-2). Ученик сканирует и
// решает офлайн — answerMac в payload позволяет проверить ответ без сети;
// сервер перепроверяет хэш при записи solve. Поддельный или чужой QR → отказ:
// подпись проверяется по ЭТОМУ class-server ключу, classId должен совпадать с
// классом ученика.

export interface QrCard {
  id: string;
  schoolId: string;
  classId: string;
  title: string;
  prompt: string;
  /** sha256("qr1|<cardId>|<norm(answer)>") — ответ в открытом виде нигде не хранится. */
  answerMac: string;
  lessonId: string | null;
  questId: string | null;
  createdByUserId: string;
  createdAt: number;
}
export interface QrSolve { cardId: string; userId: string; solvedAt: number }

/** Online brute-force cap (claude #107 🟡): answerMac is unsalted by design
 *  (offline check needs it), so the /solve route refuses after this many
 *  failed attempts per student per card. */
export const QR_SOLVE_ATTEMPTS = 10;

export interface QrCardStore {
  putCard(c: QrCard): void;
  cardById(id: string): QrCard | undefined;
  cardsOfClass(schoolId: string, classId: string): QrCard[];
  putSolve(s: QrSolve): void;
  solveOf(cardId: string, userId: string): QrSolve | undefined;
  solvesOfCard(cardId: string): QrSolve[];
  solvesOfUser(userId: string): QrSolve[];
  /** Failed-attempt counter for the solve-attempt cap. */
  attemptsOf(cardId: string, userId: string): number;
  setAttempts(cardId: string, userId: string, n: number): void;
}
export const memQrCardStore = (): QrCardStore => {
  const cards = new Map<string, QrCard>();
  const solves = new Map<string, QrSolve>(); // `${cardId}:${userId}` — solve idempotent per student
  const attempts = new Map<string, number>(); // `${cardId}:${userId}` → failed tries
  return {
    putCard: (c) => void cards.set(c.id, c),
    cardById: (id) => cards.get(id),
    cardsOfClass: (schoolId, classId) => [...cards.values()].filter((c) => c.schoolId === schoolId && c.classId === classId),
    putSolve: (s) => void solves.set(`${s.cardId}:${s.userId}`, s),
    solveOf: (cardId, userId) => solves.get(`${cardId}:${userId}`),
    solvesOfCard: (cardId) => [...solves.values()].filter((s) => s.cardId === cardId),
    solvesOfUser: (userId) => [...solves.values()].filter((s) => s.userId === userId),
    attemptsOf: (cardId, userId) => attempts.get(`${cardId}:${userId}`) ?? 0,
    setAttempts: (cardId, userId, n) => void attempts.set(`${cardId}:${userId}`, n),
  };
};

/** Normalized for answer matching: case/space-insensitive so «  Дели  » == «дели». */
export const normAnswer = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const qrAnswerMac = (cardId: string, answer: string) =>
  createHash("sha256").update(`qr1|${cardId}|${normAnswer(answer)}`).digest("hex");
export const verifyQrAnswer = (card: QrCard, answer: string) => qrAnswerMac(card.id, answer) === card.answerMac;

// ---- payload wire format ----
export const QR_PAYLOAD_PREFIX = "hrj.qr1.";
interface QrPayload { v: 1; id: string; schoolId: string; classId: string; title: string; prompt: string; answerMac: string; lessonId: string | null; questId: string | null }

/** Text the printed QR encodes: `hrj.qr1.<b64url(json)>.<ed25519 sig hex>` over the JSON bytes. */
export function encodeQrCard(identity: ServerIdentity, card: QrCard): string {
  const payload: QrPayload = {
    v: 1, id: card.id, schoolId: card.schoolId, classId: card.classId,
    title: card.title, prompt: card.prompt, answerMac: card.answerMac,
    lessonId: card.lessonId, questId: card.questId,
  };
  const json = JSON.stringify(payload);
  const sig = cryptoSign(null, Buffer.from(json, "utf8"), identity.privPem).toString("hex");
  return `${QR_PAYLOAD_PREFIX}${Buffer.from(json, "utf8").toString("base64url")}.${sig}`;
}

/** Refuses forged/foreign cards: signature must verify under THIS class-server's key. */
export function decodeQrCard(identity: ServerIdentity, raw: string): { payload: QrPayload } | { error: "BAD_PAYLOAD" | "BAD_SIG" } {
  if (!raw.startsWith(QR_PAYLOAD_PREFIX)) return { error: "BAD_PAYLOAD" };
  const dot = raw.lastIndexOf(".");
  if (dot <= QR_PAYLOAD_PREFIX.length) return { error: "BAD_PAYLOAD" };
  let json: string;
  try { json = Buffer.from(raw.slice(QR_PAYLOAD_PREFIX.length, dot), "base64url").toString("utf8"); }
  catch { return { error: "BAD_PAYLOAD" }; }
  const sigHex = raw.slice(dot + 1);
  let ok = false;
  try {
    ok = cryptoVerify(null, Buffer.from(json, "utf8"),
      createPublicKey({ key: Buffer.from(identity.pubDerB64, "base64"), format: "der", type: "spki" }),
      Buffer.from(sigHex, "hex"));
  } catch { ok = false; }
  if (!ok) return { error: "BAD_SIG" };
  let payload: QrPayload;
  try { payload = JSON.parse(json) as QrPayload; } catch { return { error: "BAD_PAYLOAD" }; }
  if (payload.v !== 1 || !payload.id || !payload.schoolId || !payload.classId || !payload.answerMac) return { error: "BAD_PAYLOAD" };
  return { payload };
}
