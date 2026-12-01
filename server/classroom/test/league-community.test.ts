import { describe, expect, it } from "vitest";
import { handleLeague, memLeagueStore, type LeagueCtx } from "../src/league";
import { handleLeagueCommunity, OPEN_REQUESTS_PER_MEMBER } from "../src/league-community";
import { hydrateLeague, PgWriter, wireLeague, type Q } from "../src/pg";

const T0 = Date.UTC(2026, 10, 20, 9);
const DAY = 86_400_000;

function world() {
  const store = memLeagueStore();
  const people: Record<string, { name: string; age: number | null; minor: boolean }> = {
    mod: { name: "Moderator", age: 30, minor: false }, vera: { name: "Vera Expert", age: 34, minor: false }, ann: { name: "Ann Adult", age: 22, minor: false },
    kid: { name: "Tima Roster", age: 15, minor: true }, teach: { name: "Teacher", age: 41, minor: false }, other: { name: "Other Teacher", age: 39, minor: false },
  };
  let now = T0;
  const call = (who: string | null, method: string, path: string, body: Record<string, unknown> = {}) => {
    const [p, q = ""] = path.split("?");
    const ctx: LeagueCtx = {
      method, path: p!, query: new URLSearchParams(q), body, user: who ? { id: who } : undefined, store,
      person: (id) => people[id], isModerator: (id) => id === "mod", isTeacher: (id) => id === "teach" || id === "other",
      isTeacherOf: (t, l) => t === "teach" && l === "kid", onPartnerApproved: () => {}, now,
    };
    const r = (handleLeagueCommunity(ctx) ?? handleLeague(ctx))!;
    return { status: r.status, body: r.body as any };
  };
  const card = { kind: "expert", role: "Lead animator", about: "Fifteen years of character animation for games.", disciplines: ["animation"], city: "Kazan", site: "https://example.org/vera" };
  const expert = () => {
    const p = call("vera", "POST", "/league/people", card).body.person;
    call("mod", "POST", `/league/people/${p.id}/decide`, { approve: true });
    return p.id as string;
  };
  const ask = { category: "consulting", topic: "Walk cycle feels floaty", text: "My character slides on the ground. What should I check first?" };
  return { store, call, card, expert, ask, tick: (ms: number) => { now += ms; } };
}

