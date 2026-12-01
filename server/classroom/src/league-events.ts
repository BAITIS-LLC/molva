/**
 * League: the calendar. Events with a description, a photo, details and a
 * programme, and signing up for them.
 *
 * Deliberate rules:
 *  - An event is written by a league moderator or by a partner organisation; a
 *    partner publishes only after the league has approved the organisation.
 *  - Anyone may read the calendar. Signing up needs an account.
 *  - The date and time are the organiser's own, in the event's time zone, and are
 *    shown to everyone that way: "12:00 in Kazan" is 12:00 for every reader.
 *  - Places are counted. When they run out, a person joins a waiting list and moves
 *    up, in order, when a place is freed.
 *  - A minor's place is held from the moment they sign up, and a teacher of their
 *    school confirms it — the same rule as an application to a studio. The organiser
 *    sees a minor by first name, and only once the teacher has confirmed.
 *  - The link to an online event is shown to people who are signed up, not on the
 *    public page.
 *  - The event's text carries no contacts; its page and its online room have fields.
 *  - A jam, festival, contest or olympiad may run as a competition: criteria, prizes and,
 *    if the organiser chooses, places and scores. Results are published after the end,
 *    only for people whose place is confirmed, a minor by first name. They stay with the
 *    event and are never summed into a person's rating.
 */
import { uuid } from "./auth";
import { isDisciplineId } from "./disciplines";
import {
  clean, COMPETITION_KINDS, CONTACT, err, EVENT_KINDS, EVENT_SKINS, flagsOf, HARM, httpsLink,
  type Competition, type CompetitionResult, type EventKind, type EventSignup, type EventSkin, type LeagueCtx, type LeagueDiscipline, type LeagueEvent, type LeagueStore, type Res,
} from "./league";

/** The time zones an organiser may pick: Russia's, west to east, and UTC. */
export const EVENT_ZONES = [
  "Europe/Kaliningrad", "Europe/Moscow", "Europe/Samara", "Asia/Yekaterinburg", "Asia/Omsk", "Asia/Novosibirsk",
  "Asia/Krasnoyarsk", "Asia/Irkutsk", "Asia/Yakutsk", "Asia/Vladivostok", "Asia/Magadan", "Asia/Kamchatka", "UTC",
] as const;
const FORMATS = ["online", "onsite", "hybrid"] as const;
const AGES = [0, 14, 16, 18] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** How far the zone's wall clock is ahead of UTC at that instant, in ms. */
function offsetMs(timeZone: string, at: number): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(at)).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - at;
}
/** The instant a wall-clock date and time name in a zone; null when the date does not exist. */
export function zonedEpoch(day: string, time: string, timeZone: string): number | null {
  if (!DAY.test(day) || !TIME.test(time)) return null;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, h, mi);
  if (new Date(wall).getUTCDate() !== d || new Date(wall).getUTCMonth() !== m - 1) return null; // 31 February
  return wall - offsetMs(timeZone, wall - offsetMs(timeZone, wall));
}

/** May this person change the event: a moderator, its author, or the organisation it belongs to. */
export function mayEditEvent(store: LeagueStore, e: LeagueEvent, userId: string, moderator: boolean): boolean {
  return moderator || e.createdBy === userId || (!!e.partnerId && store.partner(e.partnerId)?.ownerUserId === userId);
}

