/**
 * League: partners, opportunities (practice projects, internships, jobs),
 * applications, and the showcase of members' projects.
 *
 * Who is here: members (learners of any age the platform admits, and adults who
 * registered themselves), partner organisations (studios, schools, festivals),
 * teachers, and league moderators.
 *
 * Rules that are deliberate:
 *  - A partner is an organisation checked by a moderator. Anyone adult may apply;
 *    nothing a partner writes is shown to members until the organisation is approved.
 *  - Contact goes through the platform. An opportunity carries no phone numbers,
 *    e-mails or links; the organisation's site lives on its profile.
 *  - Jobs are for adults. A practice project or an internship states the age it is
 *    open from (14, 16 or 18).
 *  - A minor's application reaches the partner only after a teacher of the learner's
 *    school has confirmed it, and the partner's answer to a minor carries no contacts:
 *    the next step goes through that teacher.
 *  - The showcase is opt-in and moderated: the author submits a project; a moderator
 *    (for a minor, a teacher of their school) publishes it. There are no likes and no
 *    ranking; a moderator may feature a project.
 *  - A project can look for people: its author names the roles it needs, members
 *    ask to join, the author accepts or declines. A minor's request waits for a teacher
 *    of their school, as an application does. Requests carry no contacts.
 *  - A game can carry a web demo, played in a sandboxed frame, and members can keep it
 *    on their wishlist. Only the author sees how many people did: wishes are no ranking.
 */
import { buildView, type GameBuild } from "./gamebuilds";
import { uuid } from "./auth";
import type { SiteDocument, SiteImage } from "./site-content";
import { prefilter } from "./messaging";
import { isDisciplineId, type DisciplineId } from "./disciplines";
import type { LudoDraft } from "./ludograms";

export type OpportunityKind = "practice" | "internship" | "job";
export const OPPORTUNITY_KINDS: readonly OpportunityKind[] = ["practice", "internship", "job"];
export type WorkFormat = "remote" | "onsite" | "hybrid";
const FORMATS: readonly WorkFormat[] = ["remote", "onsite", "hybrid"];
export type LeagueDiscipline = DisciplineId | "other";
const AGES = [14, 16, 18] as const;

export interface Partner {
  id: string; ownerUserId: string;
  name: string; about: string; site: string | null; city: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number; decidedAt: number | null; decidedBy: string | null; note: string;
}
export interface Opportunity {
  id: string; partnerId: string; kind: OpportunityKind;
  title: string; summary: string; tasks: string; requirements: string;
  discipline: LeagueDiscipline; format: WorkFormat; city: string;
  paid: boolean; pay: string;
  /** the youngest member who may apply */ minAge: 14 | 16 | 18;
  durationWeeks: number | null; slots: number | null; deadline: number | null;
  status: "draft" | "open" | "closed";
  createdAt: number; publishedAt: number | null;
}
export interface Application {
  id: string; opportunityId: string; userId: string;
  note: string; portfolioUrl: string | null;
  /** a minor's application waits for a teacher: "waiting" → "confirmed" | "declined"; adults: "not_needed" */
  adult: "not_needed" | "waiting" | "confirmed" | "declined";
  confirmedBy: string | null;
  status: "sent" | "shortlisted" | "accepted" | "declined";
  reply: string; createdAt: number; decidedAt: number | null;
}
export interface ShowcaseProject {
  id: string; authorId: string;
  title: string; summary: string; discipline: LeagueDiscipline;
  link: string | null; team: string; year: number;
  status: "pending" | "published" | "rejected" | "withdrawn";
  featured: boolean; createdAt: number; decidedAt: number | null; decidedBy: string | null; note: string;
  /** where the project is: looking for people, being made, finished (older projects: finished) */
  stage?: ProjectStage;
  /** the roles the team still needs, by direction */
  roles?: LeagueDiscipline[];
  /** a game: it may be wishlisted */
  isGame?: boolean;
  /** a playable web build (https), shown in a sandboxed frame; checked with the project */
  demoUrl?: string | null;
  /** members the author accepted from join requests */
  memberIds?: string[];
  /** a web build uploaded to the league (gamebuilds.ts): played from this server, checked with the project */
  build?: GameBuild | null;
}
export type ProjectStage = "looking" | "in_progress" | "done";
export const PROJECT_STAGES: readonly ProjectStage[] = ["looking", "in_progress", "done"];
/** "I want to join": to the author; a minor's request first to a teacher of their school. */
export interface JoinRequest {
  id: string; projectId: string; userId: string; discipline: LeagueDiscipline; message: string;
  adult: "not_needed" | "waiting" | "confirmed" | "declined"; confirmedBy: string | null;
  status: "sent" | "accepted" | "declined"; reply: string; createdAt: number; decidedAt: number | null;
}
/** One person keeping one game on their wishlist. `on: false` once they take it off. */
export interface Wish { id: string; projectId: string; userId: string; on: boolean; at: number }

