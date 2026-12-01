import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { issueSession, register } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { handleLeague, memLeagueStore, type LeagueCtx } from "../src/league";
import { handleLeagueEvents, zonedEpoch } from "../src/league-events";
import { hydrateLeague, PgWriter, wireLeague, type Q } from "../src/pg";

const T0 = Date.UTC(2026, 10, 20, 9); // 20 November 2026, 12:00 in Moscow
const DAY = 86_400_000;

function world() {
  const store = memLeagueStore();
  const people: Record<string, { name: string; age: number | null; minor: boolean }> = {
    mod: { name: "Moderator", age: 30, minor: false }, studio: { name: "Olga Studio", age: 35, minor: false }, fresh: { name: "New Org", age: 33, minor: false },
    ann: { name: "Ann Adult", age: 22, minor: false }, bob: { name: "Bob Adult", age: 25, minor: false }, cat: { name: "Cat Adult", age: 31, minor: false },
    kid: { name: "Tima Roster", age: 15, minor: true }, small: { name: "Sonya Small", age: 12, minor: true }, teach: { name: "Teacher", age: 41, minor: false }, other: { name: "Other Teacher", age: 39, minor: false },
  };
  let now = T0;
  const call = (who: string | null, method: string, path: string, body: Record<string, unknown> = {}) => {
    const [p, q = ""] = path.split("?");
    const ctx: LeagueCtx = {
      method, path: p!, query: new URLSearchParams(q), body, user: who ? { id: who } : undefined, store,
      person: (id) => people[id], isModerator: (id) => id === "mod", isTeacher: (id) => id === "teach" || id === "other",
      isTeacherOf: (t, l) => t === "teach" && (l === "kid" || l === "small"), onPartnerApproved: () => {}, now,
    };
    const r = (handleLeagueEvents(ctx) ?? handleLeague(ctx))!;
    return { status: r.status, body: r.body as any };
  };
  const partner = (who: string, approve: boolean) => {
    const p = call(who, "POST", "/league/partners", { name: `${who} org`, about: "An indie studio." }).body.partner;
    if (approve) call("mod", "POST", `/league/partners/${p.id}/decide`, { approve: true });
  };
  const jam = { kind: "jam", title: "Winter jam", summary: "Two days, one theme.", description: "Teams of four make a small game in two days and show it on the big screen.", details: "Bring a laptop and headphones.", programme: "12:00 theme\n18:00 first builds", format: "onsite", city: "Kazan", place: "Northwind hall, 2nd floor", day: "2026-12-05", startTime: "12:00", endDay: "2026-12-06", endTime: "18:00", timeZone: "Europe/Moscow", capacity: 2, minAge: 14 };
  const publish = (who = "mod", extra: Record<string, unknown> = {}) => {
    const e = call(who, "POST", "/league/events", { ...jam, organizer: "The league", ...extra }).body.event;
    call(who, "POST", `/league/events/${e.id}/status`, { status: "published" });
    return e.id as string;
  };
  return { store, call, partner, jam, publish, tick: (ms: number) => { now += ms; } };
}

describe("an event's date and time", () => {
  it("are the organiser's wall clock in the event's own time zone", () => {
    expect(zonedEpoch("2026-12-05", "12:00", "Europe/Moscow")).toBe(Date.UTC(2026, 11, 5, 9));
    expect(zonedEpoch("2026-12-05", "12:00", "Asia/Novosibirsk")).toBe(Date.UTC(2026, 11, 5, 5));
    expect(zonedEpoch("2026-12-05", "00:30", "Asia/Kamchatka")).toBe(Date.UTC(2026, 11, 4, 12, 30));
    expect(zonedEpoch("2026-12-05", "12:00", "UTC")).toBe(Date.UTC(2026, 11, 5, 12));
  });
  it("refuses a date that does not exist", () => {
    expect(zonedEpoch("2026-02-31", "12:00", "Europe/Moscow")).toBeNull();
    expect(zonedEpoch("2026-12-05", "25:00", "Europe/Moscow")).toBeNull();
    expect(zonedEpoch("5 December", "12:00", "Europe/Moscow")).toBeNull();
  });
});

