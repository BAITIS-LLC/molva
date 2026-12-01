import { apiUrl } from "./apiContext";
/** Client for the league: partners, opportunities, applications, showcase (server: league.ts). */
import { getToken, rawCall } from "./api";

export type OpportunityKind = "practice" | "internship" | "job";
export type WorkFormat = "remote" | "onsite" | "hybrid";
export interface Partner { id: string; name: string; about: string; site: string | null; city: string; status: "pending" | "approved" | "rejected"; note: string; owner?: string }
export interface PartnerCard { id: string; name: string; about: string; site: string | null; city: string }
export interface Opportunity {
  id: string; partnerId: string; kind: OpportunityKind; title: string; summary: string; tasks: string; requirements: string;
  discipline: string; format: WorkFormat; city: string; paid: boolean; pay: string; minAge: 14 | 16 | 18;
  durationWeeks: number | null; slots: number | null; deadline: number | null; status: "draft" | "open" | "closed"; createdAt: number; publishedAt: number | null;
  partner?: PartnerCard; applied?: string | null; canApply?: boolean; tooYoung?: boolean; applications?: number; fresh?: number;
}
export interface Application {
  id: string; opportunityId: string; note: string; portfolioUrl: string | null; adult: "not_needed" | "waiting" | "confirmed" | "declined";
  status: "sent" | "shortlisted" | "accepted" | "declined"; reply: string; createdAt: number;
  opportunity?: { id: string; title: string; kind: OpportunityKind; partner: string | PartnerCard } | null;
  applicant?: { name: string; minor: boolean; age: number | null }; learner?: string;
}
export type ProjectStage = "looking" | "in_progress" | "done";
export interface Project {
  id: string; title: string; summary: string; discipline: string; link: string | null; team: string; year: number; featured: boolean;
  createdAt: number; author: { name: string; mine: boolean }; status: "pending" | "published" | "rejected" | "withdrawn"; note?: string;
  stage: ProjectStage; roles: string[]; isGame: boolean; demoUrl: string | null; members: string[]; wished: boolean;
  /** a build uploaded to the league; details only for the author and those who check the project */
  build: GameBuildInfo | null;
  /** only for the author and moderators */
  wishes?: number;
}
export type GameEngine = "unity" | "godot" | "construct" | "defold" | "html5";
export interface BuildFinding { code: string; text: string; file?: string }
export interface GameBuildInfo { engine: GameEngine; name?: string; bytes?: number; files?: number; unpacked?: number; warnings?: BuildFinding[]; at?: number }
/** The upload was refused: what the check found. */
export class BuildRejected extends Error { constructor(public errors: BuildFinding[], public warnings: BuildFinding[]) { super("BUILD_REJECTED"); } }
export interface JoinRequest {
  id: string; projectId: string; projectTitle: string; name: string; mine: boolean; discipline: string; message: string;
  status: "sent" | "accepted" | "declined"; waitingForTeacher: boolean; reply: string; createdAt: number;
}
export type ProjectDraft = { title: string; summary: string; discipline: string; link?: string; team?: string; stage?: ProjectStage; roles?: string[]; isGame?: boolean; demoUrl?: string };
export interface LeagueMe { partner: Partner | null; moderator: boolean; teacher: boolean; helper: boolean; age: number | null; minor: boolean }
export interface LeagueSummary { partners: { name: string; city: string }[]; open: Record<OpportunityKind, number>; projects: number }
export type OpportunityDraft = Partial<Pick<Opportunity, "kind" | "title" | "summary" | "tasks" | "requirements" | "discipline" | "format" | "city" | "paid" | "pay" | "minAge" | "durationWeeks" | "slots">> & { deadline?: string | null };