export function handleLeagueEvents(ctx: LeagueCtx): Res | null {
  const { method, path, body, store } = ctx;
  if (path !== "/league/events" && !path.startsWith("/league/events/")) return null;
  const now = ctx.now ?? Date.now();
  const me = ctx.user?.id;
  const who = me ? ctx.person(me) : undefined;
  const moderator = !!me && ctx.isModerator(me);
  const myPartner = me ? store.partners().find((p) => p.ownerUserId === me) : undefined;
  const owner = (e: LeagueEvent) => !!me && mayEditEvent(store, e, me, moderator);

  const active = (s: EventSignup) => s.status !== "cancelled";
  const signupsOf = (e: LeagueEvent) => store.signups().filter((s) => s.eventId === e.id && active(s));
  const seats = (e: LeagueEvent) => {
    const all = signupsOf(e), going = all.filter((s) => s.status === "going").length;
    return { going, waitlist: all.filter((s) => s.status === "waitlist").length, left: e.capacity === null ? null : Math.max(0, e.capacity - going) };
  };
  const over = (e: LeagueEvent) => e.endsAt <= now;
  const closed = (e: LeagueEvent) => over(e) || (e.registrationUntil !== null && e.registrationUntil <= now);
  const view = (e: LeagueEvent, full: boolean) => {
    const mine = me ? store.signups().find((s) => s.eventId === e.id && s.userId === me && active(s)) : undefined;
    const in_ = !!mine && mine.status === "going" && (mine.adult === "not_needed" || mine.adult === "confirmed");
    const mayEdit = owner(e);
    return {
      id: e.id, kind: e.kind, discipline: e.discipline, title: e.title, summary: e.summary, format: e.format, city: e.city, place: e.place,
      day: e.day, endDay: e.endDay, startTime: e.startTime, endTime: e.endTime, timeZone: e.timeZone, startsAt: e.startsAt, endsAt: e.endsAt,
      capacity: e.capacity, minAge: e.minAge, registrationUntil: e.registrationUntil, organizer: e.organizer, status: e.status, link: e.link,
      photo: e.photo ? `/league/event-photo/${e.photo.id}` : null,
      skin: e.skin ?? null,
      ...(full ? { description: e.description, details: e.details, programme: e.programme } : {}),
      seats: seats(e), over: over(e), closed: closed(e),
      my: mine ? { status: mine.status, adult: mine.adult } : null,
      // told up front, so nobody presses a button that will refuse them
      tooYoung: !!who && e.minAge > 0 && (who.age === null || who.age < e.minAge),
      hasOnlineLink: !!e.onlineLink, onlineLink: in_ || mayEdit ? e.onlineLink : null,
      mine: mayEdit,
      competition: e.competition ? { ranking: e.competition.ranking, criteria: e.competition.criteria, prizes: e.competition.prizes, resultsPublished: e.competition.resultsPublished } : null,
      ...(e.competition?.resultsPublished ? { results: resultsView(e, e.competition.ranking) } : {}),
    };
  };
  const shownName = (userId: string) => { const p = ctx.person(userId); return p ? (p.minor ? p.name.split(/\s+/)[0]! : p.name) : ""; };
  /** Only places that are confirmed (a minor's by a teacher) and still active. */
  const confirmedSignup = (e: LeagueEvent, signupId: string) => {
    const s = store.signup(signupId);
    return s && s.eventId === e.id && s.status === "going" && (s.adult === "not_needed" || s.adult === "confirmed") ? s : undefined;
  };
  function resultsView(e: LeagueEvent, ranking: boolean) {
    return (e.results ?? []).flatMap((r) => {
      const s = confirmedSignup(e, r.signupId);
      if (!s) return [];
      return [{ name: shownName(s.userId), award: r.award, work: r.work, ...(ranking ? { place: r.place, score: r.score } : {}) }];
    }).sort((a, b) => ((a as { place?: number | null }).place ?? 1e9) - ((b as { place?: number | null }).place ?? 1e9));
  }
  /** A place was freed: the first people waiting move up, in the order they came. */
  const promote = (e: LeagueEvent) => {
    if (e.capacity === null) return;
    let free = e.capacity - signupsOf(e).filter((s) => s.status === "going").length;
    for (const s of signupsOf(e).filter((x) => x.status === "waitlist").sort((a, b) => a.createdAt - b.createdAt)) {
      if (free <= 0) break;
      store.putSignup({ ...s, status: "going" }); free--;
    }
  };

  // ---- the calendar: public -----------------------------------------------------
  if (path === "/league/events" && method === "GET") {
    const q = ctx.query, from = q.get("from") ?? "", to = q.get("to") ?? "";
    const mineOnly = q.get("mine") === "1";
    const signed = new Set(me ? store.signups().filter((s) => s.userId === me && active(s)).map((s) => s.eventId) : []);
    const list = store.events()
      // a cancelled event stays visible to the people who had signed up, so they learn of it
      .filter((e) => e.status === "published" || (e.status === "cancelled" && signed.has(e.id)))
      .filter((e) => !mineOnly || signed.has(e.id))
      .filter((e) => (DAY.test(from) || DAY.test(to)) ? (!DAY.test(to) || e.day <= to) && (!DAY.test(from) || e.endDay >= from) : q.get("past") === "1" ? over(e) : !over(e))
      .filter((e) => !q.get("kind") || e.kind === q.get("kind"))
      .filter((e) => !q.get("format") || e.format === q.get("format"))
      .sort((a, b) => (q.get("past") === "1" ? b.startsAt - a.startsAt : a.startsAt - b.startsAt));
    return { status: 200, body: { events: list.map((e) => view(e, false)), kinds: EVENT_KINDS, zones: EVENT_ZONES, mayCreate: moderator || (!!myPartner && myPartner.status !== "rejected") } };
  }

  // ---- signing up: the teacher's side --------------------------------------------
  if (path === "/league/events/signups/to-confirm" && method === "GET") {
    if (!me) return err(401, "UNAUTHORIZED");
    if (!ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    const list = store.signups().filter((s) => active(s) && s.adult === "waiting" && ctx.isTeacherOf(me, s.userId)).sort((a, b) => a.createdAt - b.createdAt);
    return { status: 200, body: { signups: list.flatMap((s) => {
      const e = store.event(s.eventId);
      return e ? [{ id: s.id, learner: ctx.person(s.userId)?.name ?? "", status: s.status, event: view(e, false) }] : [];
    }) } };
  }
  const confirmRoute = /^\/league\/events\/signups\/([^/]+)\/confirm$/.exec(path);
  if (confirmRoute && method === "POST") {
    if (!me) return err(401, "UNAUTHORIZED");
    const s = store.signup(confirmRoute[1]!);
    const e = s && store.event(s.eventId);
    if (!s || !e || !ctx.isTeacherOf(me, s.userId)) return err(404, "NO_SIGNUP");
    if (s.adult !== "waiting" || !active(s)) return err(409, "ALREADY_DECIDED");
    if (body.ok === false) { store.putSignup({ ...s, adult: "declined", status: "cancelled", confirmedBy: me }); promote(e); }
    else store.putSignup({ ...s, adult: "confirmed", confirmedBy: me });
    return { status: 200, body: { signup: { id: s.id, adult: store.signup(s.id)!.adult, status: store.signup(s.id)!.status } } };
  }

  // ---- writing an event ----------------------------------------------------------
  const read = (prev: LeagueEvent | null): LeagueEvent | Res => {
    const text = (k: string, max: number, was: string) => (body[k] !== undefined ? clean(body[k], max) : was);
    const title = text("title", 100, prev?.title ?? ""), summary = text("summary", 300, prev?.summary ?? ""), description = text("description", 3000, prev?.description ?? "");
    const details = text("details", 1200, prev?.details ?? ""), programme = text("programme", 1500, prev?.programme ?? "");
    const city = text("city", 60, prev?.city ?? ""), place = text("place", 160, prev?.place ?? "");
    if (!title) return err(400, "TITLE_REQUIRED");
    if (!summary) return err(400, "SUMMARY_REQUIRED");
    if (!description) return err(400, "DESCRIPTION_REQUIRED", { hint: "what will happen and who it is for" });
    const kind = (body.kind !== undefined ? body.kind : prev?.kind ?? "other") as EventKind;
    if (!EVENT_KINDS.includes(kind)) return err(400, "BAD_KIND");
    const discipline = body.discipline !== undefined ? body.discipline : prev?.discipline ?? "other";
    if (discipline !== "other" && !isDisciplineId(discipline)) return err(400, "BAD_DISCIPLINE");
    const format = (body.format !== undefined ? body.format : prev?.format ?? "onsite") as LeagueEvent["format"];
    if (!FORMATS.includes(format)) return err(400, "BAD_FORMAT");
    if (format !== "online" && !city) return err(400, "CITY_REQUIRED", { hint: "where people come to" });
    for (const k of ["onlineLink", "link"]) if (body[k] && !httpsLink(body[k])) return err(400, "BAD_LINK");
    const onlineLink = body.onlineLink !== undefined ? httpsLink(body.onlineLink) : prev?.onlineLink ?? null;
    const flags = flagsOf(title, summary, description, details, programme, city, place);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if (flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED", { hint: "the event's page and its online room have their own fields" });

    const timeZone = String(body.timeZone !== undefined ? body.timeZone : prev?.timeZone ?? "Europe/Moscow");
    if (!(EVENT_ZONES as readonly string[]).includes(timeZone)) return err(400, "BAD_TIME_ZONE");
    const day = String(body.day !== undefined ? body.day : prev?.day ?? ""), startTime = String(body.startTime !== undefined ? body.startTime : prev?.startTime ?? "");
    const endDay = String((body.endDay !== undefined ? body.endDay : prev?.endDay) || day), endTime = String(body.endTime !== undefined ? body.endTime : prev?.endTime ?? "");
    const startsAt = zonedEpoch(day, startTime, timeZone);
    if (startsAt === null) return err(400, "BAD_DATE", { hint: "the day as YYYY-MM-DD and the time as HH:MM" });
    // without an end time the event is taken to last two hours, for the calendar and for "is it over"
    const endsAt = endTime ? zonedEpoch(endDay, endTime, timeZone) : zonedEpoch(endDay, startTime, timeZone)! + 2 * 3600_000;
    if (endsAt === null || endsAt <= startsAt) return err(400, "BAD_END", { hint: "the end comes after the start" });
    if (endsAt - startsAt > 31 * 86_400_000) return err(400, "BAD_END", { hint: "an event lasts a month at most" });

    const num = (v: unknown, lo: number, hi: number): number | null | "bad" => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isInteger(n) && n >= lo && n <= hi ? n : "bad";
    };
    const capacity = body.capacity !== undefined ? num(body.capacity, 1, 100_000) : prev?.capacity ?? null;
    if (capacity === "bad") return err(400, "BAD_NUMBER");
    const minAge = Number(body.minAge !== undefined ? body.minAge : prev?.minAge ?? 0);
    if (!AGES.includes(minAge as 0)) return err(400, "BAD_MIN_AGE", { hint: "0, 14, 16 or 18" });
    let registrationUntil = prev?.registrationUntil ?? null;
    if (body.registrationUntil !== undefined) {
      const until = body.registrationUntil === null || body.registrationUntil === "" ? null : zonedEpoch(String(body.registrationUntil), "23:59", timeZone);
      if (body.registrationUntil && until === null) return err(400, "BAD_DATE");
      registrationUntil = until;
    }
    let competition: Competition | null = prev?.competition ?? null;
    if (body.competition !== undefined) {
      if (body.competition === null || body.competition === false) competition = null;
      else {
        if (!COMPETITION_KINDS.includes(kind)) return err(400, "NOT_A_COMPETITION_KIND", { hint: "a jam, festival, contest or olympiad" });
        const c = body.competition as Record<string, unknown>;
        const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => clean(x, max)).filter(Boolean).slice(0, n) : []);
        const criteria = list(c.criteria, 10, 120), prizes = list(c.prizes, 10, 160);
        const cflags = flagsOf(...criteria, ...prizes);
        if (cflags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
        if (cflags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED");
        competition = { ranking: c.ranking === true, criteria, prizes, resultsPublished: prev?.competition?.resultsPublished ?? false };
      }
    }
    // one look for everyone (ADR-SKINS §6): null means every reader keeps their own skin
    let skin: EventSkin | null = prev?.skin ?? null;
    if (body.skin !== undefined) {
      if (body.skin === null || body.skin === "") skin = null;
      else if (typeof body.skin === "string" && (EVENT_SKINS as readonly string[]).includes(body.skin)) skin = body.skin as EventSkin;
      else return err(400, "BAD_SKIN");
    }
    const organizer = prev?.organizer ?? (myPartner && !moderator ? myPartner.name : clean(body.organizer, 80) || myPartner?.name || "");
    if (!organizer) return err(400, "ORGANIZER_REQUIRED");
    return {
      id: prev?.id ?? uuid(), kind, discipline: discipline as LeagueDiscipline, title, summary, description, details, programme,
      format, city, place, onlineLink: format === "onsite" ? null : onlineLink, link: body.link !== undefined ? httpsLink(body.link) : prev?.link ?? null,
      day, endDay, startTime, endTime, timeZone, startsAt, endsAt, capacity, minAge: minAge as 0 | 14 | 16 | 18, registrationUntil,
      organizer: moderator && body.organizer !== undefined && prev ? clean(body.organizer, 80) || organizer : organizer,
      partnerId: prev ? prev.partnerId : myPartner && !moderator ? myPartner.id : null, createdBy: prev?.createdBy ?? me!,
      photo: prev?.photo ?? null, status: prev?.status ?? "draft", createdAt: prev?.createdAt ?? now, publishedAt: prev?.publishedAt ?? null,
      competition, results: competition ? prev?.results ?? [] : [], skin,
    };
  };
  const isRes = (x: object): x is Res => "status" in x && "body" in x && !("title" in x);

  if (path === "/league/events/mine" && method === "GET") {
    if (!me) return err(401, "UNAUTHORIZED");
    const list = store.events().filter((e) => (moderator && !e.partnerId) || e.createdBy === me || (!!myPartner && e.partnerId === myPartner.id)).sort((a, b) => b.startsAt - a.startsAt);
    return { status: 200, body: { events: list.map((e) => view(e, false)) } };
  }
  if (path === "/league/events" && method === "POST") {
    if (!me) return err(401, "UNAUTHORIZED");
    if (!moderator && (!myPartner || myPartner.status === "rejected")) return err(403, "NOT_AN_ORGANISER", { hint: "events are added by the league and by partner organisations" });
    const e = read(null);
    if (isRes(e)) return e;
    store.putEvent(e);
    return { status: 201, body: { event: view(e, true) } };
  }

  const route = /^\/league\/events\/([^/]+)(?:\/(status|signup|cancel-signup|participants|results))?$/.exec(path);
  if (route && !["mine", "signups"].includes(route[1]!)) {
    const e = store.event(route[1]!);
    const mayEdit = !!e && owner(e);
    const signedUp = !!e && !!me && store.signups().some((s) => s.eventId === e.id && s.userId === me && active(s));
    if (!e || (e.status === "draft" && !mayEdit) || (e.status === "cancelled" && !mayEdit && !signedUp)) return err(404, "NO_EVENT");
    const action = route[2];
    if (!action && method === "GET") return { status: 200, body: { event: view(e, true) } };
    if (!me) return err(401, "UNAUTHORIZED");

    if (!action && method === "PUT") {
      if (!mayEdit) return err(403, "FORBIDDEN");
      const next = read(e);
      if (isRes(next)) return next;
      store.putEvent(next);
      promote(next); // more places may have been added
      return { status: 200, body: { event: view(next, true) } };
    }
    if (action === "status" && method === "POST") {
      if (!mayEdit) return err(403, "FORBIDDEN");
      const status = body.status;
      if (status !== "published" && status !== "draft" && status !== "cancelled") return err(400, "BAD_STATUS");
      if (status === "published" && !moderator && myPartner?.status !== "approved") return err(409, "PARTNER_NOT_APPROVED", { hint: "the organisation is still being checked" });
      if (status === "draft" && signupsOf(e).length) return err(409, "HAS_SIGNUPS", { hint: "people are signed up: cancel the event instead of hiding it" });
      const next: LeagueEvent = { ...e, status, publishedAt: status === "published" ? e.publishedAt ?? now : e.publishedAt };
      store.putEvent(next);
      return { status: 200, body: { event: view(next, true) } };
    }
    if (action === "participants" && method === "GET") {
      if (!mayEdit) return err(403, "FORBIDDEN");
      const all = signupsOf(e).sort((a, b) => a.createdAt - b.createdAt);
      // a minor is on the organiser's list only once a teacher has confirmed, and by first name
      const shown = all.filter((s) => s.adult === "not_needed" || s.adult === "confirmed");
      return { status: 200, body: {
        participants: shown.map((s) => { const p = ctx.person(s.userId); return { name: p ? (p.minor ? p.name.split(/\s+/)[0]! : p.name) : "", minor: p?.minor ?? true, status: s.status }; }),
        awaitingTeacher: all.length - shown.length,
      } };
    }
    if (action === "results") {
      if (!mayEdit) return err(403, "FORBIDDEN");
      if (!e.competition) return err(409, "NOT_A_COMPETITION");
      if (method === "GET") {
        // the organiser's sheet: every confirmed participant, with what is entered so far
        const entered = new Map((e.results ?? []).map((r) => [r.signupId, r]));
        const rows = signupsOf(e).filter((s) => s.status === "going" && (s.adult === "not_needed" || s.adult === "confirmed"))
          .map((s) => { const r = entered.get(s.id); return { signupId: s.id, name: shownName(s.userId), place: r?.place ?? null, score: r?.score ?? null, award: r?.award ?? "", work: r?.work ?? "" }; });
        return { status: 200, body: { results: rows, competition: e.competition } };
      }
      if (method === "POST") {
        const input = Array.isArray(body.results) ? (body.results as Record<string, unknown>[]) : null;
        if (!input || input.length > 1000) return err(400, "BAD_RESULTS");
        const out: CompetitionResult[] = [];
        for (const r of input) {
          const signupId = String(r.signupId ?? "");
          if (!confirmedSignup(e, signupId)) return err(400, "NOT_A_PARTICIPANT");
          const place = r.place === null || r.place === undefined || r.place === "" ? null : Number(r.place);
          const score = r.score === null || r.score === undefined || r.score === "" ? null : Number(r.score);
          if (place !== null && !(Number.isInteger(place) && place >= 1 && place <= 1000)) return err(400, "BAD_PLACE");
          if (score !== null && !(Number.isFinite(score) && score >= 0 && score <= 1_000_000)) return err(400, "BAD_SCORE");
          const award = clean(r.award, 120), work = clean(r.work, 160);
          const f = flagsOf(award, work);
          if (f.some((x) => HARM.includes(x))) return err(422, "TEXT_FLAGGED");
          if (f.some((x) => CONTACT.includes(x))) return err(422, "CONTACTS_NOT_ALLOWED");
          out.push({ signupId, place: e.competition.ranking ? place : null, score: e.competition.ranking ? score : null, award, work });
        }
        const publish = body.publish === true;
        if (publish && !over(e)) return err(409, "NOT_OVER", { hint: "results are published after the event ends" });
        const next: LeagueEvent = { ...e, results: out, competition: { ...e.competition, resultsPublished: body.publish === undefined ? e.competition.resultsPublished : publish } };
        store.putEvent(next);
        return { status: 200, body: { event: view(next, true) } };
      }
      return err(405, "METHOD_NOT_ALLOWED");
    }
    if (action === "signup" && method === "POST") {
      if (e.status !== "published") return err(409, "CANCELLED");
      if (closed(e)) return err(409, "REGISTRATION_CLOSED");
      if (mayEdit) return err(403, "OWN_EVENT");
      if (!who) return err(403, "FORBIDDEN");
      if (e.minAge > 0 && (who.age === null || who.age < e.minAge)) return err(403, "TOO_YOUNG", { minAge: e.minAge });
      if (signedUp) return err(409, "ALREADY_SIGNED_UP");
      const s: EventSignup = {
        id: uuid(), eventId: e.id, userId: me,
        status: e.capacity === null || signupsOf(e).filter((x) => x.status === "going").length < e.capacity ? "going" : "waitlist",
        adult: who.minor ? "waiting" : "not_needed", confirmedBy: null, createdAt: now,
      };
      store.putSignup(s);
      return { status: 201, body: { event: view(e, true) } };
    }
    if (action === "cancel-signup" && method === "POST") {
      const s = store.signups().find((x) => x.eventId === e.id && x.userId === me && active(x));
      if (!s) return err(404, "NO_SIGNUP");
      store.putSignup({ ...s, status: "cancelled" });
      promote(e);
      return { status: 200, body: { event: view(e, true) } };
    }
    return err(405, "METHOD_NOT_ALLOWED");
  }
  return err(404, "NO_ROUTE");
}