describe("league events: writing one", () => {
  it("is for the league and for partner organisations; a partner publishes after the league's check", () => {
    const w = world();
    expect(handleLeagueEvents({ path: "/league/showcase" } as LeagueCtx)).toBeNull();
    expect(w.call(null, "POST", "/league/events", w.jam).status).toBe(401);
    expect(w.call("ann", "POST", "/league/events", w.jam).body.error).toBe("NOT_AN_ORGANISER");
    w.partner("fresh", false); w.partner("studio", true);
    const draft = w.call("fresh", "POST", "/league/events", w.jam).body.event;
    expect(draft).toMatchObject({ status: "draft", organizer: "fresh org", mine: true });
    expect(w.call("fresh", "POST", `/league/events/${draft.id}/status`, { status: "published" }).body.error).toBe("PARTNER_NOT_APPROVED");
    // a draft is nobody else's to read
    expect(w.call(null, "GET", `/league/events/${draft.id}`).status).toBe(404);
    expect(w.call("ann", "GET", `/league/events/${draft.id}`).status).toBe(404);
    const e = w.call("studio", "POST", "/league/events", { ...w.jam, organizer: "Somebody Else" }).body.event;
    // a partner's event carries the organisation's name, whatever was sent
    expect(e.organizer).toBe("studio org");
    expect(w.call("studio", "POST", `/league/events/${e.id}/status`, { status: "published" }).body.event.status).toBe("published");
    expect(w.call("fresh", "PUT", `/league/events/${e.id}`, { title: "Mine now" }).status).toBe(403);
    expect(w.call("mod", "PUT", `/league/events/${e.id}`, { title: "Winter jam 2026" }).body.event.title).toBe("Winter jam 2026");
    expect(w.call("mod", "POST", "/league/events", w.jam).body.error).toBe("ORGANIZER_REQUIRED");
    expect(w.call("studio", "GET", "/league/events/mine").body.events).toHaveLength(1);
  });
  it("checks the text, the place and the dates", () => {
    const w = world();
    const bad = (extra: Record<string, unknown>) => w.call("mod", "POST", "/league/events", { ...w.jam, organizer: "The league", ...extra }).body.error;
    expect(bad({ title: "" })).toBe("TITLE_REQUIRED");
    expect(bad({ description: "" })).toBe("DESCRIPTION_REQUIRED");
    expect(bad({ city: "" })).toBe("CITY_REQUIRED");
    expect(bad({ format: "online", city: "" })).toBeUndefined();
    expect(bad({ kind: "party" })).toBe("BAD_KIND");
    expect(bad({ day: "2026-02-31" })).toBe("BAD_DATE");
    expect(bad({ endDay: "2026-12-04" })).toBe("BAD_END");
    expect(bad({ endDay: "2026-12-05", endTime: "11:00" })).toBe("BAD_END");
    expect(bad({ endDay: "2027-03-01" })).toBe("BAD_END");
    expect(bad({ timeZone: "Mars/Olympus" })).toBe("BAD_TIME_ZONE");
    expect(bad({ capacity: 0 })).toBe("BAD_NUMBER");
    expect(bad({ minAge: 12 })).toBe("BAD_MIN_AGE");
    expect(bad({ link: "http://example.org" })).toBe("BAD_LINK");
    expect(bad({ details: "Вопросы: +7 912 345-67-89" })).toBe("CONTACTS_NOT_ALLOWED");
    expect(bad({ description: "Пишите в тг @jam_org" })).toBe("CONTACTS_NOT_ALLOWED");
    const e = w.call("mod", "POST", "/league/events", { ...w.jam, organizer: "The league", endTime: "", endDay: "" }).body.event;
    // with no end given, the event is taken to last two hours
    expect(e).toMatchObject({ day: "2026-12-05", endDay: "2026-12-05", startsAt: Date.UTC(2026, 11, 5, 9), endsAt: Date.UTC(2026, 11, 5, 11) });
  });
});

