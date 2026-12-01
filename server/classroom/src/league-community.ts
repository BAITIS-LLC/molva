/**
 * League: the people behind it, and help for members' projects.
 *
 * People — ambassadors, specialists, experts, sponsors. The list is public: these
 * are adults and organisations who agreed to be named.
 *  - An ambassador and a sponsor are appointed: only a moderator makes these cards.
 *  - A specialist or an expert may apply (an adult member, one card of each kind);
 *    a moderator publishes it. When the owner edits a published card it goes back
 *    to the moderator, so what is public is what was checked.
 *  - A card carries no contacts; its site has its own field.
 *
 * Help — development tools, consultations, publishing, producing, grants.
 *  - Each kind of help has materials a moderator writes (a tool, a programme, a
 *    grant call with its deadline) and requests a member sends.
 *  - A request is answered by a moderator, or by a specialist or an expert whose
 *    published card is tied to their account. The answer comes through the platform.
 *  - A minor's request reaches them only after a teacher of the learner's school has
 *    confirmed it, and neither the request nor the answer carries contacts — the
 *    same rule as an application to a studio.
 */
import { uuid } from "./auth";
import { isDisciplineId } from "./disciplines";
import {
  clean, CONTACT, err, flagsOf, HARM, HELP_CATEGORIES, httpsLink, PERSON_KINDS,
  type HelpCategory, type HelpRequest, type HelpResource, type LeagueCtx, type LeagueDiscipline, type LeaguePerson, type PersonKind, type Res,
} from "./league";

export const OPEN_REQUESTS_PER_MEMBER = 5;

