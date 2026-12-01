import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTutorStore } from "../src/tutor";
import { memBookStore, uploadBook } from "../src/books";
import { memUnitStore } from "../src/bookpipe";
import { makeApi } from "../src/api";
type S = ReturnType<typeof createServer>;
const mk = async () => {
  const store = memStore(), courses = memCourseStore(), progress = memProgressStore();
  const sch = memSchoolStore(), tutor = memTutorStore(), books = memBookStore(), units = memUnitStore();
  const srv = makeApi(store, courses, progress, undefined, {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, books, units, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, sch, undefined, tutor) as unknown as S;
  await new Promise<void>((r) => srv.listen(0, () => r()));
  const b = `http://localhost:${(srv.address() as { port: number }).port}`;
  return { srv, b, store, sch, tutor, books, units };
};
const req = async (u: string, m: string, o: { t?: string; b?: object } = {}) => {
  const r = await fetch(u, { method: m, headers: { "content-type": "application/json", ...(o.t ? { authorization: `Bearer ${o.t}` } : {}) }, body: o.b ? JSON.stringify(o.b) : undefined } as RequestInit);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const U = { region: "in", email: "s@x.io", displayName: "S", password: "secret-pw1", birthYear: 1985 };
const tok = async (b: string, email: string) => {
  await req(`${b}/auth/register`, "POST", { b: { ...U, email } });
  const l = await req(`${b}/auth/login`, "POST", { b: { region: "in", email, password: U.password } });
  return l.body.token as string;
};
describe("S-4 AI tutor", () => {
  it("school student needs ai_usage consent (negative: without → 403); grounded answer marked ИИ", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const t = await tok(b, U.email);
    const uid = store.userByEmail("in", U.email)!.id;
    sch.putSchool({ id: "s1", name: "Sc", region: "in", contractFlags: {}, createdAt: 1 });
    sch.putSchoolStudent({ userId: uid, schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    const bk = uploadBook(books, uid, { title: "Photosynthesis", format: "txt", rights: "mine" });
    units.putUnit({ id: "u1", bookId: bk.id, ownerUserId: uid, title: "Photosynthesis basics", summary: "Plants convert light into energy in chloroplasts", objective: "explain photosynthesis", prerequisites: [], related: [], level: 2, estMinutes: 5, mistakes: [], examples: [] } as never);
    const no = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "what is photosynthesis?" } });
    expect(no.status).toBe(403); // AI_USAGE_CONSENT_REQUIRED
    expect(no.body.error).toBe("AI_USAGE_CONSENT_REQUIRED");
    sch.putParentalConsent({ id: "pc1", studentId: uid, kind: "ai_usage", fileUri: "form.pdf", grantedByUserId: "sa", grantedAt: 1, revokedAt: null });
    const ok = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "what is photosynthesis?" } });
    expect(ok.status).toBe(200);
    const e = ok.body.entry as { aiMarked: boolean; flagged: boolean; answer: string };
    expect(e.aiMarked).toBe(true); // every AI answer carries the ИИ mark
    expect(e.flagged).toBe(false);
    expect(e.answer).toContain("Photosynthesis basics");
    srv.close();
  });
  it("ungrounded question → flagged to teacher queue; teacher answers → source teacher, unflagged (negative: other teacher 403)", async () => {
    const { srv, b, store, sch, books } = await mk();
    const teacher = await tok(b, "teach@x.io");
    const tid = store.userByEmail("in", "teach@x.io")!.id;
    const student = await tok(b, "stu@x.io");
    const sid = store.userByEmail("in", "stu@x.io")!.id;
    sch.putSchool({ id: "s1", name: "Sc", region: "in", contractFlags: {}, createdAt: 1 });
    sch.putSchoolStudent({ userId: sid, schoolId: "s1", classId: "c1", ageBand: 14, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    sch.putParentalConsent({ id: "pc1", studentId: sid, kind: "ai_usage", fileUri: "f", grantedByUserId: "sa", grantedAt: 1, revokedAt: null });
    // muse #82: the queue belongs to the CLASS teacher (role on the student's school/class), not the book owner
    store.putRole({ userId: tid, kind: "teacher", scope: { schoolId: "s1", classId: "c1" } });
    const bk = uploadBook(books, tid, { title: "Algebra", format: "txt", rights: "mine" });
    const r = await req(`${b}/tutor/ask`, "POST", { t: student, b: { bookId: bk.id, question: "zzqx wobble quantum" } });
    const e = r.body.entry as { id: string; flagged: boolean };
    expect(e.flagged).toBe(true);
    const other = await tok(b, "other@x.io");
    const denied = await req(`${b}/tutor/queue?courseId=${bk.id}`, "GET", { t: other });
    expect((denied.body.queue as unknown[]).length).toBe(0); // teacher of another class sees nothing
    const q = await req(`${b}/tutor/queue?courseId=${bk.id}`, "GET", { t: teacher });
    expect((q.body.queue as unknown[]).length).toBe(1); // teacher sees flagged only
    const ans = await req(`${b}/tutor/${e.id}/answer`, "POST", { t: teacher, b: { answer: "It is the term on page 12." } });
    const a = ans.body.entry as { source: string; aiMarked: boolean; flagged: boolean };
    expect(a.source).toBe("teacher");
    expect(a.aiMarked).toBe(false);
    expect(a.flagged).toBe(false);
    srv.close();
  });
  it("muse #82: danger screening (EN/HI/romanized) → flagged 'danger', no AI answer; grounding requires meaningful words", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const t = await tok(b, "stu2@x.io");
    const uid = store.userByEmail("in", "stu2@x.io")!.id;
    sch.putSchool({ id: "s1", name: "Sc", region: "in", contractFlags: {}, createdAt: 1 });
    sch.putSchoolStudent({ userId: uid, schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    sch.putParentalConsent({ id: "pc1", studentId: uid, kind: "ai_usage", fileUri: "f", grantedByUserId: "sa", grantedAt: 1, revokedAt: null });
    const bk = uploadBook(books, uid, { title: "Math", format: "txt", rights: "mine" });
    units.putUnit({ id: "u1", bookId: bk.id, ownerUserId: uid, title: "Fractions", summary: "halves and quarters", objective: "fractions", prerequisites: [], related: [], level: 2, estMinutes: 5, mistakes: [], examples: [] } as never);
    // muse's counterexample: bullying disclosure must NOT get a book cite
    const d = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "The boys in my class hit me every day, what do I do?" } });
    const de = d.body.entry as { flagged: boolean; flaggedReason: string; answer: string | null };
    expect(de.flagged).toBe(true);
    expect(de.flaggedReason).toBe("danger");
    expect(de.answer).toBeNull();
    // grounding gate: stopwords can't score — an off-book English question flags
    const g = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "What is the capital of France?" } });
    expect((g.body.entry as { flagged: boolean }).flagged).toBe(true);
    expect((g.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_grounding");
    srv.close();
  });
});