describe("league events: the calendar", () => {
  it("is public, shows what is published and still ahead, and answers a month's range", () => {
    const w = world();
    const jam = w.publish();
    const talk = w.publish("mod", { kind: "lecture", title: "How a level teaches", day: "2026-11-25", endDay: "2026-11-25", startTime: "19:00", endTime: "20:30", format: "online", city: "", onlineLink: "https://example.org/room" });
    w.call("mod", "POST", "/league/events", { ...w.jam, organizer: "The league", title: "A draft" });
    const list = w.call(null, "GET", "/league/events").body;
    expect(list.events.map((e: any) => e.id)).toEqual([talk, jam]); // soonest first
    expect(list.mayCreate).toBe(false);
    expect(list.events[0]).toMatchObject({ hasOnlineLink: true, onlineLink: null, my: null, seats: { going: 0, waitlist: 0 } });
    expect(list.events[0].description).toBeUndefined();
    expect(w.call(null, "GET", `/league/events/${jam}`).body.event).toMatchObject({ description: w.jam.description, details: w.jam.details, programme: w.jam.programme });
    expect(w.call(null, "GET", "/league/events?kind=lecture").body.events.map((e: any) => e.id)).toEqual([talk]);
    expect(w.call(null, "GET", "/league/events?format=onsite").body.events.map((e: any) => e.id)).toEqual([jam]);
    // December: the jam (5–6 December) is in it, the November talk is not
    expect(w.call(null, "GET", "/league/events?from=2026-12-01&to=2026-12-31").body.events.map((e: any) => e.id)).toEqual([jam]);
    expect(w.call(null, "GET", "/league/events?from=2026-12-06&to=2026-12-06").body.events.map((e: any) => e.id)).toEqual([jam]);
    expect(w.call("mod", "GET", "/league/events").body.mayCreate).toBe(true);
    w.tick(10 * DAY); // 30 November: the talk is over
    expect(w.call(null, "GET", "/league/events").body.events.map((e: any) => e.id)).toEqual([jam]);
    expect(w.call(null, "GET", "/league/events?past=1").body.events.map((e: any) => e.id)).toEqual([talk]);
  });
});

