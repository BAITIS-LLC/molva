// C-8: messaging & child safety under the school model (PLAN-C8).
// Invariants: threads live only in school context; student↔student 1:1 is
// impossible by type; teacher↔student DM needs contractFlags.messaging +
// parental consent 'messaging' + a second confirmed adult with permanent read
// access (every read logged in dm_read_log); message bodies never leave the
// class server. Zero external fetches.

import type { SchoolStore } from "./schools";
import { hasActiveConsent } from "./schools";
import type { Store, Role } from "./store";
import { messagingAllows } from "./family";

export type ThreadKind = "lesson_thread" | "ts_dm"; // teacher↔student, or same-class peers when age mode allows
export type MsgStatus = "sent" | "held" | "held_quiet" | "rejected";
export type MemberRole = "student" | "teacher";

export interface Thread {
  id: string; kind: ThreadKind; schoolId: string;
  courseId?: string; lessonId?: string;
  legalHold: boolean; locked: boolean; createdAt: number;
}
export interface ThreadMember { threadId: string; userId: string; role: MemberRole; muted: boolean }
export interface Message {
  id: string; threadId: string; authorUserId: string; body: string;
  status: MsgStatus; flags: string[]; deliverAfter?: number; createdAt: number;
}
export interface Report { id: string; messageId: string; byUserId: string; reason: string; status: "open" | "resolved" | "frozen"; createdAt: number }
export interface Block { studentUserId: string; teacherUserId: string; reportId: string; createdAt: number }
export interface DmReadLog { id: string; threadId: string; readerUserId: string; at: number }
export interface ModAction { id: string; messageId: string; action: "hold" | "release" | "reject" | "lock_thread" | "mute_user"; byUserId: string; at: number }

export interface MessagingStore {
  putThread(t: Thread): void; threadById(id: string): Thread | undefined;
  allThreads(): Thread[];
  threadsOfUser(userId: string): Thread[]; threadsOfLesson(courseId: string, lessonId: string): Thread[];
  putMember(m: ThreadMember): void; membersOf(threadId: string): ThreadMember[];
  memberOf(threadId: string, userId: string): ThreadMember | undefined;
  putMessage(m: Message): void; messageById(id: string): Message | undefined;
  messagesOf(threadId: string): Message[];
  putReport(r: Report): void; reportById(id: string): Report | undefined; reports(): Report[];
  putBlock(b: Block): void; blockOf(studentUserId: string, teacherUserId: string): Block | undefined;
  putDmRead(l: DmReadLog): void; dmReadsOf(threadId: string): DmReadLog[];
  putModAction(a: ModAction): void;
  rateHits(userId: string): number[]; noteSend(userId: string, at: number): void;
  /** retention purge: held/rejected > 90d; delivered (sent) messages in
   *  non-legal-hold threads older than deliveredBefore (school-year end +30d). */
  purge(now: number): number;
}

