// squad.ts — IN-6 «Отряд героя»: the student travels with a squad — classmates
// (their IN-2 class team) or AI companions, so nobody walks alone.
//
// Companion rules from the spec (enforced here):
//  - 3 fixed personas with roles: hint / checker / muse; always labelled
//    "AI companion" — they never pose as humans.
//  - Content is grounded in course units with the SAME retrieval gate as the
//    tutor (retrieve + coverage floor); ungrounded → a fixed safe template,
//    never a confident guess.
//  - C-8 prefilter runs on the student's text AND on the generated reply.
//  - No "best friend" claims, no personal questions, no romance — the reply
//    vocabulary is a whitelist of templates, verified by tests.
//  - Correspondence lives on the class server with 90-day retention.

import { prefilter } from "./messaging";
import { retrieve, unitL10n } from "./tutor";
import { memRoomStore, type RoomStore } from "./room";
import type { TutorLang, TutorUnit } from "./tutor";

export const SQUAD_RETENTION_MS = 90 * 24 * 3600 * 1000;

export type CompanionRole = "hint" | "checker" | "muse";
export interface Companion { id: string; name: string; role: CompanionRole; tag: "ai" }

/** Fixed roster — 3 AI companions, each self-labelled. Names are proper nouns
 *  (ADR-SKINS §5); the category label is a code the client renders via i18n. */
export const AI_COMPANIONS: Companion[] = [
  { id: "hoot", name: "Сова Угу", role: "hint", tag: "ai" },
  { id: "torti", name: "Черепаха Проверка", role: "checker", tag: "ai" },
  { id: "spark", name: "Светлячок Искра", role: "muse", tag: "ai" },
];
export const companionById = (id: unknown) => AI_COMPANIONS.find((c) => c.id === id);

export interface SquadMessage {
  id: string;
  userId: string;
  direction: "in" | "out"; // in = student wrote, out = companion replied
  companionId?: string;
  body: string;
  flags: string[];
  createdAt: number;
}

export interface SquadStore {
  putMsg(m: SquadMessage): void;
  msgsOf(userId: string): SquadMessage[];
  /** Periodic retention sweep (claude #110): hard-delete rows past the 90-day
   *  window — wired in main.ts like tutor/messaging purge. */
  purge(now: number): number;
  /** V-6 team chat of the lesson room (quick phrases) — same retention sweep */
  room: RoomStore;
}

export function memSquadStore(): SquadStore {
  const msgs = new Map<string, SquadMessage>();
  const room = memRoomStore();
  return {
    room,
    putMsg: (m) => void msgs.set(m.id, m),
    msgsOf: (u) => [...msgs.values()].filter((m) => m.userId === u).sort((a, b) => a.createdAt - b.createdAt),
    purge: (now) => { let n = room.purge(now); for (const [k, v] of msgs) if (v.createdAt < now - SQUAD_RETENTION_MS) { msgs.delete(k); n++; } return n; },
  };
}

/** Soft reply for flagged input (claude #110): never silent — the child is
 *  told to talk to a trusted adult and that the teacher was informed.
 *  claude #110 🟡 (DEBT): localized like every other companion line — the
 *  student's profile language picks the variant (ta/bn/mr machine drafts). */
export const DANGER_REPLIES: Record<TutorLang, string> = {
  // "en" is the base language of the course text: Russian in МОЛВА.
  en: "Это важно — расскажите преподавателю или взрослому, которому доверяете. Я уже сообщил преподавателю.",
  hi: "यह ज़रूरी है — कृपया अपने अध्यापक या किसी भरोसेमंद बड़े को बताओ; मैंने अध्यापक को सूचित कर दिया है।",
  ta: "இது முக்கியம் — உங்கள் ஆசிரியரிடமோ நம்பிக்கையான பெரியவரிடமோ சொல்லுங்கள்; நான் ஆசிரியருக்குத் தெரிவித்துவிட்டேன்.",
  bn: "এটা গুরুত্বপূর্ণ — তোমার শিক্ষক বা বিশ্বস্ত কোনো বড়োকে জানাও; আমি শিক্ষককে জানিয়ে দিয়েছি।",
  mr: "हे महत्त्वाचे आहे — कृपया शिक्षकांना किंवा विश्वासातील मोठ्या व्यक्तीला सांगा; मी शिक्षकांना कळवले आहे.",
};
export const DANGER_REPLY = DANGER_REPLIES.en;
export const dangerReply = (lang: TutorLang) => DANGER_REPLIES[lang] ?? DANGER_REPLY;