/** Who stands behind the league: an ambassador, a specialist, an expert, a sponsor. */
export type PersonKind = "ambassador" | "specialist" | "expert" | "sponsor";
export const PERSON_KINDS: readonly PersonKind[] = ["ambassador", "specialist", "expert", "sponsor"];
export interface LeaguePerson {
  id: string; kind: PersonKind;
  /** the account behind the card, if there is one: it may answer help requests */
  userId: string | null;
  name: string; role: string; about: string;
  disciplines: LeagueDiscipline[]; city: string; site: string | null;
  status: "pending" | "published" | "rejected" | "hidden";
  createdAt: number; decidedAt: number | null; decidedBy: string | null; note: string;
}
export type HelpCategory = "tools" | "consulting" | "publishing" | "producing" | "grants";
export const HELP_CATEGORIES: readonly HelpCategory[] = ["tools", "consulting", "publishing", "producing", "grants"];
/** Something the league points a member to: a tool, a programme, a grant call. Written by a moderator. */
export interface HelpResource {
  id: string; category: HelpCategory;
  title: string; summary: string; details: string; provider: string;
  link: string | null; /** a deadline, for grant calls and programmes */ until: number | null;
  status: "published" | "hidden"; createdAt: number; createdBy: string;
}
/** A member's request for help. A minor's request waits for a teacher, like an application. */
export interface HelpRequest {
  id: string; userId: string; category: HelpCategory;
  topic: string; text: string; projectLink: string | null;
  adult: "not_needed" | "waiting" | "confirmed" | "declined"; confirmedBy: string | null;
  status: "new" | "in_work" | "answered" | "closed";
  takenBy: string | null; reply: string; repliedBy: string | null;
  createdAt: number; decidedAt: number | null;
}

export type EventKind = "jam" | "workshop" | "lecture" | "screening" | "festival" | "contest" | "olympiad" | "meetup" | "other";
export const EVENT_KINDS: readonly EventKind[] = ["jam", "workshop", "lecture", "screening", "festival", "contest", "olympiad", "meetup", "other"];
/** Kinds of event that may run as a competition. */
export const COMPETITION_KINDS: readonly EventKind[] = ["jam", "festival", "contest", "olympiad"];
/**
 * A competition is something an organiser turns on for one event. Places and scores
 * appear only if they chose ranking; otherwise the results are awards only. Results
 * stay with the event: nothing is added up into a rating of a person.
 */
export interface Competition { ranking: boolean; criteria: string[]; prizes: string[]; resultsPublished: boolean }
export interface CompetitionResult { signupId: string; place: number | null; score: number | null; award: string; work: string }
/** A skin the organiser may fix for everyone (ADR-SKINS §6). The ids mirror the
 *  client's SKIN_IDS (apps/classroom/src/skin.ts); the words stay on the client. */
export type EventSkin = "neutral" | "signal" | "slavic";
export const EVENT_SKINS: readonly EventSkin[] = ["neutral", "signal", "slavic"];
/** Something of the league that happens on a date: a jam, a workshop, a screening. */
export interface LeagueEvent {
  id: string; kind: EventKind; discipline: LeagueDiscipline;
  title: string; summary: string; description: string;
  /** what to bring, conditions, how to get in */ details: string;
  /** the schedule, a line for each point */ programme: string;
  format: "online" | "onsite" | "hybrid"; city: string; place: string;
  /** shown only to people who are signed up */ onlineLink: string | null;
  /** the event's own page */ link: string | null;
  /** the date and time as the organiser set them, in the event's own time zone */
  day: string; endDay: string; startTime: string; endTime: string; timeZone: string;
  startsAt: number; endsAt: number;
  capacity: number | null; /** 0 = any age */ minAge: 0 | 14 | 16 | 18;
  registrationUntil: number | null;
  organizer: string; partnerId: string | null; createdBy: string;
  photo: { id: string; mime: string; file: string } | null;
  status: "draft" | "published" | "cancelled"; createdAt: number; publishedAt: number | null;
  competition?: Competition | null; results?: CompetitionResult[];
  /** one look for everyone, set by the organiser (ADR-SKINS §6); null = personal choice */
  skin?: EventSkin | null;
}
export interface EventSignup {
  id: string; eventId: string; userId: string;
  status: "going" | "waitlist" | "cancelled";
  /** a minor's place is held while a teacher of their school decides */
  adult: "not_needed" | "waiting" | "confirmed" | "declined"; confirmedBy: string | null;
  createdAt: number;
}