describe("league events: signing up", () => {
  it("counts places, keeps a waiting list in order, and moves people up when a place is freed", () => {
    const w = world(); const id = w.publish();
    expect(w.call(null, "POST", `/league/events/${id}/signup`).status).toBe(401);
    expect(w.call("mod", "POST", `/league/events/${id}/signup`).body.error).toBe("OWN_EVENT");
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).body.event).toMatchObject({ my: { status: "going", adult: "not_needed" }, seats: { going: 1, left: 1 } });
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).body.error).toBe("ALREADY_SIGNED_UP");
    w.tick(1000); w.call("bob", "POST", `/league/events/${id}/signup`);
    w.tick(1000);
    expect(w.call("cat", "POST", `/league/events/${id}/signup`).body.event).toMatchObject({ my: { status: "waitlist" }, seats: { going: 2, waitlist: 1, left: 0 } });
    expect(w.call("cat", "GET", "/league/events?mine=1").body.events).toHaveLength(1);
    expect(w.call("ann", "POST", `/league/events/${id}/cancel-signup`).body.event.my).toBeNull();
    expect(w.call("cat", "GET", `/league/events/${id}`).body.event).toMatchObject({ my: { status: "going" }, seats: { going: 2, waitlist: 0 } });
    expect(w.call("ann", "POST", `/league/events/${id}/cancel-signup`).status).toBe(404);
    // a person who left may come back, to the end of the line
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).body.event.my.status).toBe("waitlist");
    // the organiser adds places: the line moves
    w.call("mod", "PUT", `/league/events/${id}`, { capacity: 5 });
    expect(w.call("ann", "GET", `/league/events/${id}`).body.event.my.status).toBe("going");
    expect(w.call("mod", "GET", `/league/events/${id}/participants`).body.participants.map((p: any) => p.name)).toEqual(["Bob Adult", "Cat Adult", "Ann Adult"]);
    expect(w.call("ann", "GET", `/league/events/${id}/participants`).status).toBe(403);
  });
  it("holds a minor's place while a teacher decides, and shows the organiser a first name only", () => {
    const w = world(); const id = w.publish();
    expect(w.call("small", "POST", `/league/events/${id}/signup`).body.error).toBe("TOO_YOUNG");
    expect(w.call("small", "GET", `/league/events/${id}`).body.event.tooYoung).toBe(true);
    expect(w.call("kid", "POST", `/league/events/${id}/signup`).body.event).toMatchObject({ my: { status: "going", adult: "waiting" }, seats: { going: 1, left: 1 } });
    // the organiser does not see the minor yet, only that someone is waiting for a teacher
    expect(w.call("mod", "GET", `/league/events/${id}/participants`).body).toEqual({ participants: [], awaitingTeacher: 1 });
    expect(w.call("ann", "GET", "/league/events/signups/to-confirm").status).toBe(403);
    expect(w.call("other", "GET", "/league/events/signups/to-confirm").body.signups).toEqual([]);
    const ask = w.call("teach", "GET", "/league/events/signups/to-confirm").body.signups[0];
    expect(ask).toMatchObject({ learner: "Tima Roster", event: { title: "Winter jam" } });
    expect(w.call("other", "POST", `/league/events/signups/${ask.id}/confirm`, { ok: true }).status).toBe(404);
    expect(w.call("teach", "POST", `/league/events/signups/${ask.id}/confirm`, { ok: true }).body.signup).toMatchObject({ adult: "confirmed", status: "going" });
    expect(w.call("teach", "POST", `/league/events/signups/${ask.id}/confirm`, { ok: true }).body.error).toBe("ALREADY_DECIDED");
    expect(w.call("mod", "GET", `/league/events/${id}/participants`).body.participants).toEqual([{ name: "Tima", minor: true, status: "going" }]);
  });
  it("frees the place when the teacher says no, for the next person in line", () => {
    const w = world(); const id = w.publish("mod", { capacity: 1 });
    w.call("kid", "POST", `/league/events/${id}/signup`);
    w.tick(1000);
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).body.event.my.status).toBe("waitlist");
    const ask = w.call("teach", "GET", "/league/events/signups/to-confirm").body.signups[0];
    expect(w.call("teach", "POST", `/league/events/signups/${ask.id}/confirm`, { ok: false }).body.signup).toMatchObject({ adult: "declined", status: "cancelled" });
    expect(w.call("ann", "GET", `/league/events/${id}`).body.event.my.status).toBe("going");
    expect(w.call("kid", "GET", `/league/events/${id}`).body.event.my).toBeNull();
  });
  it("shows the online room to people who are signed up, and to nobody else", () => {
    const w = world();
    const id = w.publish("mod", { format: "online", city: "", onlineLink: "https://example.org/room", capacity: 1 });
    expect(w.call(null, "GET", `/league/events/${id}`).body.event).toMatchObject({ hasOnlineLink: true, onlineLink: null });
    expect(w.call("mod", "GET", `/league/events/${id}`).body.event.onlineLink).toBe("https://example.org/room");
    expect(w.call("kid", "POST", `/league/events/${id}/signup`).body.event.onlineLink).toBeNull(); // waits for the teacher
    const ask = w.call("teach", "GET", "/league/events/signups/to-confirm").body.signups[0];
    w.call("teach", "POST", `/league/events/signups/${ask.id}/confirm`, { ok: true });
    expect(w.call("kid", "GET", `/league/events/${id}`).body.event.onlineLink).toBe("https://example.org/room");
    w.tick(1000);
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).body.event).toMatchObject({ my: { status: "waitlist" }, onlineLink: null });
  });
  it("closes when the organiser said so, when the event is over, and when it is cancelled", () => {
    const w = world();
    const id = w.publish("mod", { registrationUntil: "2026-12-01" });
    expect(w.call("ann", "POST", `/league/events/${id}/signup`).status).toBe(201);
    expect(w.call("mod", "POST", `/league/events/${id}/status`, { status: "draft" }).body.error).toBe("HAS_SIGNUPS");
    w.tick(12 * DAY); // 2 December
    expect(w.call("bob", "GET", `/league/events/${id}`).body.event).toMatchObject({ closed: true, over: false });
    expect(w.call("bob", "POST", `/league/events/${id}/signup`).body.error).toBe("REGISTRATION_CLOSED");
    expect(w.call("mod", "POST", `/league/events/${id}/status`, { status: "cancelled" }).body.event.status).toBe("cancelled");
    // the person who signed up still finds it, marked cancelled; nobody else does
    expect(w.call("ann", "GET", "/league/events").body.events[0]).toMatchObject({ id, status: "cancelled" });
    expect(w.call("ann", "GET", `/league/events/${id}`).body.event.status).toBe("cancelled");
    expect(w.call("bob", "GET", "/league/events").body.events).toEqual([]);
    expect(w.call("bob", "GET", `/league/events/${id}`).status).toBe(404);
    expect(w.call("ann", "POST", `/league/events/${id}/cancel-signup`).status).toBe(200);
  });
});