describe("S-4b DEBT: embeddings + Hindi coverage", () => {
  const seed = async (b: string, store: ReturnType<typeof memStore>, sch: ReturnType<typeof memSchoolStore>, email = "s4b@x.io") => {
    const t = await tok(b, email);
    const uid = store.userByEmail("in", email)!.id;
    sch.putSchool({ id: "s1", name: "Sc", region: "in", contractFlags: {}, createdAt: 1 });
    sch.putSchoolStudent({ userId: uid, schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    sch.putParentalConsent({ id: "pc1", studentId: uid, kind: "ai_usage", fileUri: "f", grantedByUserId: "sa", grantedAt: 1, revokedAt: null });
    return { t, uid };
  };
  const photoUnit = (uid: string, bk: { id: string }, hi?: { title: string; summary: string }) =>
    ({ id: "u1", bookId: bk.id, ownerUserId: uid, title: "Photosynthesis basics", summary: "Plants convert light into energy in chloroplasts", objective: "explain photosynthesis", prerequisites: [], related: [], level: 2, estMinutes: 5, mistakes: [], examples: [], ...(hi ? { hi } : {}) }) as never;
  it("paraphrase still grounds: 'how do plants turn sunlight into energy?' cites the photosynthesis unit (embeddings, not word-match)", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const { t, uid } = await seed(b, store, sch);
    const bk = uploadBook(books, uid, { title: "Bio", format: "txt", rights: "mine" });
    units.putUnit(photoUnit(uid, bk));
    const r = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "how do plants turn sunlight into energy?" } });
    const e = r.body.entry as { flagged: boolean; answer: string };
    expect(e.flagged).toBe(false); // no shared whole-word 'photosynthesis' — ngram embeddings catch the sense
    expect(e.answer).toContain("Photosynthesis basics");
    srv.close();
  });
  it("hi without translated units → no_hi_coverage flagged (never silent English); with hi → answer cites the translated title", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const { t, uid } = await seed(b, store, sch);
    const bk = uploadBook(books, uid, { title: "Bio", format: "txt", rights: "mine" });
    units.putUnit(photoUnit(uid, bk)); // no hi
    const miss = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "प्रकाश संश्लेषण क्या है?", lang: "hi" } });
    expect((miss.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_hi_coverage");
    expect((miss.body.entry as { answer: string | null }).answer).toBeNull();
    units.putUnit(photoUnit(uid, bk, { title: "प्रकाश संश्लेषण की मूल बातें", summary: "पौधे प्रकाश को हरितलवक में ऊर्जा में बदलते हैं" }));
    const ok = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "प्रकाश संश्लेषण कैसे होता है?", lang: "hi" } });
    const e = ok.body.entry as { flagged: boolean; answer: string };
    expect(e.flagged).toBe(false);
    expect(e.answer).toContain("प्रकाश संश्लेषण की मूल बातें");
    expect(e.answer).toContain("इकाई");
    srv.close();
  });
  it("🔴 off-curriculum questions abstain in EN/HI/Hinglish — coverage gate restored (muse @5eabb35)", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const { t, uid } = await seed(b, store, sch);
    const bk = uploadBook(books, uid, { title: "Math", format: "txt", rights: "mine" });
    units.putUnit({ id: "u1", bookId: bk.id, ownerUserId: uid, title: "Fractions", summary: "halves and quarters of a whole", objective: "fractions", prerequisites: [], related: [], level: 2, estMinutes: 5, mistakes: [], examples: [], hi: { title: "भिन्न की मूल बातें", summary: "पूर्ण के आधे और चौथाई भाग" } } as never);
    // EN: cosine alone clears 0.18 on shared trigrams — coverage gate must flag it
    const en = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "What is the capital of France?" } });
    expect((en.body.entry as { flagged: boolean }).flagged).toBe(true);
    expect((en.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_grounding");
    expect((en.body.entry as { answer: string | null }).answer).toBeNull();
    // HI (devanagari): unit IS translated, but the question is off-curriculum → no_grounding, not no_hi_coverage
    const hi = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "फ्रांस की राजधानी क्या है?", lang: "hi" } });
    expect((hi.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_grounding");
    expect((hi.body.entry as { answer: string | null }).answer).toBeNull();
    // Hinglish (romanized Hindi): same abstain — "France ki rajdhani kya hai?"
    const hg = await req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question: "France ki rajdhani kya hai?", lang: "hi" } });
    expect((hg.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_grounding");
    srv.close();
  });
  it("IN-9: ta/bn/mr tutor — answers only in the student's language, else honest 'not in this language'", async () => {
    const { srv, b, store, sch, books, units } = await mk();
    const { t, uid } = await seed(b, store, sch);
    const bk = uploadBook(books, uid, { title: "Bio", format: "txt", rights: "mine" });
    // unit with ONLY a Tamil l10n — bn/mr students get honest refusals, not English or Tamil leaks
    units.putUnit(Object.assign(photoUnit(uid, bk) as object, { l10n: { ta: { title: "ஒளிச்சேர்க்கை அடிப்படைகள்", summary: "தாவரங்கள் ஒளியை பசுங்கணிகத்தில் ஆற்றலாக மாற்றுகின்றன" } } }) as never);
    const ask = (lang: string, question: string) => req(`${b}/tutor/ask`, "POST", { t, b: { bookId: bk.id, question, lang } });
    const bn = await ask("bn", "সালোকসংশ্লেষণ কী?"); // no bn unit → honest
    expect((bn.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_bn_coverage");
    expect((bn.body.entry as { answer: string | null }).answer).toBeNull();
    const mr = await ask("mr", "प्रकाश संश्लेषण म्हणजे काय?");
    expect((mr.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_mr_coverage");
    const taOff = await ask("ta", "பிரான்சின் தலைநகரம் என்ன?"); // ta unit exists, but off-curriculum
    expect((taOff.body.entry as { flaggedReason: string }).flaggedReason).toBe("no_grounding");
    const ta = await ask("ta", "தாவரங்கள் ஒளியை ஆற்றலாக மாற்றுவது எப்படி?"); // on-curriculum → Tamil answer
    const e = ta.body.entry as { flagged: boolean; answer: string };
    expect(e.flagged).toBe(false);
    expect(e.answer).toContain("ஒளிச்சேர்க்கை அடிப்படைகள்");
    expect(e.answer).toContain("உங்கள் புத்தகத்திலிருந்து");
    srv.close();
  });
  it("glossary hi comes from the unit's translated title, not only the 12-word dict (DEBT #79)", async () => {
    const { buildGlossary } = await import("../src/rpg");
    const g = buildGlossary([{ id: "u1", title: "Magnetism basics", summary: "Magnetism pulls iron objects without touching them.", hi: { title: "चुंबकत्व की मूल बातें" } }]);
    const m = g.find((x) => x.term === "magnetism");
    expect(m).toBeTruthy();
    expect(m!.hi).toBe("चुंबकत्व की मूल बातें"); // 9-char term outside EN_HI — covered by the unit's own translation
  });
});