// ---- companion vocabulary (whitelisted templates) ---------------------------
// Whitelisted templates per TUTOR_LANG (muse #113 🟡 DEBT: ta/bn/mr, like the
// tutor — machine drafts). Ungrounded fallbacks are templates, not cites, so
// they always speak the student's language.
// Encouragement lines: generic, course-work only. NEVER: "best friend",
// personal questions, romance, claims of being human — the test asserts this.
const MUSE_LINES: Record<TutorLang, string[]> = {
  en: [
    "Хороший темп — ещё шаг, и эта тема ваша.",
    "Маленькие победы складываются — продолжайте.",
    "Каждый мастер когда-то начинал. Вы на верном пути.",
    "Смелая попытка — следующий урок ждёт.",
  ],
  hi: [
    "बढ़िया गति — एक कदम और और यह इकाई तुम्हारी है।",
    "छोटी जीतें जुड़ती जाती हैं — आगे बढ़ो, हीरो।",
    "हर माहिर कभी शुरुआत में था। तुम रास्ते पर हो।",
    "वह बहादुर कोशिश थी — अगला पाठ इंतज़ार कर रहा है।",
  ],
  ta: [
    "நல்ல வேகம் — இன்னும் ஒரு படி, இந்த அலகு உங்களுடையது.",
    "சிறிய வெற்றிகள் குவிகின்றன — முன்னேறு, ஹீரோ.",
    "ஒவ்வொரு நிபுணரும் ஒருகாலத்தில் தொடக்கத்தில் இருந்தார். நீங்கள் வழியில் இருக்கிறீர்கள்.",
    "அது துணிச்சலான முயற்சி — அடுத்த பாடம் காத்திருக்கிறது.",
  ],
  bn: [
    "দারুণ গতি — আরও এক ধাপ, এই ইউনিট তোমার।",
    "ছোট জয় জমা হয় — এগিয়ে যাও, হিরো।",
    "প্রত্যেক দক্ষ মানুষ একদিন নতুন ছিল। তুমি পথে আছো।",
    "সেটা সাহসী চেষ্টা ছিল — পরের পাঠ অপেক্ষা করছে।",
  ],
  mr: [
    "छान वेग — आणखी एक पाऊल आणि हा युनिट तुमचा.",
    "लहान जिंक जमा होतात — पुढे चला, हिरो.",
    "प्रत्येक तज्ज्ञ कधी नवशिक्या होता. तुम्ही वाटेवर आहात.",
    "ती धाडसी प्रयत्न होती — पुढचा धडा वाट पाहत आहे.",
  ],
};
const FALLBACKS: Record<TutorLang, { hint: string; check: string }> = {
  en: {
    hint: "Я могу отвечать только по материалам курса — спросите об уроке этой недели.",
    check: "Быстрая проверка — возьмите любую карточку урока и скажите себе её главную мысль.",
  },
  hi: {
    hint: "मैं सिर्फ़ तुम्हारी किताब की ओर इशारा कर सकता/सकती हूँ — इस हफ़्ते के पाठ के बारे में पूछो।",
    check: "छोटी जाँच — किसी भी पाठ-कार्ड का मुख्य विचार खुद से बताओ।",
  },
  ta: {
    hint: "உங்கள் புத்தகத்தை மட்டுமே சுட்டிக்காட்ட முடியும் — இந்த வார பாடத்தைப் பற்றி கேளுங்கள்.",
    check: "சிறிய சோதனை — ஏதேனும் பாட அட்டையின் முக்கிய கருத்தை நீங்களே சொல்லுங்கள்.",
  },
  bn: {
    hint: "আমি শুধু তোমার বইয়ের দিকে ইশারা করতে পারি — এই সপ্তাহের পাঠ নিয়ে জিজ্ঞাসা করো।",
    check: "ছোট পরীক্ষা — যেকোনো পাঠ-কার্ডের মূল ধারণা নিজে বলো।",
  },
  mr: {
    hint: "मी फक्त तुमच्या पुस्तकाकडे निर्देश करू शकतो — या आठवड्याच्या धड्याबद्दल विचारा.",
    check: "छोटी तपासणी — कोणत्याही धडा-कार्डाचा मुख्य विचार स्वतः सांगा.",
  },
};
const GROUNDED: Record<TutorLang, { hint: (title: string, id: string) => string; check: (title: string) => string }> = {
  en: {
    hint: (t, id) => `Из материалов курса: «${t}» — см. раздел ${id}.`,
    check: (t) => `Быстрая проверка — сможете объяснить «${t}» своими словами?`,
  },
  hi: {
    hint: (t, id) => `अपनी पुस्तक से: "${t}" — इकाई ${id} देखो।`,
    check: (t) => `छोटी जाँच — क्या तुम "${t}" अपने शब्दों में समझा सकते हो?`,
  },
  ta: {
    hint: (t, id) => `உங்கள் புத்தகத்திலிருந்து: "${t}" — அலகு ${id} பார்க்கவும்.`,
    check: (t) => `சிறிய சோதனை — "${t}" ஐ உங்கள் சொற்களில் விளக்க முடியுமா?`,
  },
  bn: {
    hint: (t, id) => `আপনার বই থেকে: "${t}" — ইউনিট ${id} দেখুন।`,
    check: (t) => `ছোট পরীক্ষা — "${t}" নিজের ভাষায় ব্যাখ্যা করতে পারবে?`,
  },
  mr: {
    hint: (t, id) => `तुमच्या पुस्तकातून: "${t}" — युनिट ${id} पहा.`,
    check: (t) => `छोटी तपासणी — "${t}" तुमच्या शब्दांत समजावू शकता का?`,
  },
};