export interface LeagueStore {
  putSiteDocument(d: SiteDocument): void; siteDocument(id: string): SiteDocument | undefined;
  putSiteImage(d: SiteImage): void; siteImage(id: string): SiteImage | undefined;
  putEvent(e: LeagueEvent): void; event(id: string): LeagueEvent | undefined; events(): LeagueEvent[];
  putSignup(s: EventSignup): void; signup(id: string): EventSignup | undefined; signups(): EventSignup[];
  putPerson(p: LeaguePerson): void; person(id: string): LeaguePerson | undefined; people(): LeaguePerson[];
  putResource(r: HelpResource): void; resource(id: string): HelpResource | undefined; resources(): HelpResource[];
  putRequest(r: HelpRequest): void; request(id: string): HelpRequest | undefined; requests(): HelpRequest[];
  putPartner(p: Partner): void; partner(id: string): Partner | undefined; partners(): Partner[];
  putOpportunity(o: Opportunity): void; opportunity(id: string): Opportunity | undefined; opportunities(): Opportunity[];
  putApplication(a: Application): void; application(id: string): Application | undefined; applications(): Application[];
  putProject(p: ShowcaseProject): void; project(id: string): ShowcaseProject | undefined; projects(): ShowcaseProject[];
  putJoin(j: JoinRequest): void; join(id: string): JoinRequest | undefined; joins(): JoinRequest[];
  putWish(w: Wish): void; wishes(): Wish[];
  putLudogram(d: LudoDraft): void; ludogram(id: string): LudoDraft | undefined; ludograms(): LudoDraft[];
}
export function memLeagueStore(): LeagueStore {
  const siteDocuments = new Map<string, SiteDocument>(), siteImages = new Map<string, SiteImage>();
  const partners = new Map<string, Partner>(), opps = new Map<string, Opportunity>(), apps = new Map<string, Application>(), projects = new Map<string, ShowcaseProject>();
  const people = new Map<string, LeaguePerson>(), resources = new Map<string, HelpResource>(), requests = new Map<string, HelpRequest>();
  const events = new Map<string, LeagueEvent>(), signups = new Map<string, EventSignup>();
  const joins = new Map<string, JoinRequest>(), wishes = new Map<string, Wish>(), ludos = new Map<string, LudoDraft>();
  return {
    putSiteDocument: (d) => { siteDocuments.set(d.id, d); }, siteDocument: (id) => siteDocuments.get(id),
    putSiteImage: (d) => { siteImages.set(d.id, d); }, siteImage: (id) => siteImages.get(id),
    putEvent: (e) => { events.set(e.id, e); }, event: (id) => events.get(id), events: () => [...events.values()],
    putSignup: (x) => { signups.set(x.id, x); }, signup: (id) => signups.get(id), signups: () => [...signups.values()],
    putPerson: (p) => { people.set(p.id, p); }, person: (id) => people.get(id), people: () => [...people.values()],
    putResource: (r) => { resources.set(r.id, r); }, resource: (id) => resources.get(id), resources: () => [...resources.values()],
    putRequest: (r) => { requests.set(r.id, r); }, request: (id) => requests.get(id), requests: () => [...requests.values()],
    putPartner: (p) => { partners.set(p.id, p); }, partner: (id) => partners.get(id), partners: () => [...partners.values()],
    putOpportunity: (o) => { opps.set(o.id, o); }, opportunity: (id) => opps.get(id), opportunities: () => [...opps.values()],
    putApplication: (a) => { apps.set(a.id, a); }, application: (id) => apps.get(id), applications: () => [...apps.values()],
    putProject: (p) => { projects.set(p.id, p); }, project: (id) => projects.get(id), projects: () => [...projects.values()],
    putJoin: (j) => { joins.set(j.id, j); }, join: (id) => joins.get(id), joins: () => [...joins.values()],
    putWish: (w) => { wishes.set(w.id, w); }, wishes: () => [...wishes.values()],
    putLudogram: (d) => { ludos.set(d.id, d); }, ludogram: (id) => ludos.get(id), ludograms: () => [...ludos.values()],
  };
}

export const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[ \t]+\n/g, "\n").trim().slice(0, max) : "");
export function httpsLink(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try { const u = new URL(v.trim()); return u.protocol === "https:" && !u.username && !u.password && v.length <= 300 ? u.toString() : null; } catch { return null; }
}
export const HARM = ["grooming", "bullying", "sexual", "violent", "self_harm"];
export const CONTACT = ["pii", "link"];
/**
 * Ways to reach a person outside the platform, as people here write them. The shared
 * message filter knows e-mails, links and long digit runs; a league is also full of
 * "+7 912 345-67-89", "тг @nick" and "t.me/nick".
 * A messenger's name is a contact here, not a danger sign: between a studio and an adult
 * applicant it is ordinary, so it is taken out before the harm check and counted below.
 */
const MESSENGER = /\b(?:telegram|whatsapp|insta(?:gram)?|snapchat|viber|discord)\b|телеграм|ватсап|вотсап|вайбер|дискорд|(?<![\p{L}\p{N}])(?:тг|вк)(?![\p{L}\p{N}])/giu;
const PHONE = /(?:\+7|(?<!\d)8)[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)|\+\d[\d\s().-]{8,}\d/;
const HANDLE = /(?:^|[\s(,;:])@[a-z0-9_.]{3,}/i;
const SOCIAL = /\b(?:t\.me|vk\.com|vk\.me|wa\.me|discord\.gg)\b/i;
/** harm flags of the texts, and whether any of them carries a contact */
export function flagsOf(...texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) {
    const messenger = new RegExp(MESSENGER.source, MESSENGER.flags).test(t);
    for (const f of prefilter(t.replace(MESSENGER, " "))) out.add(f);
    if (messenger || PHONE.test(t) || HANDLE.test(t) || SOCIAL.test(t)) out.add("pii");
  }
  return [...out];
}

export interface LeagueCtx {
  method: string; path: string; query: URLSearchParams; body: Record<string, unknown>;
  user: { id: string } | undefined;
  store: LeagueStore;
  /** name to show, age in years if known, and whether the person is under 18 */
  person(id: string): { name: string; age: number | null; minor: boolean } | undefined;
  isModerator(id: string): boolean;
  /** is this adult a confirmed teacher of the learner's school */
  isTeacherOf(teacherId: string, learnerId: string): boolean;
  isTeacher(id: string): boolean;
  /** called once when an organisation is approved */
  onPartnerApproved(ownerUserId: string): void;
  now?: number;
}
export type Res = { status: number; body: unknown };
export const err = (status: number, error: string, extra: Record<string, unknown> = {}): Res => ({ status, body: { error, ...extra } });