describe("league events: storage", () => {
  it("writes events and sign-ups and reads them back", async () => {
    const rows: { kind: string; doc: string }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith("insert")) { rows.push({ kind: String(params[0]), doc: String(params[2]) }); return { rows: [] }; }
      return { rows };
    } };
    const st = memLeagueStore(), writer = new PgWriter(q);
    wireLeague(writer, st);
    st.putEvent({ id: "e" } as never); st.putSignup({ id: "s" } as never);
    await writer.drain();
    expect(rows.map((r) => r.kind)).toEqual(["event", "signup"]);
    const back = memLeagueStore();
    await hydrateLeague(q, back);
    expect([back.event("e"), back.signup("s")].map((x) => x?.id)).toEqual(["e", "s"]);
  });
});

describe("an event's photo (HTTP)", () => {
  let srv: Server, base = "";
  const dir = mkdtempSync(join(tmpdir(), "event-photo-"));
  const stores = makeStores();
  const tok: Record<string, string> = {};
  const saved = process.env.MEDIA_DIR;
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("a tiny picture of a jam hall")]);
  const call = async (who: string | null, method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${tok[who]}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const upload = async (who: string, id: string, bytes: Buffer) => {
    const r = await fetch(`${base}/league/events/${id}/photo`, { method: "POST", headers: { authorization: `Bearer ${tok[who]}`, "content-type": "application/octet-stream" }, body: new Uint8Array(bytes) });
    return { status: r.status, body: (await r.json()) as any };
  };
  beforeAll(async () => {
    process.env.MEDIA_DIR = dir;
    for (const name of ["mod", "member"]) {
      const u = register(stores.store, { region: "ru", email: `${name}@example.com`, displayName: name, password: "pw-123456", birthYear: 1990 });
      tok[name] = issueSession(stores.store, u, "ru", stores.schools).token;
      if (name === "mod") stores.store.putRole({ userId: u.id, kind: "league_moderator", scope: {} });
    }
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => { const s = api.listen(0, "127.0.0.1", () => resolve(s)); });
    const addr = srv.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });
  afterAll(async () => {
    await new Promise((r) => srv.close(r));
    if (saved === undefined) delete process.env.MEDIA_DIR; else process.env.MEDIA_DIR = saved;
    rmSync(dir, { recursive: true, force: true });
  });
  it("is put there by the organiser, is a picture by its bytes, and is public once the event is", async () => {
    const e = (await call("mod", "POST", "/league/events", { kind: "jam", title: "Winter jam", summary: "Two days.", description: "A small game in two days.", format: "onsite", city: "Kazan", day: "2027-01-10", startTime: "12:00", timeZone: "Europe/Moscow", organizer: "The league" })).body.event;
    expect(e.photo).toBeNull();
    expect((await upload("member", e.id, PNG)).status).toBe(404);
    expect((await upload("mod", e.id, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"))).body.error).toBe("NOT_AN_IMAGE");
    const up = await upload("mod", e.id, PNG);
    expect(up.status).toBe(200);
    expect(up.body.photo).toMatch(/^\/league\/event-photo\/[0-9a-f]{64}$/);
    // while the event is a draft, its picture is not served
    expect((await fetch(base + up.body.photo)).status).toBe(404);
    await call("mod", "POST", `/league/events/${e.id}/status`, { status: "published" });
    expect((await call(null, "GET", `/league/events/${e.id}`)).body.event.photo).toBe(up.body.photo);
    const got = await fetch(base + up.body.photo);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await got.arrayBuffer()).equals(PNG)).toBe(true);
    // the league_moderator role is the one that moderates the league
    expect((await call("mod", "GET", "/league/me")).body.moderator).toBe(true);
  });
});