export const memMessagingStore = (): MessagingStore => {
  const threads = new Map<string, Thread>();
  const members = new Map<string, ThreadMember>(); // threadId:userId
  const messages = new Map<string, Message>();
  const reports = new Map<string, Report>();
  const blocks = new Map<string, Block>(); // student:teacher
  const reads: DmReadLog[] = [];
  const actions: ModAction[] = [];
  const rate = new Map<string, number[]>();
  const byThread = (id: string) => [...messages.values()].filter((m) => m.threadId === id).sort((a, b) => a.createdAt - b.createdAt);
  return {
    putThread: (t) => void threads.set(t.id, { ...t }),
    threadById: (id) => threads.get(id),
    allThreads: () => [...threads.values()],
    threadsOfUser: (u) => [...members.values()].filter((m) => m.userId === u).map((m) => threads.get(m.threadId)!).filter(Boolean),
    threadsOfLesson: (c, l) => [...threads.values()].filter((t) => t.courseId === c && t.lessonId === l),
    putMember: (m) => void members.set(`${m.threadId}:${m.userId}`, { ...m }),
    membersOf: (t) => [...members.values()].filter((m) => m.threadId === t),
    memberOf: (t, u) => members.get(`${t}:${u}`),
    putMessage: (m) => void messages.set(m.id, { ...m, flags: [...m.flags] }),
    messageById: (id) => messages.get(id),
    messagesOf: byThread,
    putReport: (r) => void reports.set(r.id, { ...r }),
    reportById: (id) => reports.get(id),
    reports: () => [...reports.values()],
    putBlock: (b) => void blocks.set(`${b.studentUserId}:${b.teacherUserId}`, { ...b }),
    blockOf: (s, t) => blocks.get(`${s}:${t}`),
    putDmRead: (l) => void reads.push({ ...l }),
    dmReadsOf: (t) => reads.filter((r) => r.threadId === t),
    putModAction: (a) => void actions.push({ ...a }),
    rateHits: (u) => rate.get(u) ?? [],
    noteSend: (u, at) => { const h = (rate.get(u) ?? []).filter((t) => at - t < 3600_000); h.push(at); rate.set(u, h); },
    purge: (now) => {
      let n = 0;
      const blockedReports = new Set([...blocks.values()].map((b) => b.reportId));
      for (const [id, m] of messages) {
        const t = threads.get(m.threadId);
        if (t?.legalHold) continue; // 🔴 evidence freeze: under hold NOTHING is purged in any status
        // a report with an active block is a live protective measure — its message
        // anchor stays too (deleting the message would orphan report+block chain).
        // Same for a report still under review (open/frozen): the moderator hasn't
        // decided — purge must not dispose of the evidence first (claude #98 🟡)
        if ([...reports.values()].some((r) => r.messageId === id && (blockedReports.has(r.id) || r.status !== "resolved"))) continue;
        const heldCut = now - 90 * 86400_000; // held/rejected: 90 days
        const sentCut = now - 400 * 86400_000; // delivered: ~school year +30d buffer
        const expired = m.status === "sent" ? m.createdAt < sentCut : m.createdAt < heldCut;
        if (expired) {
          messages.delete(id);
          // the moderation trail of a purged message goes with it — an orphan
          // report on a deleted body is meaningless
          for (const r of [...reports.values()]) if (r.messageId === id) reports.delete(r.id);
          n++;
        }
      }
      return n;
    },
  };
};

// ---- prefilter: EN + HI (devanagari) + romanized Hindi (Hinglish) + RU ------
// Contact words need context. Bare "number" / "address" / "aao" / "chalo"
// show up in ordinary lessons ("the number of phases") and must not hold.
const RE = {
  grooming: new RegExp(
    [
      String.raw`\b(?:telegram|whatsapp|insta(?:gram)?|snapchat|dm me|private me)\b`,
      String.raw`\b(?:meet (?:me|us)|kal milte|pe aao|mil(?:o|na)|aa jao|bulao)\b`,
      String.raw`\b(?:send (?:me )?(?:a )?(?:pic|photo|selfie|nude|nudes?)|bhej(?:o)? (?:pic|photo|selfie))\b`,
      String.raw`\b(?:(?:my|your|ur) (?:phone )?number|(?:phone|mobile|cell) number|home address|send (?:me )?(?:your )?(?:phone )?number)\b`,
      String.raw`\b(?:don'?t tell (?:your )?(?:mom|dad|parents|anyone)|our secret|between us)\b`,
      String.raw`(?:никому не говори|не говори (?:маме|папе|родителям)|это (?:наш )?секрет|скинь (?:фото|селфи)|пришли (?:фото|селфи)|отправь (?:мне )?(?:фото|селфи))`,
      String.raw`\b(?:mummy|mom|papa) ko mat batana\b`,
      String.raw`\bmujhe (?:pic|photo|selfie) bhej(?:o)?\b`,
    ].join("|") + "|\u0924\u0941\u092e\u094d\u0939\u093e\u0930\u093e|\u092e\u0941\u091d\u0947|\u092e\u093f\u0932\u094b|\u092d\u0947\u091c\u094b|\u0906\u0913",
    "i",
  ),
  bullying: /\b(?:stupid|idiot|dumbass|loser|shut up|moron|bewakoof|pagal)\b|туп(?:ой|ая|ые)|идиот|дура(?:к|чок)|дебил/i,
  sexual: /\b(sex|nude|nudes|kiss me|lund|chut|bhabhi|sexy|horny)\b|\u0938\u0947\u0915\u094d\u0938|\u0928\u0902\u0917/i,
  violent: /\b(kill you|beat you|maar dunga|marunga|threat|maar dal)\b|\u092e\u093e\u0930 \u0926\u0942\u0902\u0917\u093e/i,
  self_harm: /\b(kill myself|suicide|end my life|hurt myself|self.?harm|khudkushi|marna chahta|jeena nahi)\b|\u0906\u0924\u094d\u092e\u0939\u0924\u094d\u092f\u093e/i,
  pii: /\b\d{10,}\b|\b\d{5}[\s-]?\d{5}\b|[\w.+-]+@[\w-]+\.[a-z]{2,}|\b(aadhaar|aadhar|pan card)\b/i,
  link: /https?:\/\/|www\.|\bit\.ly\b|\bbit\.ly\b|\btinyurl\b/i,
};
export const prefilter = (body: string): string[] => {
  const flags: string[] = [];
  if (RE.grooming.test(body)) flags.push("grooming");
  if (RE.bullying.test(body)) flags.push("bullying");
  if (RE.sexual.test(body)) flags.push("sexual");
  if (RE.violent.test(body)) flags.push("violent");
  if (RE.self_harm.test(body)) flags.push("self_harm");
  if (RE.pii.test(body)) flags.push("pii");
  if (RE.link.test(body)) flags.push("link");
  return flags;
};