/** Invite line appended to companion messages — AI speech content, stays server-side. */
export const squadNudgeText = (teamName: string, questTitle?: string) =>
  `Команде «${teamName}» пригодится ваша помощь${questTitle ? ` в задании «${questTitle}»` : ""} — присоединяйтесь к командному квесту, когда сможете.`;

/** Structured invite for the GET /me/squad field: the server sends data, the
 *  client renders the words from its i18n/skin (ADR-SKINS §3). */
export const squadNudge = (teamName: string, questTitle?: string) => ({ team: teamName, quest: questTitle ?? null });

/**
 * Build the companion reply for `role` to the student's `text`.
 * Returns {body, grounded} or {refused}. `nudge` is appended by the caller.
 */
export function companionReply(
  role: CompanionRole,
  text: string,
  units: TutorUnit[],
  msgCount: number,
  lang: TutorLang = "en",
): { body: string; grounded: boolean } | { refused: true } {
  // C-8 filter on the student's words first — flagged input gets no reply.
  if (prefilter(text).length) return { refused: true };
  const best = retrieve(text, units, lang); // muse #110: the student's own language, like the tutor
  // Grounded cite uses the unit's translation in the student's language —
  // retrieve() already skipped units with no l10n (same gate as the tutor).
  const title = best ? (lang === "en" ? best.u.title : (unitL10n(best.u, lang)?.title ?? best.u.title)) : "";
  if (role === "hint") {
    if (!best) return { body: FALLBACKS[lang].hint, grounded: false };
    return { body: GROUNDED[lang].hint(title, best.u.id), grounded: true };
  }
  if (role === "checker") {
    if (!best) return { body: FALLBACKS[lang].check, grounded: false };
    return { body: GROUNDED[lang].check(title), grounded: true };
  }
  // muse — encouragement from the whitelist, cycles by message count
  const lines = MUSE_LINES[lang];
  return { body: lines[msgCount % lines.length]!, grounded: false };
}

/** Post-reply safety net: run the C-8 prefilter on generated text too. */
export const replyIsSafe = (body: string) => prefilter(body).length === 0;