describe("league events: competitions", () => {
  const sheet = (w: ReturnType<typeof world>, id: string) => w.call("mod", "GET", `/league/events/${id}/results`).body.results as { signupId: string; name: string }[];

  it("only a jam, festival, contest or olympiad can be a competition; off by default", () => {
    const w = world();
    const plain = w.publish();
    expect(w.call("ann", "GET", `/league/events/${plain}`).body.event.competition).toBeNull();
    expect(w.call("mod", "POST", "/league/events", { ...w.jam, kind: "lecture", organizer: "L", competition: { ranking: true } }).body.error).toBe("NOT_A_COMPETITION_KIND");
    expect(w.call("mod", "GET", `/league/events/${plain}/results`).body.error).toBe("NOT_A_COMPETITION");
    const id = w.publish("mod", { kind: "olympiad", competition: { ranking: true, criteria: ["Идея", "Исполнение"], prizes: ["Стажировка в студии"] } });
    expect(w.call("ann", "GET", `/league/events/${id}`).body.event.competition).toEqual({ ranking: true, criteria: ["Идея", "Исполнение"], prizes: ["Стажировка в студии"], resultsPublished: false });
  });

  it("results: confirmed participants only, published after the end, a minor by first name", () => {
    const w = world();
    const id = w.publish("mod", { capacity: 10, minAge: 0, competition: { ranking: true, criteria: ["Геймплей"], prizes: [] } });
    for (const who of ["ann", "bob", "kid", "small"]) w.call(who, "POST", `/league/events/${id}/signup`);
    w.call("teach", "POST", `/league/events/signups/${w.store.signups().find((s) => s.userId === "kid")!.id}/confirm`);
    const rows = sheet(w, id);
    expect(rows.map((r) => r.name).sort()).toEqual(["Ann Adult", "Bob Adult", "Tima"]); // Sonya is not confirmed yet
    const by = (n: string) => rows.find((r) => r.name === n)!.signupId;
    const small = w.store.signups().find((s) => s.userId === "small")!.id;
    expect(w.call("ann", "POST", `/league/events/${id}/results`, { results: [] }).status).toBe(403);
    expect(w.call("mod", "POST", `/league/events/${id}/results`, { results: [{ signupId: small, place: 1 }] }).body.error).toBe("NOT_A_PARTICIPANT");
    expect(w.call("mod", "POST", `/league/events/${id}/results`, { results: [{ signupId: by("Bob Adult"), place: 0 }] }).body.error).toBe("BAD_PLACE");
    const results = [{ signupId: by("Tima"), place: 1, score: 92, award: "Победитель", work: "Хранитель маяка" }, { signupId: by("Ann Adult"), place: 2, score: 80, award: "", work: "Ночной поезд" }];
    expect(w.call("mod", "POST", `/league/events/${id}/results`, { results, publish: true }).body.error).toBe("NOT_OVER");
    w.call("mod", "POST", `/league/events/${id}/results`, { results });
    expect(w.call("bob", "GET", `/league/events/${id}`).body.event).not.toHaveProperty("results");
    w.tick(20 * DAY); // the jam ends on 6 December
    w.call("mod", "POST", `/league/events/${id}/results`, { results, publish: true });
    expect(w.call("bob", "GET", `/league/events/${id}`).body.event.results).toEqual([
      { name: "Tima", place: 1, score: 92, award: "Победитель", work: "Хранитель маяка" },
      { name: "Ann Adult", place: 2, score: 80, award: "", work: "Ночной поезд" },
    ]);
  });

  it("without ranking the results carry awards only — no places, no scores", () => {
    const w = world();
    const id = w.publish("mod", { capacity: 10, competition: { ranking: false, prizes: ["Приз зрителей"] } });
    w.call("ann", "POST", `/league/events/${id}/signup`);
    const row = sheet(w, id)[0]!;
    w.tick(20 * DAY); // the jam ends on 6 December
    w.call("mod", "POST", `/league/events/${id}/results`, { results: [{ signupId: row.signupId, place: 1, score: 99, award: "Приз зрителей" }], publish: true });
    expect(w.call("bob", "GET", `/league/events/${id}`).body.event.results).toEqual([{ name: "Ann Adult", award: "Приз зрителей", work: "" }]);
  });
});

describe("one look for everyone (ADR-SKINS §6)", () => {
  it("the organiser may fix a skin for the event, and a bad one is refused", () => {
    const w = world();
    const e = w.call("mod", "POST", "/league/events", { ...w.jam, organizer: "The league", skin: "signal" }).body.event;
    expect(e.skin).toBe("signal");
    expect(w.call("mod", "GET", `/league/events/${e.id}`).body.event.skin).toBe("signal");
    // clearing the skin returns every reader to their own choice
    expect(w.call("mod", "PUT", `/league/events/${e.id}`, { skin: "" }).body.event.skin).toBeNull();
    expect(w.call("mod", "PUT", `/league/events/${e.id}`, { skin: "steam-punk" }).body.error).toBe("BAD_SKIN");
    // without the field the event carries no skin: everyone reads in their own
    const plain = w.call("mod", "POST", "/league/events", { ...w.jam, organizer: "The league" }).body.event;
    expect(plain.skin).toBeNull();
  });
});