describe("league people", () => {
  it("leaves the other league routes to the league handler", () => {
    const w = world();
    expect(w.call(null, "GET", "/league/summary").status).toBe(200);
    expect(handleLeagueCommunity({ path: "/league/showcase" } as LeagueCtx)).toBeNull();
  });
  it("shows published cards to anyone; ambassadors and sponsors are appointed by a moderator", () => {
    const w = world();
    expect(w.call(null, "GET", "/league/people").body.people).toEqual([]);
    const amb = w.call("mod", "POST", "/league/people", { kind: "ambassador", name: "Nika Orlova", role: "Game designer", about: "Speaks at schools about making first games." });
    expect(amb.status).toBe(201);
    expect(w.call("mod", "POST", "/league/people", { kind: "sponsor", name: "Northwind Fund", role: "Supports the league's jams", about: "Prizes and mentoring for student teams." }).status).toBe(201);
    expect(w.call("ann", "POST", "/league/people", { ...w.card, kind: "ambassador" }).body.error).toBe("APPOINTED_ONLY");
    expect(w.call("ann", "POST", "/league/people", { ...w.card, kind: "sponsor" }).body.error).toBe("APPOINTED_ONLY");
    const pub = w.call(null, "GET", "/league/people").body;
    expect(pub.people.map((p: any) => p.name)).toEqual(["Nika Orlova", "Northwind Fund"]);
    expect(pub.counts).toEqual({ ambassador: 1, specialist: 0, expert: 0, sponsor: 1 });
    expect(w.call(null, "GET", "/league/people?kind=sponsor").body.people).toHaveLength(1);
    // nothing about accounts leaves the server
    expect(JSON.stringify(pub)).not.toContain("userId");
    expect(w.call("mod", "POST", "/league/people", { kind: "ambassador", role: "x", about: "y" }).body.error).toBe("NAME_REQUIRED");
  });
  it("lets an adult apply as a specialist or an expert; a moderator publishes", () => {
    const w = world();
    expect(w.call("kid", "POST", "/league/people", w.card).body.error).toBe("ADULTS_ONLY");
    expect(w.call(null, "POST", "/league/people", w.card).status).toBe(401);
    const p = w.call("vera", "POST", "/league/people", { ...w.card, name: "Somebody Famous" }).body.person;
    // the card carries the account's name, whatever was sent
    expect(p).toMatchObject({ status: "pending", name: "Vera Expert", kind: "expert" });
    expect(w.call(null, "GET", "/league/people").body.people).toEqual([]);
    expect(w.call("vera", "POST", "/league/people", w.card).body.error).toBe("ALREADY_LISTED");
    expect(w.call("vera", "POST", "/league/people", { ...w.card, kind: "specialist" }).status).toBe(201);
    expect(w.call("ann", "GET", "/league/people/pending").status).toBe(403);
    expect(w.call("mod", "GET", "/league/people/pending").body.people).toHaveLength(2);
    expect(w.call("ann", "POST", `/league/people/${p.id}/decide`, { approve: true }).status).toBe(404);
    w.call("mod", "POST", `/league/people/${p.id}/decide`, { approve: true });
    expect(w.call(null, "GET", "/league/people?kind=expert").body.people[0]).toMatchObject({ name: "Vera Expert", answers: true });
    expect(w.call("vera", "GET", "/league/people/mine").body).toMatchObject({ mayApply: true, people: [{ status: "published" }, { status: "pending" }] });
    expect(w.call("kid", "GET", "/league/people/mine").body.mayApply).toBe(false);
  });
  it("sends an owner's edit back to the moderator, and keeps contacts out of a card", () => {
    const w = world(); const id = w.expert();
    expect(w.call("vera", "PUT", `/league/people/${id}`, { about: "Пишите в тг @vera_anim" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("vera", "PUT", `/league/people/${id}`, { site: "http://example.org" }).body.error).toBe("BAD_LINK");
    expect(w.call("vera", "PUT", `/league/people/${id}`, { disciplines: ["animation", "nonsense"] }).body.error).toBe("BAD_DISCIPLINE");
    expect(w.call("ann", "PUT", `/league/people/${id}`, { about: "Mine now" }).status).toBe(404);
    expect(w.call("vera", "PUT", `/league/people/${id}`, { about: "Now also teaches rigging." }).body.person.status).toBe("pending");
    expect(w.call(null, "GET", "/league/people").body.people).toEqual([]);
    w.call("mod", "POST", `/league/people/${id}/decide`, { approve: true });
    // a moderator's edit stays public
    expect(w.call("mod", "PUT", `/league/people/${id}`, { role: "Animation director" }).body.person).toMatchObject({ status: "published", role: "Animation director" });
    expect(w.call("vera", "POST", `/league/people/${id}/hide`).body.person.status).toBe("hidden");
    expect(w.call(null, "GET", "/league/people").body.people).toEqual([]);
  });
});

describe("league help: materials", () => {
  it("is written by a moderator and read by anyone, until its deadline", () => {
    const w = world();
    expect(w.call(null, "GET", "/league/help").body).toMatchObject({ categories: ["tools", "consulting", "publishing", "producing", "grants"], resources: [] });
    expect(w.call("ann", "POST", "/league/help/resources", { category: "tools", title: "Blender", summary: "Free 3D suite." }).status).toBe(403);
    expect(w.call("mod", "POST", "/league/help/resources", { category: "nonsense", title: "x", summary: "y" }).body.error).toBe("BAD_CATEGORY");
    expect(w.call("mod", "POST", "/league/help/resources", { category: "tools", title: "Blender", summary: "Free 3D suite.", link: "ftp://x" }).body.error).toBe("BAD_LINK");
    const tool = w.call("mod", "POST", "/league/help/resources", { category: "tools", title: "Blender", summary: "Free 3D suite.", link: "https://www.blender.org/", provider: "Blender Foundation" }).body.resource;
    const grant = w.call("mod", "POST", "/league/help/resources", { category: "grants", title: "Student jam grant", summary: "Small grants for jam teams.", until: new Date(T0 + 10 * DAY).toISOString() }).body.resource;
    // a call with a deadline comes first
    expect(w.call(null, "GET", "/league/help").body.resources.map((r: any) => r.id)).toEqual([grant.id, tool.id]);
    w.tick(11 * DAY);
    expect(w.call(null, "GET", "/league/help").body.resources.map((r: any) => r.id)).toEqual([tool.id]);
    expect(w.call("mod", "PUT", `/league/help/resources/${tool.id}`, { summary: "Free and open 3D suite." }).body.resource.summary).toBe("Free and open 3D suite.");
    w.call("mod", "POST", `/league/help/resources/${tool.id}/hide`);
    expect(w.call(null, "GET", "/league/help").body.resources).toEqual([]);
  });
});

describe("league help: requests", () => {
  it("goes from a member to a helper and back, through the platform", () => {
    const w = world(); w.expert();
    expect(w.call(null, "POST", "/league/help/requests", w.ask).status).toBe(401);
    expect(w.call("ann", "POST", "/league/help/requests", { ...w.ask, topic: "" }).body.error).toBe("TOPIC_REQUIRED");
    expect(w.call("ann", "POST", "/league/help/requests", { ...w.ask, text: "" }).body.error).toBe("TEXT_REQUIRED");
    const r = w.call("ann", "POST", "/league/help/requests", { ...w.ask, projectLink: "https://example.org/walk" }).body.request;
    expect(r).toMatchObject({ status: "new", adult: "not_needed", repliedBy: null });
    // an ordinary member is not a helper; a moderator and a published expert are
    expect(w.call("ann", "GET", "/league/help/requests/queue").status).toBe(403);
    expect(w.call("teach", "GET", "/league/help/requests/queue").status).toBe(403);
    expect(w.call("mod", "GET", "/league/help/requests/queue").body.requests).toHaveLength(1);
    expect(w.call("vera", "GET", "/league/help/requests/queue").body.requests[0]).toMatchObject({ topic: w.ask.topic, from: { name: "Ann Adult", minor: false }, taken: false });
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/take`).body.request).toMatchObject({ status: "in_work", takenByMe: true });
    expect(w.call("mod", "POST", `/league/help/requests/${r.id}/take`).body.error).toBe("ALREADY_TAKEN");
    expect(w.call("ann", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Self-help" }).status).toBe(404);
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "" }).body.error).toBe("REPLY_REQUIRED");
    // between adults a contact is ordinary
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Check the foot contact frames. Happy to look at the file: тг @vera_anim" }).status).toBe(200);
    // the member reads the answer and who gave it, by the name on the public card
    expect(w.call("ann", "GET", "/league/help/requests/mine").body.requests[0]).toMatchObject({ status: "answered", repliedBy: "Vera Expert" });
    expect(w.call("vera", "GET", "/league/help/requests/queue").body.requests).toEqual([]);
    expect(w.call("ann", "POST", `/league/help/requests/${r.id}/close`).body.request.status).toBe("closed");
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "One more thing" }).body.error).toBe("CLOSED");
  });
  it("names the league, not a person, when a moderator without a card answers", () => {
    const w = world();
    const r = w.call("ann", "POST", "/league/help/requests", w.ask).body.request;
    w.call("mod", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Start with the contact frames." });
    expect(w.call("ann", "GET", "/league/help/requests/mine").body.requests[0]).toMatchObject({ status: "answered", repliedBy: null });
  });
  it("puts a teacher between a minor and a helper, and keeps contacts out both ways", () => {
    const w = world(); w.expert();
    expect(w.call("kid", "POST", "/league/help/requests", { ...w.ask, text: "Напишите мне: +7 912 345-67-89" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    const r = w.call("kid", "POST", "/league/help/requests", w.ask).body.request;
    expect(r.adult).toBe("waiting");
    expect(w.call("vera", "GET", "/league/help/requests/queue").body.requests).toEqual([]);
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Hello" }).status).toBe(404);
    expect(w.call("ann", "GET", "/league/help/requests/to-confirm").status).toBe(403);
    expect(w.call("other", "GET", "/league/help/requests/to-confirm").body.requests).toEqual([]);
    expect(w.call("other", "POST", `/league/help/requests/${r.id}/confirm`, { ok: true }).status).toBe(404);
    expect(w.call("teach", "GET", "/league/help/requests/to-confirm").body.requests[0]).toMatchObject({ learner: "Tima Roster", topic: w.ask.topic });
    w.call("teach", "POST", `/league/help/requests/${r.id}/confirm`, { ok: true });
    expect(w.call("teach", "POST", `/league/help/requests/${r.id}/confirm`, { ok: true }).body.error).toBe("ALREADY_DECIDED");
    // the helper sees a first name only
    expect(w.call("vera", "GET", "/league/help/requests/queue").body.requests[0].from).toEqual({ name: "Tima", minor: true });
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Позвони мне: 8 912 345 67 89" }).body.error).toBe("CONTACT_VIA_TEACHER");
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Это наш секрет" }).body.error).toBe("TEXT_FLAGGED");
    expect(w.call("vera", "POST", `/league/help/requests/${r.id}/reply`, { reply: "Check that the foot stays on one spot while it is on the ground." }).status).toBe(200);
    // a request the teacher did not confirm never reaches a helper
    const no = w.call("kid", "POST", "/league/help/requests", { ...w.ask, topic: "Another" }).body.request;
    w.call("teach", "POST", `/league/help/requests/${no.id}/confirm`, { ok: false });
    expect(w.call("mod", "GET", "/league/help/requests/queue").body.requests).toEqual([]);
    expect(w.call("mod", "POST", `/league/help/requests/${no.id}/take`).status).toBe(404);
  });
  it("limits open requests, and keeps a helper's own request out of their queue", () => {
    const w = world(); w.expert();
    for (let i = 0; i < OPEN_REQUESTS_PER_MEMBER; i++) expect(w.call("ann", "POST", "/league/help/requests", { ...w.ask, topic: `Q${i}` }).status).toBe(201);
    expect(w.call("ann", "POST", "/league/help/requests", w.ask).body.error).toBe("TOO_MANY_OPEN");
    const own = w.call("vera", "POST", "/league/help/requests", { ...w.ask, category: "grants", topic: "My own grant" }).body.request;
    expect(w.call("vera", "GET", "/league/help/requests/queue").body.requests.map((r: any) => r.topic)).not.toContain("My own grant");
    expect(w.call("vera", "POST", `/league/help/requests/${own.id}/reply`, { reply: "Self" }).status).toBe(404);
  });
});

describe("league people and help: storage", () => {
  it("writes each kind of document and reads them back", async () => {
    const rows: { kind: string; doc: string }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith("insert")) { rows.push({ kind: String(params[0]), doc: String(params[2]) }); return { rows: [] }; }
      return { rows };
    } };
    const st = memLeagueStore(), writer = new PgWriter(q);
    wireLeague(writer, st);
    st.putPerson({ id: "p" } as never); st.putResource({ id: "r" } as never); st.putRequest({ id: "q" } as never);
    await writer.drain();
    expect(rows.map((r) => r.kind)).toEqual(["person", "resource", "request"]);
    const back = memLeagueStore();
    await hydrateLeague(q, back);
    expect([back.person("p"), back.resource("r"), back.request("q")].map((x) => x?.id)).toEqual(["p", "r", "q"]);
  });
});