export function handleLeagueCommunity(ctx: LeagueCtx): Res | null {
  const { method, path, body, store } = ctx;
  if (!path.startsWith("/league/people") && !path.startsWith("/league/help")) return null;
  const now = ctx.now ?? Date.now();
  const me = ctx.user?.id;
  const who = me ? ctx.person(me) : undefined;
  const moderator = !!me && ctx.isModerator(me);

  const personView = (p: LeaguePerson) => ({ id: p.id, kind: p.kind, name: p.name, role: p.role, about: p.about, disciplines: p.disciplines, city: p.city, site: p.site, answers: !!p.userId && (p.kind === "expert" || p.kind === "specialist") });
  const resourceView = (r: HelpResource) => ({ id: r.id, category: r.category, title: r.title, summary: r.summary, details: r.details, provider: r.provider, link: r.link, until: r.until });
  /** may answer requests: a moderator, or a published specialist or expert with an account */
  const helper = (id: string | undefined) => !!id && (ctx.isModerator(id) || store.people().some((p) => p.userId === id && p.status === "published" && (p.kind === "expert" || p.kind === "specialist")));

  // ---- public ------------------------------------------------------------------
  if (method === "GET" && path === "/league/people") {
    const kind = ctx.query.get("kind");
    const list = store.people().filter((p) => p.status === "published" && (!kind || p.kind === kind)).sort((a, b) => (a.decidedAt ?? 0) - (b.decidedAt ?? 0));
    return { status: 200, body: { people: list.map(personView), counts: Object.fromEntries(PERSON_KINDS.map((k) => [k, store.people().filter((p) => p.status === "published" && p.kind === k).length])) } };
  }
  if (method === "GET" && path === "/league/help") {
    const live = store.resources().filter((r) => r.status === "published" && (!r.until || r.until > now)).sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity) || a.createdAt - b.createdAt);
    return { status: 200, body: { categories: HELP_CATEGORIES, resources: live.map(resourceView) } };
  }

  if (!me) return err(401, "UNAUTHORIZED");

  // ---- people ------------------------------------------------------------------
  const readDisciplines = (v: unknown, prev: LeagueDiscipline[]): LeagueDiscipline[] | null => {
    if (v === undefined) return prev;
    if (!Array.isArray(v) || v.length > 4) return null;
    const out = [...new Set(v.map(String))];
    return out.every((d) => d === "other" || isDisciplineId(d)) ? (out as LeagueDiscipline[]) : null;
  };
  /** the text of a card: checked the same way whoever writes it */
  const readCard = (prev: LeaguePerson | null): { role: string; about: string; city: string; site: string | null; disciplines: LeagueDiscipline[] } | Res => {
    const role = body.role !== undefined ? clean(body.role, 120) : prev?.role ?? "";
    const about = body.about !== undefined ? clean(body.about, 600) : prev?.about ?? "";
    const city = body.city !== undefined ? clean(body.city, 60) : prev?.city ?? "";
    if (!role) return err(400, "ROLE_REQUIRED", { hint: "what the person does, in one line" });
    if (!about) return err(400, "ABOUT_REQUIRED");
    if (body.site && !httpsLink(body.site)) return err(400, "BAD_LINK");
    const disciplines = readDisciplines(body.disciplines, prev?.disciplines ?? []);
    if (!disciplines) return err(400, "BAD_DISCIPLINE");
    const flags = flagsOf(role, about, city);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if (flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED", { hint: "the site has its own field" });
    return { role, about, city, disciplines, site: body.site !== undefined ? httpsLink(body.site) : prev?.site ?? null };
  };
  const isRes = (x: object): x is Res => "status" in x && "body" in x;

  if (path === "/league/people/mine" && method === "GET") {
    return { status: 200, body: { people: store.people().filter((p) => p.userId === me).map((p) => ({ ...personView(p), status: p.status, note: p.note })), mayApply: !!who && !who.minor } };
  }
  if (path === "/league/people/pending" && method === "GET") {
    if (!moderator) return err(403, "FORBIDDEN");
    return { status: 200, body: { people: store.people().filter((p) => p.status === "pending").sort((a, b) => a.createdAt - b.createdAt).map((p) => ({ ...personView(p), status: p.status })) } };
  }
  if (path === "/league/people" && method === "POST") {
    const kind = body.kind as PersonKind;
    if (!PERSON_KINDS.includes(kind)) return err(400, "BAD_KIND");
    const card = readCard(null);
    if (isRes(card)) return card;
    if (moderator) {
      // a moderator writes the card of a named person or organisation, and may tie it to an account
      const name = clean(body.name, 80);
      if (!name) return err(400, "NAME_REQUIRED");
      if (flagsOf(name).length) return err(422, "TEXT_FLAGGED");
      let userId: string | null = null;
      if (body.userId) {
        const owner = ctx.person(String(body.userId));
        if (!owner) return err(404, "USER_NOT_FOUND");
        if (owner.minor) return err(400, "ADULTS_ONLY");
        userId = String(body.userId);
      }
      const p: LeaguePerson = { id: uuid(), kind, userId, name, ...card, status: "published", createdAt: now, decidedAt: now, decidedBy: me, note: "" };
      store.putPerson(p);
      return { status: 201, body: { person: { ...personView(p), status: p.status } } };
    }
    if (!who || who.minor) return err(403, "ADULTS_ONLY");
    if (kind !== "specialist" && kind !== "expert") return err(403, "APPOINTED_ONLY", { hint: "ambassadors and sponsors are appointed by the league" });
    if (store.people().some((p) => p.userId === me && p.kind === kind && (p.status === "pending" || p.status === "published"))) return err(409, "ALREADY_LISTED");
    // the name on the card is the account's name: nobody lists themselves under another one
    const p: LeaguePerson = { id: uuid(), kind, userId: me, name: who.name, ...card, status: "pending", createdAt: now, decidedAt: null, decidedBy: null, note: "" };
    store.putPerson(p);
    return { status: 201, body: { person: { ...personView(p), status: p.status } } };
  }
  const personRoute = /^\/league\/people\/([^/]+)(?:\/(decide|hide))?$/.exec(path);
  if (personRoute && !["mine", "pending"].includes(personRoute[1]!)) {
    const p = store.person(personRoute[1]!);
    const own = !!p && p.userId === me;
    if (!p || (!own && !moderator)) return err(404, "NO_PERSON");
    if (!personRoute[2] && method === "PUT") {
      const card = readCard(p);
      if (isRes(card)) return card;
      const name = moderator && body.name !== undefined ? clean(body.name, 80) || p.name : p.name;
      // what is public is what was checked: the owner's edit goes back to the moderator
      const next: LeaguePerson = { ...p, ...card, name, status: moderator ? p.status : "pending", note: moderator ? p.note : "" };
      store.putPerson(next);
      return { status: 200, body: { person: { ...personView(next), status: next.status } } };
    }
    if (personRoute[2] === "decide" && method === "POST") {
      if (!moderator) return err(403, "FORBIDDEN");
      const next: LeaguePerson = { ...p, status: body.approve === true ? "published" : "rejected", decidedAt: now, decidedBy: me, note: clean(body.note, 300) };
      store.putPerson(next);
      return { status: 200, body: { person: { ...personView(next), status: next.status } } };
    }
    if (personRoute[2] === "hide" && method === "POST") {
      const next: LeaguePerson = { ...p, status: "hidden", decidedAt: now, decidedBy: me };
      store.putPerson(next);
      return { status: 200, body: { person: { ...personView(next), status: next.status } } };
    }
    return err(405, "METHOD_NOT_ALLOWED");
  }

  // ---- help: materials ---------------------------------------------------------
  const readResource = (prev: HelpResource | null): HelpResource | Res => {
    const category = (body.category !== undefined ? body.category : prev?.category) as HelpCategory;
    if (!HELP_CATEGORIES.includes(category)) return err(400, "BAD_CATEGORY");
    const title = body.title !== undefined ? clean(body.title, 100) : prev?.title ?? "";
    const summary = body.summary !== undefined ? clean(body.summary, 300) : prev?.summary ?? "";
    if (!title) return err(400, "TITLE_REQUIRED");
    if (!summary) return err(400, "SUMMARY_REQUIRED");
    if (body.link && !httpsLink(body.link)) return err(400, "BAD_LINK");
    let until = prev?.until ?? null;
    if (body.until !== undefined) {
      const d = body.until === null || body.until === "" ? null : Number(new Date(body.until as string | number));
      if (d !== null && !Number.isFinite(d)) return err(400, "BAD_DEADLINE");
      until = d;
    }
    return {
      id: prev?.id ?? uuid(), category, title, summary,
      details: body.details !== undefined ? clean(body.details, 1200) : prev?.details ?? "",
      provider: body.provider !== undefined ? clean(body.provider, 80) : prev?.provider ?? "",
      link: body.link !== undefined ? httpsLink(body.link) : prev?.link ?? null, until,
      status: prev?.status ?? "published", createdAt: prev?.createdAt ?? now, createdBy: prev?.createdBy ?? me,
    };
  };
  if (path === "/league/help/resources" && method === "POST") {
    if (!moderator) return err(403, "FORBIDDEN");
    const r = readResource(null);
    if (isRes(r)) return r;
    store.putResource(r);
    return { status: 201, body: { resource: resourceView(r) } };
  }
  const resRoute = /^\/league\/help\/resources\/([^/]+)(?:\/(hide))?$/.exec(path);
  if (resRoute) {
    if (!moderator) return err(403, "FORBIDDEN");
    const r = store.resource(resRoute[1]!);
    if (!r) return err(404, "NO_RESOURCE");
    if (resRoute[2] === "hide" && method === "POST") { store.putResource({ ...r, status: "hidden" }); return { status: 200, body: { ok: true } }; }
    if (!resRoute[2] && method === "PUT") {
      const next = readResource(r);
      if (isRes(next)) return next;
      store.putResource(next);
      return { status: 200, body: { resource: resourceView(next) } };
    }
    return err(405, "METHOD_NOT_ALLOWED");
  }

  // ---- help: requests ----------------------------------------------------------
  const requestView = (r: HelpRequest, forHelper: boolean) => {
    const a = ctx.person(r.userId);
    const helperName = r.repliedBy ? store.people().find((p) => p.userId === r.repliedBy && p.status === "published")?.name ?? null : null;
    return {
      id: r.id, category: r.category, topic: r.topic, text: r.text, projectLink: r.projectLink, adult: r.adult, status: r.status, reply: r.reply, createdAt: r.createdAt,
      // a member sees who answered only when that person has a public card; otherwise it is "the league"
      repliedBy: helperName,
      ...(forHelper ? { from: { name: a ? (a.minor ? a.name.split(/\s+/)[0]! : a.name) : "", minor: a?.minor ?? true }, takenByMe: r.takenBy === me, taken: !!r.takenBy } : {}),
    };
  };
  if (path === "/league/help/requests" && method === "POST") {
    if (!who) return err(403, "FORBIDDEN");
    const category = body.category as HelpCategory;
    if (!HELP_CATEGORIES.includes(category)) return err(400, "BAD_CATEGORY");
    const topic = clean(body.topic, 100), text = clean(body.text, 1200);
    if (!topic) return err(400, "TOPIC_REQUIRED");
    if (!text) return err(400, "TEXT_REQUIRED", { hint: "what you are making and where you are stuck" });
    if (body.projectLink && !httpsLink(body.projectLink)) return err(400, "BAD_LINK");
    const flags = flagsOf(topic, text);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if (who.minor && flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED", { hint: "the answer comes here; your teacher passes on anything else" });
    if (store.requests().filter((r) => r.userId === me && r.status !== "closed" && r.status !== "answered").length >= OPEN_REQUESTS_PER_MEMBER) return err(429, "TOO_MANY_OPEN");
    const r: HelpRequest = {
      id: uuid(), userId: me, category, topic, text, projectLink: httpsLink(body.projectLink),
      adult: who.minor ? "waiting" : "not_needed", confirmedBy: null, status: "new", takenBy: null, reply: "", repliedBy: null, createdAt: now, decidedAt: null,
    };
    store.putRequest(r);
    return { status: 201, body: { request: requestView(r, false) } };
  }
  if (path === "/league/help/requests/mine" && method === "GET") {
    return { status: 200, body: { requests: store.requests().filter((r) => r.userId === me).sort((a, b) => b.createdAt - a.createdAt).map((r) => requestView(r, false)) } };
  }
  if (path === "/league/help/requests/queue" && method === "GET") {
    if (!helper(me)) return err(403, "FORBIDDEN");
    // a minor's request is not here until a teacher has confirmed it
    const list = store.requests().filter((r) => (r.adult === "not_needed" || r.adult === "confirmed") && (r.status === "new" || r.status === "in_work") && r.userId !== me)
      .sort((a, b) => a.createdAt - b.createdAt);
    return { status: 200, body: { requests: list.map((r) => requestView(r, true)) } };
  }
  if (path === "/league/help/requests/to-confirm" && method === "GET") {
    if (!ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    const list = store.requests().filter((r) => r.adult === "waiting" && ctx.isTeacherOf(me, r.userId)).sort((a, b) => a.createdAt - b.createdAt);
    return { status: 200, body: { requests: list.map((r) => ({ ...requestView(r, false), learner: ctx.person(r.userId)?.name ?? "" })) } };
  }
  const reqRoute = /^\/league\/help\/requests\/([^/]+)\/(confirm|take|reply|close)$/.exec(path);
  if (reqRoute && method === "POST") {
    const r = store.request(reqRoute[1]!);
    if (!r) return err(404, "NO_REQUEST");
    const action = reqRoute[2];
    if (action === "confirm") {
      if (!ctx.isTeacherOf(me, r.userId)) return err(404, "NO_REQUEST");
      if (r.adult !== "waiting") return err(409, "ALREADY_DECIDED");
      const next: HelpRequest = { ...r, adult: body.ok === false ? "declined" : "confirmed", confirmedBy: me };
      store.putRequest(next);
      return { status: 200, body: { request: requestView(next, false) } };
    }
    if (action === "close") {
      if (r.userId !== me && !helper(me)) return err(404, "NO_REQUEST");
      const next: HelpRequest = { ...r, status: "closed", decidedAt: now };
      store.putRequest(next);
      return { status: 200, body: { request: requestView(next, r.userId !== me) } };
    }
    // take, reply: a helper, and only once the request may be seen
    if (!helper(me) || r.userId === me || r.adult === "waiting" || r.adult === "declined") return err(404, "NO_REQUEST");
    if (r.status === "closed") return err(409, "CLOSED");
    if (action === "take") {
      if (r.takenBy && r.takenBy !== me) return err(409, "ALREADY_TAKEN");
      const next: HelpRequest = { ...r, takenBy: me, status: r.status === "new" ? "in_work" : r.status };
      store.putRequest(next);
      return { status: 200, body: { request: requestView(next, true) } };
    }
    const reply = clean(body.reply, 1500);
    if (!reply) return err(400, "REPLY_REQUIRED");
    const flags = flagsOf(reply);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if ((ctx.person(r.userId)?.minor ?? true) && flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACT_VIA_TEACHER", { hint: "this member is under 18: the next step goes through their teacher" });
    const next: HelpRequest = { ...r, reply, repliedBy: me, takenBy: r.takenBy ?? me, status: "answered", decidedAt: now };
    store.putRequest(next);
    return { status: 200, body: { request: requestView(next, true) } };
  }
  return err(404, "NO_ROUTE");
}