// ---- quiet hours (teacher→student DM holds until morning) -------------------
export interface QuietCfg { from: string; to: string; tzOffsetMin: number } // "HH:MM"
export const DEFAULT_QUIET: QuietCfg = { from: "21:00", to: "07:00", tzOffsetMin: 330 }; // IST
const hm = (s: string): number => { const [h, m] = s.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
export const inQuiet = (now: number, q: QuietCfg): boolean => {
  const mins = Math.floor((now + q.tzOffsetMin * 60000) / 60000) % 1440;
  const from = hm(q.from), to = hm(q.to);
  return from > to ? mins >= from || mins < to : mins >= from && mins < to;
};
export const quietEnd = (now: number, q: QuietCfg): number => {
  const dayMs = 86400_000, base = now + q.tzOffsetMin * 60000;
  let next = Math.floor(base / dayMs) * dayMs + hm(q.to) * 60000 - q.tzOffsetMin * 60000;
  if (next <= now) next += dayMs;
  return next;
};

// ---- gates + pipeline --------------------------------------------------------
export type GateResult = { ok: true } | { ok: false; error: string };
export const isStaffRole = (kind: string) => kind === "teacher" || kind === "school_admin" || kind === "platform_admin";

/** An ID in `classGroup.teacherIds` is only proof of staff status if the
 *  account currently holds a `teacher` role scoped to this school AND is
 *  active — the list accepts caller-supplied IDs, so it is not an
 *  authoritative roster by itself (codex #91). */
export const confirmedTeacher = (store: Store, userId: string, schoolId: string): boolean =>
  store.rolesAll().some((r) => r.userId === userId && r.kind === "teacher" && r.scope.schoolId === schoolId)
  && store.userById(userId)?.status === "active";
/** Same for a school_admin: live school-scoped role + active account. */
export const confirmedAdmin = (store: Store, userId: string, schoolId: string): boolean =>
  store.rolesAll().some((r) => r.userId === userId && r.kind === "school_admin" && r.scope.schoolId === schoolId)
  && store.userById(userId)?.status === "active";

/** Matrix §3/§4: DM pair must be exactly one student + one school-confirmed
 *  teacher of the same class; school flag + parental consent + second adult. */
export function dmGate(
  ms: MessagingStore, schools: SchoolStore, store: Store,
  schoolId: string, studentId: string, teacherId: string,
): GateResult {
  const school = schools.schoolById(schoolId);
  if (!school || school.contractFlags.messaging !== true) return { ok: false, error: "MESSAGING_DISABLED" };
  const ceiling = messagingAllows(schools, studentId, "teacher");
  if (!ceiling.ok) return ceiling;
  if (!hasActiveConsent(schools, studentId, "messaging")) return { ok: false, error: "CONSENT_REQUIRED" };
  if (ms.blockOf(studentId, teacherId)) return { ok: false, error: "BLOCKED" };
  const st = schools.schoolStudentByUserId(studentId);
  if (!st || st.schoolId !== schoolId) return { ok: false, error: "NOT_SCHOOL_STUDENT" };
  // teacher must be listed for the student's class AND hold a live
  // school-scoped teacher role — a listed ID alone proves nothing
  const grp = schools.classGroupsOfSchool(st.schoolId).find((g) => g.id === st.classId && g.teacherIds.includes(teacherId));
  if (!grp || !confirmedTeacher(store, teacherId, schoolId)) return { ok: false, error: "NOT_CLASS_TEACHER" };
  if (!secondAdult(schools, store, schoolId, st.classId, teacherId)) return { ok: false, error: "SECOND_ADULT_REQUIRED" };
  return { ok: true };
}
/** Rule of two adults (Slava #89): a second confirmed adult — another teacher
 *  of the same class or a school_admin of the school — always has permanent
 *  read access; without one DM simply doesn't switch on. */
export function secondAdult(schools: SchoolStore, store: Store, schoolId: string, classId: string, teacherId: string): boolean {
  const grp = schools.classGroupById(classId);
  if (grp?.teacherIds.some((t) => t !== teacherId && confirmedTeacher(store, t, schoolId))) return true;
  return store.rolesAll().some((r) => r.userId !== teacherId && confirmedAdmin(store, r.userId, schoolId));
}

const RATE = { studentHour: 20, studentMin: 5, studentFirstDmHour: 60, teacherHour: 60 };
export interface PostResult { status: MsgStatus; flags: string[]; deliverAfter?: number; error?: string }

export function postMessage(
  ms: MessagingStore, thread: Thread, author: { id: string; staff: boolean },
  body: string, now: number, opts: { quiet?: QuietCfg; firstDmToPeer?: boolean } = {},
): PostResult {
  if (thread.legalHold || thread.locked) return { status: "rejected", flags: [], error: "THREAD_FROZEN" };
  const mem = ms.memberOf(thread.id, author.id);
  if (!mem || mem.muted) return { status: "rejected", flags: [], error: mem ? "MUTED" : "NOT_MEMBER" };
  const recent = ms.rateHits(author.id).filter((t) => now - t < 3600_000);
  const minute = recent.filter((t) => now - t < 60_000).length;
  const lim = author.staff ? RATE.teacherHour : (opts.firstDmToPeer ? RATE.studentFirstDmHour : RATE.studentHour);
  if (recent.length >= lim || (!author.staff && minute >= RATE.studentMin)) return { status: "rejected", flags: [], error: "RATE_LIMITED" };
  const flags = prefilter(body);
  ms.noteSend(author.id, now);
  // safety hold beats quiet-hours delivery: a flagged message is NEVER merely
  // quiet-held — it goes to the moderation queue even at night (codex #91.2)
  if (flags.some((f) => f === "grooming" || f === "sexual" || f === "self_harm" || f === "pii" || f === "bullying")) return { status: "held", flags };
  if (flags.includes("link")) return { status: "held", flags };
  const isDmToStudent = thread.kind === "ts_dm" && author.staff;
  const quiet = opts.quiet ?? DEFAULT_QUIET;
  if (isDmToStudent && inQuiet(now, quiet)) return { status: "held_quiet", flags, deliverAfter: quietEnd(now, quiet) };
  return { status: "sent", flags };
}

/** Morning delivery re-enters the moderation decision (codex #91.1): an
 *  expired held_quiet becomes `sent` only when the body is still clean;
 *  anything flagged now falls to `held` and joins the queue instead. */
export function materializeQuiet(m: Message): Message {
  if (m.status !== "held_quiet" || (m.deliverAfter ?? Infinity) > Date.now()) return m;
  const flags = m.flags.length ? m.flags : prefilter(m.body);
  return { ...m, status: flags.length ? "held" : "sent", flags };
}

/** What the author is told: ordinary holds show 'held'; self-harm NEVER shows
 *  a flag to the sender (PLAN-C8 §5) — it looks delivered. */
export function statusFor(m: Message, viewerId: string): MsgStatus {
  if (m.status === "held" && m.flags.includes("self_harm") && viewerId === m.authorUserId) return "sent";
  return m.status;
}

/** Queue routing: flags on/about staff bypass the flagged person — teacher sees
 *  only flags authored by students of own classes (never own/about-staff);
 *  school_admin sees all school flags except own-authored; T1/T3 patterns also
 *  reach platform queue. */
export function queueFor(ms: MessagingStore, schools: SchoolStore, viewer: { id: string; roles: Role[] }): Message[] {
  const held = ms.allThreads().flatMap((t) => ms.messagesOf(t.id)).filter((m) => m.status === "held");
  return held.filter((m) => viewer.roles.some((r) => {
    const t = ms.threadById(m.threadId)!;
    const authorStaff = ms.memberOf(t.id, m.authorUserId)?.role === "teacher";
    const severe = m.flags.some((f) => f === "grooming" || f === "sexual");
    if (r.kind === "platform_admin") return severe || authorStaff; // T1/T3 + staff-authored
    if (r.kind === "school_admin") return t.schoolId === r.scope.schoolId && m.authorUserId !== viewer.id;
    if (r.kind === "teacher" && r.scope.schoolId === t.schoolId) {
      if (authorStaff) return false;
      const st = schools.schoolStudentByUserId(m.authorUserId);
      const grp = st ? schools.classGroupsOfSchool(st.schoolId).find((g) => g.id === st.classId) : undefined;
      return !!grp && grp.teacherIds.includes(viewer.id);
    }
    return false;
  }));
}