export type PersonKind = "ambassador" | "specialist" | "expert" | "sponsor";
export const PERSON_KINDS: readonly PersonKind[] = ["ambassador", "specialist", "expert", "sponsor"];
export interface Person { id: string; kind: PersonKind; name: string; role: string; about: string; disciplines: string[]; city: string; site: string | null; answers: boolean; status?: "pending" | "published" | "rejected" | "hidden"; note?: string }
export type HelpCategory = "tools" | "consulting" | "publishing" | "producing" | "grants";
export const HELP_CATEGORIES: readonly HelpCategory[] = ["tools", "consulting", "publishing", "producing", "grants"];
export interface HelpResource { id: string; category: HelpCategory; title: string; summary: string; details: string; provider: string; link: string | null; until: number | null }
export interface HelpRequest {
  id: string; category: HelpCategory; topic: string; text: string; projectLink: string | null; adult: "not_needed" | "waiting" | "confirmed" | "declined";
  status: "new" | "in_work" | "answered" | "closed"; reply: string; createdAt: number; repliedBy: string | null;
  from?: { name: string; minor: boolean }; takenByMe?: boolean; taken?: boolean; learner?: string;
}
export type PersonDraft = { kind?: PersonKind; name?: string; role?: string; about?: string; disciplines?: string[]; city?: string; site?: string; userId?: string };
export type ResourceDraft = { category: HelpCategory; title: string; summary: string; details?: string; provider?: string; link?: string; until?: string | null };
export interface SocialProvider { id: string; label: string }
export type EventKind = "jam" | "workshop" | "lecture" | "screening" | "festival" | "contest" | "olympiad" | "meetup" | "other";
export const COMPETITION_KINDS: readonly EventKind[] = ["jam", "festival", "contest", "olympiad"];
export interface Competition { ranking: boolean; criteria: string[]; prizes: string[]; resultsPublished: boolean }
/** Published results: places and scores only when the organiser chose ranking. */
export interface PublicResult { name: string; award: string; work: string; place?: number | null; score?: number | null }
export interface ResultRow { signupId: string; name: string; place: number | null; score: number | null; award: string; work: string }
export const EVENT_KINDS: readonly EventKind[] = ["jam", "workshop", "lecture", "screening", "festival", "contest", "olympiad", "meetup", "other"];
export interface LeagueEvent {
  id: string; kind: EventKind; discipline: string; title: string; summary: string; format: "online" | "onsite" | "hybrid"; city: string; place: string;
  /** the organiser's own date and time, in the event's time zone */
  day: string; endDay: string; startTime: string; endTime: string; timeZone: string; startsAt: number; endsAt: number;
  capacity: number | null; minAge: 0 | 14 | 16 | 18; registrationUntil: number | null; organizer: string; status: "draft" | "published" | "cancelled"; link: string | null;
  photo: string | null; description?: string; details?: string; programme?: string;
  seats: { going: number; waitlist: number; left: number | null }; over: boolean; closed: boolean;
  my: { status: "going" | "waitlist"; adult: "not_needed" | "waiting" | "confirmed" | "declined" } | null;
  tooYoung: boolean; hasOnlineLink: boolean; onlineLink: string | null; mine: boolean;
  competition: Competition | null; results?: PublicResult[];
  /** one look for everyone, set by the organiser (ADR-SKINS §6); null = personal choice */
  skin: "neutral" | "signal" | "slavic" | null;
}
export type EventDraft = Partial<Pick<LeagueEvent, "kind" | "discipline" | "title" | "summary" | "description" | "details" | "programme" | "format" | "city" | "place" | "day" | "endDay" | "startTime" | "endTime" | "timeZone" | "organizer" | "skin">>
  & { onlineLink?: string; link?: string; capacity?: number | null; minAge?: number; registrationUntil?: string | null;
    competition?: { ranking: boolean; criteria: string[]; prizes: string[] } | null };
export interface EventParticipant { name: string; minor: boolean; status: "going" | "waitlist" }
export interface SignupToConfirm { id: string; learner: string; status: string; event: LeagueEvent }

const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); const s = p.toString(); return s ? `?${s}` : ""; };