export function handleLeague(ctx: LeagueCtx): Res | null {
  const { method, path, body, store } = ctx;
  if (path !== "/league" && !path.startsWith("/league/")) return null;
  const now = ctx.now ?? Date.now();

  const approved = (p: Partner | undefined): p is Partner => !!p && p.status === "approved";
  const visible = (o: Opportunity) => o.status === "open" && approved(store.partner(o.partnerId)) && (!o.deadline || o.deadline > now);
  const partnerCard = (p: Partner) => ({ id: p.id, name: p.name, about: p.about, site: p.site, city: p.city });
  const oppView = (o: Opportunity) => {
    const p = store.partner(o.partnerId)!;
    return { ...o, partner: partnerCard(p) };
  };

  // ---- public: what the landing page may show to anyone ----
  if (method === "GET" && path === "/league/summary") {
    const open = store.opportunities().filter(visible);
    return { status: 200, body: {
      partners: store.partners().filter((p) => p.status === "approved").map((p) => ({ name: p.name, city: p.city })),
      open: Object.fromEntries(OPPORTUNITY_KINDS.map((k) => [k, open.filter((o) => o.kind === k).length])),
      // numbers only: members' projects are for signed-in members and partners
      projects: store.projects().filter((x) => x.status === "published").length,
    } };
  }

  if (!ctx.user) return err(401, "UNAUTHORIZED");
  const me = ctx.user.id;
  const who = ctx.person(me);
  const myPartner = store.partners().find((p) => p.ownerUserId === me);
  const moderator = ctx.isModerator(me);

  if (method === "GET" && path === "/league/me") {
    return { status: 200, body: {
      partner: myPartner ?? null, moderator, teacher: ctx.isTeacher(me),
      // may answer help requests: a moderator, or a published specialist or expert
      helper: moderator || store.people().some((p) => p.userId === me && p.status === "published" && (p.kind === "expert" || p.kind === "specialist")),
      age: who?.age ?? null, minor: who?.minor ?? true,
    } };
  }

  // ---- partners ----------------------------------------------------------------
  if (path === "/league/partners" && method === "POST") {
    if (!who || who.minor) return err(403, "ADULTS_ONLY");
    if (myPartner && myPartner.status !== "rejected") return err(409, "ALREADY_A_PARTNER");
    const name = clean(body.name, 80), about = clean(body.about, 600), city = clean(body.city, 60);
    if (!name) return err(400, "NAME_REQUIRED");
    if (!about) return err(400, "ABOUT_REQUIRED", { hint: "what the organisation does" });
    if (body.site && !httpsLink(body.site)) return err(400, "BAD_LINK");
    if (flagsOf(name, about).some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    const p: Partner = { id: myPartner?.id ?? uuid(), ownerUserId: me, name, about, site: httpsLink(body.site), city, status: "pending", createdAt: now, decidedAt: null, decidedBy: null, note: "" };
    store.putPartner(p);
    return { status: 201, body: { partner: p } };
  }
  if (path === "/league/partners/mine" && method === "PUT") {
    if (!myPartner) return err(404, "NO_PARTNER");
    const about = clean(body.about, 600) || myPartner.about, city = body.city !== undefined ? clean(body.city, 60) : myPartner.city;
    if (body.site && !httpsLink(body.site)) return err(400, "BAD_LINK");
    if (flagsOf(about).some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    // the name is what was checked: changing it would need a new check
    const p = { ...myPartner, about, city, site: body.site !== undefined ? httpsLink(body.site) : myPartner.site };
    store.putPartner(p);
    return { status: 200, body: { partner: p } };
  }
  if (path === "/league/partners/pending" && method === "GET") {
    if (!moderator) return err(403, "FORBIDDEN");
    return { status: 200, body: { partners: store.partners().filter((p) => p.status === "pending").sort((a, b) => a.createdAt - b.createdAt).map((p) => ({ ...p, owner: ctx.person(p.ownerUserId)?.name ?? "" })) } };
  }
  const decidePartner = /^\/league\/partners\/([^/]+)\/decide$/.exec(path);
  if (decidePartner && method === "POST") {
    if (!moderator) return err(403, "FORBIDDEN");
    const p = store.partner(decidePartner[1]!);
    if (!p) return err(404, "NO_PARTNER");
    const approve = body.approve === true;
    const next: Partner = { ...p, status: approve ? "approved" : "rejected", decidedAt: now, decidedBy: me, note: clean(body.note, 300) };
    store.putPartner(next);
    if (approve && p.status !== "approved") ctx.onPartnerApproved(p.ownerUserId);
    return { status: 200, body: { partner: next } };
  }

  // ---- opportunities -----------------------------------------------------------
  const readOpportunity = (prev: Opportunity | null): Opportunity | Res => {
    const kind = body.kind !== undefined ? body.kind : prev?.kind;
    if (!OPPORTUNITY_KINDS.includes(kind as OpportunityKind)) return err(400, "BAD_KIND");
    const title = body.title !== undefined ? clean(body.title, 100) : prev?.title ?? "";
    const summary = body.summary !== undefined ? clean(body.summary, 400) : prev?.summary ?? "";
    const tasks = body.tasks !== undefined ? clean(body.tasks, 1200) : prev?.tasks ?? "";
    const requirements = body.requirements !== undefined ? clean(body.requirements, 800) : prev?.requirements ?? "";
    if (!title) return err(400, "TITLE_REQUIRED");
    if (!summary) return err(400, "SUMMARY_REQUIRED");
    if (!tasks) return err(400, "TASKS_REQUIRED", { hint: "what the person will do" });
    const pay = body.pay !== undefined ? clean(body.pay, 80) : prev?.pay ?? "";
    const city = body.city !== undefined ? clean(body.city, 60) : prev?.city ?? "";
    const flags = flagsOf(title, summary, tasks, requirements, pay, city);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if (flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED", { hint: "members answer through the platform; the organisation's site is on its profile" });
    const discipline = body.discipline !== undefined ? body.discipline : prev?.discipline ?? "other";
    if (discipline !== "other" && !isDisciplineId(discipline)) return err(400, "BAD_DISCIPLINE");
    const format = body.format !== undefined ? body.format : prev?.format ?? "remote";
    if (!FORMATS.includes(format as WorkFormat)) return err(400, "BAD_FORMAT");
    let minAge = Number(body.minAge !== undefined ? body.minAge : prev?.minAge ?? 18);
    if (!AGES.includes(minAge as 14)) return err(400, "BAD_MIN_AGE", { hint: "14, 16 or 18" });
    if (kind === "job") minAge = 18; // a job is for adults, whatever the form said
    const num = (v: unknown, lo: number, hi: number): number | null | "bad" => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isInteger(n) && n >= lo && n <= hi ? n : "bad";
    };
    const durationWeeks = body.durationWeeks !== undefined ? num(body.durationWeeks, 1, 104) : prev?.durationWeeks ?? null;
    const slots = body.slots !== undefined ? num(body.slots, 1, 500) : prev?.slots ?? null;
    if (durationWeeks === "bad" || slots === "bad") return err(400, "BAD_NUMBER");
    let deadline = prev?.deadline ?? null;
    if (body.deadline !== undefined) {
      const d = body.deadline === null || body.deadline === "" ? null : Number(new Date(body.deadline as string | number));
      if (d !== null && !Number.isFinite(d)) return err(400, "BAD_DEADLINE");
      deadline = d;
    }
    return {
      id: prev?.id ?? uuid(), partnerId: prev?.partnerId ?? myPartner!.id, kind: kind as OpportunityKind,
      title, summary, tasks, requirements, discipline: discipline as LeagueDiscipline, format: format as WorkFormat, city,
      paid: body.paid !== undefined ? body.paid === true : prev?.paid ?? false, pay,
      minAge: minAge as 14 | 16 | 18, durationWeeks, slots, deadline,
      status: prev?.status ?? "draft", createdAt: prev?.createdAt ?? now, publishedAt: prev?.publishedAt ?? null,
    };
  };

  if (path === "/league/opportunities" && method === "GET") {
    const q = ctx.query, kinds = (q.get("kind") ?? "").split(",").filter((k) => OPPORTUNITY_KINDS.includes(k as OpportunityKind));
    const text = (q.get("q") ?? "").trim().toLowerCase();
    const mine = new Map(store.applications().filter((a) => a.userId === me).map((a) => [a.opportunityId, a]));
    const list = store.opportunities().filter(visible)
      .filter((o) => !kinds.length || kinds.includes(o.kind))
      .filter((o) => !q.get("discipline") || o.discipline === q.get("discipline"))
      .filter((o) => !q.get("format") || o.format === q.get("format"))
      .filter((o) => !text || `${o.title} ${o.summary} ${o.tasks} ${o.city} ${store.partner(o.partnerId)?.name ?? ""}`.toLowerCase().includes(text))
      .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
    return { status: 200, body: { opportunities: list.map((o) => ({
      ...oppView(o),
      applied: mine.get(o.id)?.status ?? null,
      // told up front, so nobody writes an application they cannot send
      canApply: !!who && who.age !== null && who.age >= o.minAge && !mine.has(o.id) && store.partner(o.partnerId)!.ownerUserId !== me,
      tooYoung: !!who && (who.age === null || who.age < o.minAge),
    })) } };
  }
  if (path === "/league/opportunities/mine" && method === "GET") {
    if (!myPartner) return err(404, "NO_PARTNER");
    const mine = store.opportunities().filter((o) => o.partnerId === myPartner.id).sort((a, b) => b.createdAt - a.createdAt);
    return { status: 200, body: { opportunities: mine.map((o) => {
      const apps = store.applications().filter((a) => a.opportunityId === o.id && (a.adult === "not_needed" || a.adult === "confirmed"));
      return { ...o, applications: apps.length, fresh: apps.filter((a) => a.status === "sent").length };
    }) } };
  }
  if (path === "/league/opportunities" && method === "POST") {
    if (!myPartner || myPartner.status === "rejected") return err(403, "NOT_A_PARTNER");
    const o = readOpportunity(null);
    if ("status" in o && typeof o.status === "number") return o as Res;
    store.putOpportunity(o as Opportunity);
    return { status: 201, body: { opportunity: o } };
  }
  const oppRoute = /^\/league\/opportunities\/([^/]+)(?:\/(status|apply|applications))?$/.exec(path);
  if (oppRoute && oppRoute[1] !== "mine") {
    const o = store.opportunity(oppRoute[1]!);
    const owner = !!o && !!myPartner && o.partnerId === myPartner.id;
    if (!o || (!owner && !visible(o) && !moderator)) return err(404, "NO_OPPORTUNITY");
    const action = oppRoute[2];
    if (!action && method === "GET") return { status: 200, body: { opportunity: oppView(o) } };
    if (!action && method === "PUT") {
      if (!owner) return err(403, "FORBIDDEN");
      const next = readOpportunity(o);
      if ("status" in next && typeof next.status === "number") return next as Res;
      store.putOpportunity(next as Opportunity);
      return { status: 200, body: { opportunity: next } };
    }
    if (action === "status" && method === "POST") {
      // a moderator may close anything; only the owner opens
      if (!owner && !(moderator && body.status === "closed")) return err(403, "FORBIDDEN");
      const status = body.status;
      if (status !== "open" && status !== "closed" && status !== "draft") return err(400, "BAD_STATUS");
      if (status === "open" && !approved(myPartner)) return err(409, "PARTNER_NOT_APPROVED", { hint: "the organisation is still being checked" });
      const next: Opportunity = { ...o, status, publishedAt: status === "open" ? o.publishedAt ?? now : o.publishedAt };
      store.putOpportunity(next);
      return { status: 200, body: { opportunity: next } };
    }
    if (action === "apply" && method === "POST") {
      if (!visible(o)) return err(409, "CLOSED");
      if (owner) return err(403, "OWN_OPPORTUNITY");
      if (!who || who.age === null || who.age < o.minAge) return err(403, "TOO_YOUNG", { minAge: o.minAge });
      if (store.applications().some((a) => a.opportunityId === o.id && a.userId === me)) return err(409, "ALREADY_APPLIED");
      const note = clean(body.note, 800);
      if (!note) return err(400, "NOTE_REQUIRED", { hint: "why you, in a few lines" });
      if (body.portfolioUrl && !httpsLink(body.portfolioUrl)) return err(400, "BAD_LINK");
      const flags = flagsOf(note);
      if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
      if (who.minor && flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED", { hint: "your teacher passes on how to reach you" });
      const a: Application = {
        id: uuid(), opportunityId: o.id, userId: me, note, portfolioUrl: httpsLink(body.portfolioUrl),
        adult: who.minor ? "waiting" : "not_needed", confirmedBy: null, status: "sent", reply: "", createdAt: now, decidedAt: null,
      };
      store.putApplication(a);
      return { status: 201, body: { application: a } };
    }
    if (action === "applications" && method === "GET") {
      if (!owner) return err(403, "FORBIDDEN");
      // a minor's application is not here until a teacher has confirmed it
      const list = store.applications().filter((a) => a.opportunityId === o.id && (a.adult === "not_needed" || a.adult === "confirmed")).sort((a, b) => a.createdAt - b.createdAt);
      return { status: 200, body: { applications: list.map((a) => {
        const p = ctx.person(a.userId);
        return { ...a, applicant: { name: p?.name ?? "", minor: p?.minor ?? true, age: p?.age ?? null } };
      }) } };
    }
    return err(405, "METHOD_NOT_ALLOWED");
  }

  // ---- applications ------------------------------------------------------------
  if (path === "/league/applications/mine" && method === "GET") {
    const list = store.applications().filter((a) => a.userId === me).sort((a, b) => b.createdAt - a.createdAt);
    return { status: 200, body: { applications: list.map((a) => {
      const o = store.opportunity(a.opportunityId);
      return { ...a, opportunity: o ? { id: o.id, title: o.title, kind: o.kind, partner: store.partner(o.partnerId)?.name ?? "" } : null };
    }) } };
  }
  if (path === "/league/applications/to-confirm" && method === "GET") {
    if (!ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    const list = store.applications().filter((a) => a.adult === "waiting" && ctx.isTeacherOf(me, a.userId)).sort((a, b) => a.createdAt - b.createdAt);
    return { status: 200, body: { applications: list.map((a) => {
      const o = store.opportunity(a.opportunityId);
      return { ...a, learner: ctx.person(a.userId)?.name ?? "", opportunity: o ? { ...oppView(o) } : null };
    }) } };
  }
  const appRoute = /^\/league\/applications\/([^/]+)\/(confirm|decide)$/.exec(path);
  if (appRoute && method === "POST") {
    const a = store.application(appRoute[1]!);
    const o = a && store.opportunity(a.opportunityId);
    if (!a || !o) return err(404, "NO_APPLICATION");
    if (appRoute[2] === "confirm") {
      if (!ctx.isTeacherOf(me, a.userId)) return err(404, "NO_APPLICATION");
      if (a.adult !== "waiting") return err(409, "ALREADY_DECIDED");
      const next: Application = { ...a, adult: body.ok === false ? "declined" : "confirmed", confirmedBy: me };
      store.putApplication(next);
      return { status: 200, body: { application: next } };
    }
    if (!myPartner || o.partnerId !== myPartner.id) return err(404, "NO_APPLICATION");
    if (a.adult === "waiting" || a.adult === "declined") return err(404, "NO_APPLICATION");
    const status = body.status;
    if (status !== "shortlisted" && status !== "accepted" && status !== "declined") return err(400, "BAD_STATUS");
    const reply = clean(body.reply, 600);
    const flags = flagsOf(reply);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if ((ctx.person(a.userId)?.minor ?? true) && flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACT_VIA_TEACHER", { hint: "this member is under 18: the next step goes through their teacher" });
    const next: Application = { ...a, status, reply, decidedAt: now };
    store.putApplication(next);
    return { status: 200, body: { application: next } };
  }

  // ---- showcase ----------------------------------------------------------------
  // a minor is shown by first name only
  const shownName = (id: string) => { const a = ctx.person(id); return a ? (a.minor ? a.name.split(/\s+/)[0]! : a.name) : ""; };
  const wishCount = (projectId: string) => store.wishes().filter((w) => w.projectId === projectId && w.on).length;
  const projectView = (p: ShowcaseProject) => {
    const mine = p.authorId === me;
    return {
      id: p.id, title: p.title, summary: p.summary, discipline: p.discipline, link: p.link, team: p.team, year: p.year, featured: p.featured, createdAt: p.createdAt,
      author: { name: shownName(p.authorId), mine }, status: p.status,
      stage: p.stage ?? "done", roles: p.roles ?? [], isGame: p.isGame === true, demoUrl: p.demoUrl ?? null,
      build: p.isGame ? buildView(p.build, mine || moderator || ctx.isTeacherOf(me, p.authorId)) : null,
      members: (p.memberIds ?? []).map(shownName).filter(Boolean),
      wished: !!me && store.wishes().some((w) => w.projectId === p.id && w.userId === me && w.on),
      // how many people keep it on their wishlist: for the author and moderators only — no ranking
      ...(mine || moderator ? { wishes: wishCount(p.id) } : {}),
    };
  };
  const mayModerate = (p: ShowcaseProject) => moderator || ctx.isTeacherOf(me, p.authorId);
  const joinView = (j: JoinRequest) => {
    const p = store.project(j.projectId);
    return { id: j.id, projectId: j.projectId, projectTitle: p?.title ?? "", name: shownName(j.userId), mine: j.userId === me,
      discipline: j.discipline, message: j.message, status: j.status, waitingForTeacher: j.adult === "waiting", reply: j.reply, createdAt: j.createdAt };
  };
  const rolesOf = (v: unknown): LeagueDiscipline[] | null => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > 8) return null;
    const out = [...new Set(v.map(String))];
    return out.every((d) => d === "other" || isDisciplineId(d)) ? (out as LeagueDiscipline[]) : null;
  };
  const stageOf = (v: unknown): ProjectStage | null => (v === undefined ? "done" : PROJECT_STAGES.includes(v as ProjectStage) ? (v as ProjectStage) : null);

  if (path === "/league/showcase" && method === "GET") {
    const d = ctx.query.get("discipline"), stage = ctx.query.get("stage"), need = ctx.query.get("needs"), games = ctx.query.get("games") === "1";
    const list = store.projects().filter((p) => p.status === "published" && (!d || p.discipline === d)
      && (!stage || (p.stage ?? "done") === stage) && (!need || (p.roles ?? []).includes(need as LeagueDiscipline)) && (!games || p.isGame === true))
      .sort((a, b) => Number(b.featured) - Number(a.featured) || (b.decidedAt ?? 0) - (a.decidedAt ?? 0));
    return { status: 200, body: { projects: list.map(projectView) } };
  }
  if (path === "/league/showcase/mine" && method === "GET") {
    return { status: 200, body: { projects: store.projects().filter((p) => p.authorId === me).sort((a, b) => b.createdAt - a.createdAt).map((p) => ({ ...projectView(p), note: p.note })) } };
  }
  if (path === "/league/showcase/pending" && method === "GET") {
    if (!moderator && !ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    return { status: 200, body: { projects: store.projects().filter((p) => p.status === "pending" && mayModerate(p)).sort((a, b) => a.createdAt - b.createdAt).map(projectView) } };
  }
  if (path === "/league/showcase" && method === "POST") {
    const title = clean(body.title, 100), summary = clean(body.summary, 800), team = clean(body.team, 200);
    if (!title) return err(400, "TITLE_REQUIRED");
    if (!summary) return err(400, "SUMMARY_REQUIRED", { hint: "what it is and what you did in it" });
    if (body.link && !httpsLink(body.link)) return err(400, "BAD_LINK");
    const discipline = body.discipline ?? "other";
    if (discipline !== "other" && !isDisciplineId(discipline)) return err(400, "BAD_DISCIPLINE");
    const flags = flagsOf(title, summary, team);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    // the project's own link has its field; the text carries no way to reach the author
    if (flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED");
    if (store.projects().filter((p) => p.authorId === me && p.status === "pending").length >= 5) return err(429, "TOO_MANY_PENDING");
    const stage = stageOf(body.stage), roles = rolesOf(body.roles);
    if (!stage) return err(400, "BAD_STAGE");
    if (!roles) return err(400, "BAD_ROLES");
    if (body.demoUrl && !httpsLink(body.demoUrl)) return err(400, "BAD_DEMO_LINK");
    const year = Number(body.year ?? new Date(now).getUTCFullYear());
    const p: ShowcaseProject = {
      id: uuid(), authorId: me, title, summary, discipline: discipline as LeagueDiscipline, link: httpsLink(body.link), team,
      year: Number.isInteger(year) && year >= 2000 && year <= new Date(now).getUTCFullYear() + 1 ? year : new Date(now).getUTCFullYear(),
      status: "pending", featured: false, createdAt: now, decidedAt: null, decidedBy: null, note: "",
      stage, roles: stage === "done" ? [] : roles, isGame: body.isGame === true, demoUrl: httpsLink(body.demoUrl), memberIds: [],
    };
    store.putProject(p);
    return { status: 201, body: { project: projectView(p) } };
  }

  // ---- looking for people, wishlist ---------------------------------------------
  const ownRoute = /^\/league\/showcase\/([^/]+)\/(update|join|joins|wish)$/.exec(path);
  if (ownRoute) {
    const p = store.project(ownRoute[1]!);
    if (!p || (p.status !== "published" && p.authorId !== me && !mayModerate(p))) return err(404, "NO_PROJECT");
    const action = ownRoute[2];
    if (action === "update" && method === "POST") {
      // stage and roles only: a new demo or text goes through moderation again (withdraw and send anew)
      if (p.authorId !== me) return err(404, "NO_PROJECT");
      const stage = body.stage === undefined ? (p.stage ?? "done") : stageOf(body.stage), roles = body.roles === undefined ? (p.roles ?? []) : rolesOf(body.roles);
      if (!stage) return err(400, "BAD_STAGE");
      if (!roles) return err(400, "BAD_ROLES");
      store.putProject({ ...p, stage, roles: stage === "done" ? [] : roles });
      return { status: 200, body: { project: projectView(store.project(p.id)!) } };
    }
    if (action === "wish" && method === "POST") {
      if (p.status !== "published" || p.isGame !== true) return err(409, "NOT_A_GAME");
      const id = `${me}|${p.id}`;
      store.putWish({ id, projectId: p.id, userId: me, on: body.on !== false, at: now });
      return { status: 200, body: { project: projectView(p) } };
    }
    if (action === "join" && method === "POST") {
      if (p.status !== "published" || (p.stage ?? "done") !== "looking") return err(409, "NOT_LOOKING");
      if (p.authorId === me || (p.memberIds ?? []).includes(me)) return err(409, "ALREADY_IN");
      const discipline = String(body.discipline ?? "");
      if (!(p.roles ?? []).includes(discipline as LeagueDiscipline)) return err(400, "ROLE_NOT_NEEDED");
      const message = clean(body.message, 600);
      if (!message) return err(400, "MESSAGE_REQUIRED", { hint: "what you would do in the project" });
      const flags = flagsOf(message);
      if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
      if (flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED");
      if (store.joins().some((j) => j.projectId === p.id && j.userId === me && j.status === "sent" && j.adult !== "declined")) return err(409, "ALREADY_SENT");
      const who = ctx.person(me);
      const j: JoinRequest = { id: uuid(), projectId: p.id, userId: me, discipline: discipline as LeagueDiscipline, message,
        adult: who?.minor ? "waiting" : "not_needed", confirmedBy: null, status: "sent", reply: "", createdAt: now, decidedAt: null };
      store.putJoin(j);
      return { status: 201, body: { join: joinView(j) } };
    }
    if (action === "joins" && method === "GET") {
      if (p.authorId !== me && !moderator) return err(404, "NO_PROJECT");
      // a minor's request is not here until a teacher has confirmed it
      const list = store.joins().filter((j) => j.projectId === p.id && (j.adult === "not_needed" || j.adult === "confirmed")).sort((a, b) => a.createdAt - b.createdAt);
      return { status: 200, body: { joins: list.map(joinView) } };
    }
    return err(405, "METHOD");
  }
  if (path === "/league/wishlist" && method === "GET") {
    const ids = new Set(store.wishes().filter((w) => w.userId === me && w.on).map((w) => w.projectId));
    return { status: 200, body: { projects: store.projects().filter((p) => ids.has(p.id) && p.status === "published").map(projectView) } };
  }
  if (path === "/league/joins/mine" && method === "GET") {
    return { status: 200, body: { joins: store.joins().filter((j) => j.userId === me).sort((a, b) => b.createdAt - a.createdAt).map(joinView) } };
  }
  if (path === "/league/joins/to-confirm" && method === "GET") {
    if (!ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    return { status: 200, body: { joins: store.joins().filter((j) => j.adult === "waiting" && ctx.isTeacherOf(me, j.userId)).map(joinView) } };
  }
  const joinRoute = /^\/league\/joins\/([^/]+)\/(confirm|decide)$/.exec(path);
  if (joinRoute && method === "POST") {
    const j = store.join(joinRoute[1]!);
    if (!j) return err(404, "NO_REQUEST");
    if (joinRoute[2] === "confirm") {
      if (!ctx.isTeacherOf(me, j.userId)) return err(404, "NO_REQUEST");
      if (j.adult !== "waiting") return err(409, "ALREADY_DECIDED");
      store.putJoin({ ...j, adult: body.ok === false ? "declined" : "confirmed", confirmedBy: me });
      return { status: 200, body: { join: joinView(store.join(j.id)!) } };
    }
    const p = store.project(j.projectId);
    if (!p || p.authorId !== me || j.adult === "waiting" || j.adult === "declined") return err(404, "NO_REQUEST");
    if (j.status !== "sent") return err(409, "ALREADY_DECIDED");
    const reply = clean(body.reply, 400);
    const rflags = flagsOf(reply);
    if (rflags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    // the answer to a minor carries no contacts: the next step goes through their teacher
    if (ctx.person(j.userId)?.minor && rflags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED");
    const accept = body.accept === true;
    store.putJoin({ ...j, status: accept ? "accepted" : "declined", reply, decidedAt: now });
    if (accept) store.putProject({ ...p, memberIds: [...new Set([...(p.memberIds ?? []), j.userId])] });
    return { status: 200, body: { join: joinView(store.join(j.id)!) } };
  }
  const projRoute = /^\/league\/showcase\/([^/]+)\/(decide|withdraw|feature)$/.exec(path);
  if (projRoute && method === "POST") {
    const p = store.project(projRoute[1]!);
    if (!p) return err(404, "NO_PROJECT");
    if (projRoute[2] === "withdraw") {
      // the author can always take their project down; a moderator can too
      if (p.authorId !== me && !mayModerate(p)) return err(404, "NO_PROJECT");
      store.putProject({ ...p, status: "withdrawn", featured: false, decidedAt: now, decidedBy: me });
      return { status: 200, body: { project: projectView(store.project(p.id)!) } };
    }
    if (!mayModerate(p)) return err(404, "NO_PROJECT");
    if (p.authorId === me) return err(403, "OWN_PROJECT");
    if (projRoute[2] === "feature") {
      if (!moderator) return err(403, "FORBIDDEN");
      if (p.status !== "published") return err(409, "NOT_PUBLISHED");
      store.putProject({ ...p, featured: body.on !== false });
      return { status: 200, body: { project: projectView(store.project(p.id)!) } };
    }
    if (p.status !== "pending") return err(409, "ALREADY_DECIDED");
    store.putProject({ ...p, status: body.approve === true ? "published" : "rejected", decidedAt: now, decidedBy: me, note: clean(body.note, 300) });
    return { status: 200, body: { project: projectView(store.project(p.id)!) } };
  }
  return err(404, "NO_ROUTE");
}