export const league = {
  summary: () => rawCall<LeagueSummary>("GET", "/league/summary"),
  me: () => rawCall<LeagueMe>("GET", "/league/me"),
  applyPartner: (b: { name: string; about: string; site?: string; city?: string }) => rawCall<{ partner: Partner }>("POST", "/league/partners", b),
  updatePartner: (b: { about?: string; site?: string; city?: string }) => rawCall<{ partner: Partner }>("PUT", "/league/partners/mine", b),
  pendingPartners: () => rawCall<{ partners: Partner[] }>("GET", "/league/partners/pending"),
  decidePartner: (id: string, approve: boolean, note = "") => rawCall<{ partner: Partner }>("POST", `/league/partners/${id}/decide`, { approve, note }),
  opportunities: (f: { kind?: string; discipline?: string; format?: string; q?: string } = {}) => rawCall<{ opportunities: Opportunity[] }>("GET", `/league/opportunities${qs(f)}`),
  myOpportunities: () => rawCall<{ opportunities: Opportunity[] }>("GET", "/league/opportunities/mine"),
  createOpportunity: (b: OpportunityDraft) => rawCall<{ opportunity: Opportunity }>("POST", "/league/opportunities", b),
  updateOpportunity: (id: string, b: OpportunityDraft) => rawCall<{ opportunity: Opportunity }>("PUT", `/league/opportunities/${id}`, b),
  setStatus: (id: string, status: "open" | "closed" | "draft") => rawCall<{ opportunity: Opportunity }>("POST", `/league/opportunities/${id}/status`, { status }),
  apply: (id: string, b: { note: string; portfolioUrl?: string }) => rawCall<{ application: Application }>("POST", `/league/opportunities/${id}/apply`, b),
  myApplications: () => rawCall<{ applications: Application[] }>("GET", "/league/applications/mine"),
  inbox: (id: string) => rawCall<{ applications: Application[] }>("GET", `/league/opportunities/${id}/applications`),
  decide: (id: string, status: "shortlisted" | "accepted" | "declined", reply: string) => rawCall<{ application: Application }>("POST", `/league/applications/${id}/decide`, { status, reply }),
  toConfirm: () => rawCall<{ applications: Application[] }>("GET", "/league/applications/to-confirm"),
  confirm: (id: string, ok: boolean) => rawCall<{ application: Application }>("POST", `/league/applications/${id}/confirm`, { ok }),
  showcase: (f: { discipline?: string; stage?: string; needs?: string; games?: string } = {}) => rawCall<{ projects: Project[] }>("GET", `/league/showcase${qs(f)}`),
  myProjects: () => rawCall<{ projects: Project[] }>("GET", "/league/showcase/mine"),
  pendingProjects: () => rawCall<{ projects: Project[] }>("GET", "/league/showcase/pending"),
  submitProject: (b: ProjectDraft) => rawCall<{ project: Project }>("POST", "/league/showcase", b),
  /** a web build of the game (ZIP or HTML), while the project is on moderation */
  uploadBuild: async (id: string, file: File): Promise<GameBuildInfo> => {
    const r = await fetch(apiUrl(`/league/showcase/${id}/build`), { method: "POST", headers: { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(file.name), ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) }, body: file });
    const data = await r.json().catch(() => ({})) as { build?: GameBuildInfo; error?: string; check?: { errors: BuildFinding[]; warnings: BuildFinding[] } };
    if (r.status === 422 && data.check) throw new BuildRejected(data.check.errors, data.check.warnings);
    if (!r.ok || !data.build) throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { code: data.error ?? (r.status === 413 ? "TOO_LARGE" : ""), hint: "", flags: [], lens: "" });
    return data.build;
  },
  removeBuild: (id: string) => rawCall<{ build: null }>("DELETE", `/league/showcase/${id}/build`),
  /** a signed, expiring address to play the build at */
  buildUrl: async (id: string) => apiUrl((await rawCall<{ url: string }>("GET", `/league/showcase/${id}/build`)).url),
  updateProject: (id: string, b: { stage?: ProjectStage; roles?: string[] }) => rawCall<{ project: Project }>("POST", `/league/showcase/${id}/update`, b),
  wish: (id: string, on: boolean) => rawCall<{ project: Project }>("POST", `/league/showcase/${id}/wish`, { on }),
  wishlist: () => rawCall<{ projects: Project[] }>("GET", "/league/wishlist"),
  joinProject: (id: string, b: { discipline: string; message: string }) => rawCall<{ join: JoinRequest }>("POST", `/league/showcase/${id}/join`, b),
  projectJoins: (id: string) => rawCall<{ joins: JoinRequest[] }>("GET", `/league/showcase/${id}/joins`),
  myJoins: () => rawCall<{ joins: JoinRequest[] }>("GET", "/league/joins/mine"),
  joinsToConfirm: () => rawCall<{ joins: JoinRequest[] }>("GET", "/league/joins/to-confirm"),
  confirmJoin: (id: string, ok: boolean) => rawCall<{ join: JoinRequest }>("POST", `/league/joins/${id}/confirm`, { ok }),
  decideJoin: (id: string, accept: boolean, reply: string) => rawCall<{ join: JoinRequest }>("POST", `/league/joins/${id}/decide`, { accept, reply }),
  decideProject: (id: string, approve: boolean, note = "") => rawCall<{ project: Project }>("POST", `/league/showcase/${id}/decide`, { approve, note }),
  featureProject: (id: string, on: boolean) => rawCall<{ project: Project }>("POST", `/league/showcase/${id}/feature`, { on }),
  withdrawProject: (id: string) => rawCall<{ project: Project }>("POST", `/league/showcase/${id}/withdraw`, {}),
  // people
  people: (kind?: string) => rawCall<{ people: Person[]; counts: Record<PersonKind, number> }>("GET", `/league/people${qs({ kind })}`),
  myCards: () => rawCall<{ people: Person[]; mayApply: boolean }>("GET", "/league/people/mine"),
  pendingCards: () => rawCall<{ people: Person[] }>("GET", "/league/people/pending"),
  addCard: (b: PersonDraft) => rawCall<{ person: Person }>("POST", "/league/people", b),
  editCard: (id: string, b: PersonDraft) => rawCall<{ person: Person }>("PUT", `/league/people/${id}`, b),
  decideCard: (id: string, approve: boolean, note = "") => rawCall<{ person: Person }>("POST", `/league/people/${id}/decide`, { approve, note }),
  hideCard: (id: string) => rawCall<{ person: Person }>("POST", `/league/people/${id}/hide`, {}),
  // help
  help: () => rawCall<{ categories: HelpCategory[]; resources: HelpResource[] }>("GET", "/league/help"),
  addResource: (b: ResourceDraft) => rawCall<{ resource: HelpResource }>("POST", "/league/help/resources", b),
  hideResource: (id: string) => rawCall<{ ok: boolean }>("POST", `/league/help/resources/${id}/hide`, {}),
  askHelp: (b: { category: HelpCategory; topic: string; text: string; projectLink?: string }) => rawCall<{ request: HelpRequest }>("POST", "/league/help/requests", b),
  myRequests: () => rawCall<{ requests: HelpRequest[] }>("GET", "/league/help/requests/mine"),
  helpQueue: () => rawCall<{ requests: HelpRequest[] }>("GET", "/league/help/requests/queue"),
  requestsToConfirm: () => rawCall<{ requests: HelpRequest[] }>("GET", "/league/help/requests/to-confirm"),
  confirmRequest: (id: string, ok: boolean) => rawCall<{ request: HelpRequest }>("POST", `/league/help/requests/${id}/confirm`, { ok }),
  takeRequest: (id: string) => rawCall<{ request: HelpRequest }>("POST", `/league/help/requests/${id}/take`, {}),
  replyRequest: (id: string, reply: string) => rawCall<{ request: HelpRequest }>("POST", `/league/help/requests/${id}/reply`, { reply }),
  closeRequest: (id: string) => rawCall<{ request: HelpRequest }>("POST", `/league/help/requests/${id}/close`, {}),
};

/** The calendar (server: league-events.ts). */
export const leagueEvents = {
  list: (f: { from?: string; to?: string; kind?: string; format?: string; mine?: string; past?: string } = {}) => rawCall<{ events: LeagueEvent[]; zones: string[]; mayCreate: boolean }>("GET", `/league/events${qs(f)}`),
  get: (id: string) => rawCall<{ event: LeagueEvent }>("GET", `/league/events/${id}`),
  mine: () => rawCall<{ events: LeagueEvent[] }>("GET", "/league/events/mine"),
  create: (b: EventDraft) => rawCall<{ event: LeagueEvent }>("POST", "/league/events", b),
  update: (id: string, b: EventDraft) => rawCall<{ event: LeagueEvent }>("PUT", `/league/events/${id}`, b),
  setStatus: (id: string, status: "published" | "draft" | "cancelled") => rawCall<{ event: LeagueEvent }>("POST", `/league/events/${id}/status`, { status }),
  signup: (id: string) => rawCall<{ event: LeagueEvent }>("POST", `/league/events/${id}/signup`, {}),
  cancelSignup: (id: string) => rawCall<{ event: LeagueEvent }>("POST", `/league/events/${id}/cancel-signup`, {}),
  participants: (id: string) => rawCall<{ participants: EventParticipant[]; awaitingTeacher: number }>("GET", `/league/events/${id}/participants`),
  results: (id: string) => rawCall<{ results: ResultRow[]; competition: Competition }>("GET", `/league/events/${id}/results`),
  saveResults: (id: string, results: Omit<ResultRow, "name">[], publish?: boolean) => rawCall<{ event: LeagueEvent }>("POST", `/league/events/${id}/results`, { results, ...(publish === undefined ? {} : { publish }) }),
  toConfirm: () => rawCall<{ signups: SignupToConfirm[] }>("GET", "/league/events/signups/to-confirm"),
  confirm: (id: string, ok: boolean) => rawCall<{ signup: { adult: string } }>("POST", `/league/events/signups/${id}/confirm`, { ok }),
  /** The photo goes as the request body; the server decides what it is by its bytes. */
  uploadPhoto: async (id: string, file: Blob): Promise<string> => {
    const r = await fetch(apiUrl(`/league/events/${id}/photo`), { method: "POST", headers: { "content-type": "application/octet-stream", ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) }, body: file });
    const data = (await r.json().catch(() => ({}))) as { photo?: string; error?: string };
    if (!r.ok || !data.photo) throw Object.assign(new Error(data.error ?? `HTTP ${r.status}`), { code: data.error ?? "" });
    return data.photo;
  },
};

/** Sign-in with VK ID / Yandex ID / Mail.ru / OnlyGames (server: social-auth.ts). */
export const social = {
  providers: () => rawCall<{ providers: SocialProvider[] }>("GET", "/auth/social/providers"),
  start: (provider: string, region: string) => rawCall<{ authorizeUrl: string }>("POST", "/auth/social/start", { provider, region }),
  finish: (handoff: string, birthYear?: number) => rawCall<{ token?: string; needs?: "birthYear"; name?: string; provider?: string }>("POST", "/auth/social/finish", { handoff, ...(birthYear ? { birthYear } : {}) }),
};
