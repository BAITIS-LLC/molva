import { describe, expect, it } from "vitest";
import { handleLeague, memLeagueStore, type LeagueCtx } from "../src/league";
import { hydrateLeague, PgWriter, wireLeague, type Q } from "../src/pg";

const T0 = Date.UTC(2026, 10, 20, 9);
const DAY = 86_400_000;

function world() {
  const store = memLeagueStore();
  const people: Record<string, { name: string; age: number | null; minor: boolean }> = {
    studio: { name: "Olga Studio", age: 35, minor: false }, rival: { name: "Rival Org", age: 40, minor: false },
    ann: { name: "Ann Adult", age: 22, minor: false }, kid: { name: "Tima Roster", age: 15, minor: true }, small: { name: "Sonya", age: 12, minor: true },
    teach: { name: "Teacher", age: 41, minor: false }, other: { name: "Other Teacher", age: 39, minor: false }, mod: { name: "Moderator", age: 30, minor: false },
  };
  const approvedOwners: string[] = [];
  let now = T0;
  const call = (who: string | null, method: string, path: string, body: Record<string, unknown> = {}) => {
    const [p, q = ""] = path.split("?");
    const ctx: LeagueCtx = {
      method, path: p!, query: new URLSearchParams(q), body, user: who ? { id: who } : undefined, store,
      person: (id) => people[id],
      isModerator: (id) => id === "mod",
      isTeacher: (id) => id === "teach" || id === "other",
      isTeacherOf: (t, l) => t === "teach" && (l === "kid" || l === "small"),
      onPartnerApproved: (id) => { approvedOwners.push(id); },
      now,
    };
    const r = handleLeague(ctx)!;
    return { status: r.status, body: r.body as any };
  };
  const org = { name: "Northwind Studio", about: "An indie studio making narrative games.", site: "https://example.org", city: "Kazan" };
  const practice = { kind: "practice", title: "Props for a snow village", summary: "Model ten low-poly props.", tasks: "Model, unwrap and texture props from our concept sheet.", requirements: "Any 3D package.", discipline: "3d-art", format: "remote", minAge: 14, durationWeeks: 4, slots: 6 };
  const approvePartner = () => {
    const p = call("studio", "POST", "/league/partners", org).body.partner;
    call("mod", "POST", `/league/partners/${p.id}/decide`, { approve: true });
    return p.id as string;
  };
  const publish = (extra: Record<string, unknown> = {}) => {
    const o = call("studio", "POST", "/league/opportunities", { ...practice, ...extra }).body.opportunity;
    call("studio", "POST", `/league/opportunities/${o.id}/status`, { status: "open" });
    return o.id as string;
  };
  return { store, call, org, practice, approvePartner, publish, approvedOwners, tick: (ms: number) => { now += ms; } };
}

describe("league: partners", () => {
  it("is not a route for other paths; everything but the summary needs a session", () => {
    const w = world();
    expect(handleLeague({ path: "/leagues", method: "GET" } as LeagueCtx)).toBeNull();
    expect(w.call(null, "GET", "/league/summary").status).toBe(200);
    expect(w.call(null, "GET", "/league/opportunities").status).toBe(401);
    expect(w.call(null, "GET", "/league/showcase").status).toBe(401);
  });

  it("an adult applies for an organisation; a moderator checks it; only then can it publish", () => {
    const w = world();
    expect(w.call("kid", "POST", "/league/partners", w.org).body.error).toBe("ADULTS_ONLY");
    expect(w.call("studio", "POST", "/league/partners", { ...w.org, name: "" }).body.error).toBe("NAME_REQUIRED");
    expect(w.call("studio", "POST", "/league/partners", { ...w.org, site: "http://plain.example" }).body.error).toBe("BAD_LINK");
    const p = w.call("studio", "POST", "/league/partners", w.org).body.partner;
    expect(p).toMatchObject({ status: "pending", name: "Northwind Studio", site: "https://example.org/" });
    expect(w.call("studio", "POST", "/league/partners", w.org).body.error).toBe("ALREADY_A_PARTNER");
    expect(w.call("studio", "GET", "/league/me").body.partner.status).toBe("pending");

    // a pending organisation may prepare a draft, not publish it, and is not listed
    const draft = w.call("studio", "POST", "/league/opportunities", w.practice).body.opportunity;
    expect(draft.status).toBe("draft");
    expect(w.call("studio", "POST", `/league/opportunities/${draft.id}/status`, { status: "open" }).body.error).toBe("PARTNER_NOT_APPROVED");
    expect(w.call(null, "GET", "/league/summary").body.partners).toEqual([]);

    expect(w.call("ann", "GET", "/league/partners/pending").status).toBe(403);
    expect(w.call("ann", "POST", `/league/partners/${p.id}/decide`, { approve: true }).status).toBe(403);
    expect(w.call("mod", "GET", "/league/partners/pending").body.partners.map((x: any) => [x.name, x.owner])).toEqual([["Northwind Studio", "Olga Studio"]]);
    expect(w.call("mod", "POST", `/league/partners/${p.id}/decide`, { approve: true }).body.partner.status).toBe("approved");
    w.call("mod", "POST", `/league/partners/${p.id}/decide`, { approve: true });
    expect(w.approvedOwners).toEqual(["studio"]); // the role is granted once
    expect(w.call("studio", "POST", `/league/opportunities/${draft.id}/status`, { status: "open" }).body.opportunity.status).toBe("open");
    expect(w.call(null, "GET", "/league/summary").body).toMatchObject({ partners: [{ name: "Northwind Studio", city: "Kazan" }], open: { practice: 1, internship: 0, job: 0 } });
  });

  it("a rejected organisation can apply again; its name cannot be changed after the check", () => {
    const w = world();
    const p = w.call("rival", "POST", "/league/partners", w.org).body.partner;
    w.call("mod", "POST", `/league/partners/${p.id}/decide`, { approve: false, note: "No public site." });
    expect(w.call("rival", "GET", "/league/me").body.partner).toMatchObject({ status: "rejected", note: "No public site." });
    expect(w.call("rival", "POST", "/league/opportunities", w.practice).body.error).toBe("NOT_A_PARTNER");
    expect(w.call("rival", "POST", "/league/partners", { ...w.org, about: "Now with a site." }).body.partner).toMatchObject({ id: p.id, status: "pending" });
    const upd = w.call("rival", "PUT", "/league/partners/mine", { name: "Another Name", about: "New text.", city: "Perm" }).body.partner;
    expect(upd).toMatchObject({ name: "Northwind Studio", about: "New text.", city: "Perm" });
  });
});

describe("league: opportunities", () => {
  it("carry no contacts: members answer through the platform", () => {
    const w = world();
    w.approvePartner();
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, tasks: "Write to hr@example.org" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, summary: "Call 9876543210" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, requirements: "See https://example.org/form" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, kind: "gig" }).body.error).toBe("BAD_KIND");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, minAge: 12 }).body.error).toBe("BAD_MIN_AGE");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, discipline: "cooking" }).body.error).toBe("BAD_DISCIPLINE");
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, slots: 0 }).body.error).toBe("BAD_NUMBER");
    expect(w.call("ann", "POST", "/league/opportunities", w.practice).body.error).toBe("NOT_A_PARTNER");
  });

  it("a job is for adults whatever the form says", () => {
    const w = world();
    w.approvePartner();
    expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, kind: "job", minAge: 14 }).body.opportunity.minAge).toBe(18);
  });

  it("members see open ones, filtered; a draft, a closed one and one past its deadline are not shown", () => {
    const w = world();
    w.approvePartner();
    const a = w.publish(); w.tick(1000);
    const job = w.publish({ kind: "job", title: "Junior animator", discipline: "animation", format: "onsite", city: "Kazan", paid: true, pay: "from 60 000 a month" }); w.tick(1000);
    const soon = w.publish({ title: "Short jam", deadline: T0 + 2 * DAY });
    w.call("studio", "POST", "/league/opportunities", { ...w.practice, title: "Still a draft" });
    const all = w.call("ann", "GET", "/league/opportunities").body.opportunities;
    expect(all.map((o: any) => o.title)).toEqual(["Short jam", "Junior animator", "Props for a snow village"]);
    expect(all[0].partner).toEqual({ id: expect.any(String), name: "Northwind Studio", about: expect.any(String), site: "https://example.org/", city: "Kazan" });
    expect(w.call("ann", "GET", "/league/opportunities?kind=job").body.opportunities.map((o: any) => o.id)).toEqual([job]);
    expect(w.call("ann", "GET", "/league/opportunities?kind=practice,internship&discipline=3d-art").body.opportunities).toHaveLength(2);
    expect(w.call("ann", "GET", "/league/opportunities?format=onsite").body.opportunities).toHaveLength(1);
    expect(w.call("ann", "GET", "/league/opportunities?q=snow").body.opportunities.map((o: any) => o.id)).toEqual([a]);
    expect(w.call("ann", "GET", "/league/opportunities?q=northwind").body.opportunities).toHaveLength(3);
    // told up front who may apply
    const forKid = w.call("kid", "GET", "/league/opportunities").body.opportunities;
    expect(forKid.map((o: any) => [o.kind, o.canApply, o.tooYoung])).toEqual([["practice", true, false], ["job", false, true], ["practice", true, false]]);
    expect(w.call("studio", "GET", "/league/opportunities").body.opportunities.every((o: any) => o.canApply === false)).toBe(true);

    w.tick(3 * DAY);
    expect(w.call("ann", "GET", "/league/opportunities").body.opportunities.map((o: any) => o.id)).not.toContain(soon);
    w.call("studio", "POST", `/league/opportunities/${a}/status`, { status: "closed" });
    expect(w.call("ann", "GET", "/league/opportunities").body.opportunities.map((o: any) => o.id)).toEqual([job]);
    expect(w.call("ann", "GET", `/league/opportunities/${a}`).status).toBe(404);
    // a moderator may close, never open
    expect(w.call("mod", "POST", `/league/opportunities/${job}/status`, { status: "open" }).status).toBe(403);
    expect(w.call("mod", "POST", `/league/opportunities/${job}/status`, { status: "closed" }).body.opportunity.status).toBe("closed");
    expect(w.call("rival", "PUT", `/league/opportunities/${job}`, { title: "Hijacked" }).status).toBe(404);
  });
});

describe("league: applications", () => {
  it("an adult applies once, with a note; the partner answers", () => {
    const w = world();
    w.approvePartner();
    const id = w.publish({ kind: "job", title: "Junior animator" });
    expect(w.call("ann", "POST", `/league/opportunities/${id}/apply`, { note: "" }).body.error).toBe("NOTE_REQUIRED");
    expect(w.call("ann", "POST", `/league/opportunities/${id}/apply`, { note: "I animate.", portfolioUrl: "ftp://x" }).body.error).toBe("BAD_LINK");
    expect(w.call("studio", "POST", `/league/opportunities/${id}/apply`, { note: "Me!" }).body.error).toBe("OWN_OPPORTUNITY");
    const a = w.call("ann", "POST", `/league/opportunities/${id}/apply`, { note: "Two years of 2D animation. Reel attached.", portfolioUrl: "https://example.org/reel" }).body.application;
    expect(a).toMatchObject({ adult: "not_needed", status: "sent", portfolioUrl: "https://example.org/reel" });
    expect(w.call("ann", "POST", `/league/opportunities/${id}/apply`, { note: "again" }).body.error).toBe("ALREADY_APPLIED");
    expect(w.call("ann", "GET", "/league/opportunities").body.opportunities[0]).toMatchObject({ applied: "sent", canApply: false });

    expect(w.call("rival", "GET", `/league/opportunities/${id}/applications`).status).toBe(403);
    const inbox = w.call("studio", "GET", `/league/opportunities/${id}/applications`).body.applications;
    expect(inbox.map((x: any) => [x.applicant.name, x.applicant.minor])).toEqual([["Ann Adult", false]]);
    expect(w.call("studio", "GET", "/league/opportunities/mine").body.opportunities[0]).toMatchObject({ applications: 1, fresh: 1 });
    expect(w.call("rival", "POST", `/league/applications/${a.id}/decide`, { status: "accepted" }).status).toBe(404);
    expect(w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "maybe" }).body.error).toBe("BAD_STATUS");
    // to an adult the partner may say how to get in touch
    const yes = w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "accepted", reply: "Welcome. Write to hr@example.org." }).body.application;
    expect(yes).toMatchObject({ status: "accepted", reply: "Welcome. Write to hr@example.org." });
    expect(w.call("ann", "GET", "/league/applications/mine").body.applications[0]).toMatchObject({ status: "accepted", opportunity: { title: "Junior animator", partner: "Northwind Studio" } });
  });

  it("a minor's application waits for a teacher of their school, and the partner's answer carries no contacts", () => {
    const w = world();
    w.approvePartner();
    const practice = w.publish(), job = w.publish({ kind: "job", title: "Junior animator" }), sixteen = w.publish({ title: "From sixteen", minAge: 16 });
    expect(w.call("kid", "POST", `/league/opportunities/${job}/apply`, { note: "Please" }).body).toMatchObject({ error: "TOO_YOUNG", minAge: 18 });
    expect(w.call("kid", "POST", `/league/opportunities/${sixteen}/apply`, { note: "Please" }).body.error).toBe("TOO_YOUNG");
    expect(w.call("small", "POST", `/league/opportunities/${practice}/apply`, { note: "Please" }).body.error).toBe("TOO_YOUNG");
    expect(w.call("kid", "POST", `/league/opportunities/${practice}/apply`, { note: "Reach me at tima@example.org" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    const a = w.call("kid", "POST", `/league/opportunities/${practice}/apply`, { note: "I modelled a lamp in 480 triangles." }).body.application;
    expect(a.adult).toBe("waiting");

    // the partner does not see it, and cannot answer it, until a teacher confirms
    expect(w.call("studio", "GET", `/league/opportunities/${practice}/applications`).body.applications).toEqual([]);
    expect(w.call("studio", "GET", "/league/opportunities/mine").body.opportunities.find((o: any) => o.id === practice).applications).toBe(0);
    expect(w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "accepted" }).status).toBe(404);

    expect(w.call("ann", "GET", "/league/applications/to-confirm").status).toBe(403);
    expect(w.call("other", "GET", "/league/applications/to-confirm").body.applications).toEqual([]);
    expect(w.call("other", "POST", `/league/applications/${a.id}/confirm`).status).toBe(404);
    const waiting = w.call("teach", "GET", "/league/applications/to-confirm").body.applications;
    expect(waiting.map((x: any) => [x.learner, x.opportunity.title, x.opportunity.partner.name])).toEqual([["Tima Roster", "Props for a snow village", "Northwind Studio"]]);
    expect(w.call("teach", "POST", `/league/applications/${a.id}/confirm`).body.application).toMatchObject({ adult: "confirmed", confirmedBy: "teach" });
    expect(w.call("teach", "POST", `/league/applications/${a.id}/confirm`).body.error).toBe("ALREADY_DECIDED");

    expect(w.call("studio", "GET", `/league/opportunities/${practice}/applications`).body.applications.map((x: any) => [x.applicant.name, x.applicant.minor])).toEqual([["Tima Roster", true]]);
    expect(w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "accepted", reply: "Call me on 9876543210" }).body.error).toBe("CONTACT_VIA_TEACHER");
    expect(w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "accepted", reply: "Welcome aboard. Your teacher has the brief." }).body.application.status).toBe("accepted");
  });

  it("a teacher may decline; the partner never learns it existed", () => {
    const w = world();
    w.approvePartner();
    const practice = w.publish();
    const a = w.call("kid", "POST", `/league/opportunities/${practice}/apply`, { note: "I want to try." }).body.application;
    expect(w.call("teach", "POST", `/league/applications/${a.id}/confirm`, { ok: false }).body.application.adult).toBe("declined");
    expect(w.call("studio", "GET", `/league/opportunities/${practice}/applications`).body.applications).toEqual([]);
    expect(w.call("studio", "POST", `/league/applications/${a.id}/decide`, { status: "declined" }).status).toBe(404);
    expect(w.call("kid", "GET", "/league/applications/mine").body.applications[0].adult).toBe("declined");
  });
});

describe("league: showcase", () => {
  const project = { title: "Snow village diorama", summary: "A ten-prop diorama lit for dusk and dawn.", discipline: "3d-art", link: "https://example.org/diorama", team: "solo" };

  it("is opt-in and moderated: an adult's project by a league moderator", () => {
    const w = world();
    expect(w.call("ann", "POST", "/league/showcase", { ...project, title: "" }).body.error).toBe("TITLE_REQUIRED");
    expect(w.call("ann", "POST", "/league/showcase", { ...project, link: "javascript:alert(1)" }).body.error).toBe("BAD_LINK");
    expect(w.call("ann", "POST", "/league/showcase", { ...project, summary: "Hire me: ann@example.org" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    const p = w.call("ann", "POST", "/league/showcase", project).body.project;
    expect(p).toMatchObject({ status: "pending", author: { name: "Ann Adult", mine: true } });
    expect(w.call("studio", "GET", "/league/showcase").body.projects).toEqual([]);
    expect(w.call("ann", "GET", "/league/showcase/mine").body.projects).toHaveLength(1);
    // a teacher of another school cannot publish a stranger's project; the author cannot publish their own
    expect(w.call("teach", "GET", "/league/showcase/pending").body.projects).toEqual([]);
    expect(w.call("teach", "POST", `/league/showcase/${p.id}/decide`, { approve: true }).status).toBe(404);
    expect(w.call("ann", "POST", `/league/showcase/${p.id}/decide`, { approve: true }).status).toBe(404);
    expect(w.call("mod", "GET", "/league/showcase/pending").body.projects.map((x: any) => x.title)).toEqual(["Snow village diorama"]);
    expect(w.call("mod", "POST", `/league/showcase/${p.id}/decide`, { approve: true }).body.project.status).toBe("published");
    expect(w.call("mod", "POST", `/league/showcase/${p.id}/decide`, { approve: false }).body.error).toBe("ALREADY_DECIDED");
    const seen = w.call("studio", "GET", "/league/showcase").body.projects;
    expect(seen.map((x: any) => [x.title, x.author.name, x.author.mine])).toEqual([["Snow village diorama", "Ann Adult", false]]);
    // nothing on a card counts approval
    expect(Object.keys(seen[0])).not.toEqual(expect.arrayContaining(["likes", "votes", "rank", "views"]));
    expect(w.call(null, "GET", "/league/summary").body.projects).toBe(1);
  });

  it("a minor's project is published by a teacher of their school and shown by first name", () => {
    const w = world();
    const p = w.call("kid", "POST", "/league/showcase", { ...project, title: "My first lamp" }).body.project;
    expect(w.call("other", "POST", `/league/showcase/${p.id}/decide`, { approve: true }).status).toBe(404);
    expect(w.call("teach", "GET", "/league/showcase/pending").body.projects).toHaveLength(1);
    expect(w.call("teach", "POST", `/league/showcase/${p.id}/decide`, { approve: true }).body.project.status).toBe("published");
    expect(w.call("ann", "GET", "/league/showcase").body.projects[0].author.name).toBe("Tima");
  });

  it("featured first, filter by discipline, and the author can always take a project down", () => {
    const w = world();
    const ids = ["One", "Two", "Three"].map((t, i) => { w.tick(1000); const p = w.call("ann", "POST", "/league/showcase", { ...project, title: t, discipline: i === 1 ? "animation" : "3d-art" }).body.project; w.call("mod", "POST", `/league/showcase/${p.id}/decide`, { approve: true }); return p.id as string; });
    expect(w.call("teach", "POST", `/league/showcase/${ids[0]}/feature`).status).toBe(404);
    expect(w.call("mod", "POST", `/league/showcase/${ids[0]}/feature`).body.project.featured).toBe(true);
    expect(w.call("kid", "GET", "/league/showcase").body.projects.map((x: any) => x.title)).toEqual(["One", "Three", "Two"]);
    expect(w.call("kid", "GET", "/league/showcase?discipline=animation").body.projects.map((x: any) => x.title)).toEqual(["Two"]);
    expect(w.call("kid", "POST", `/league/showcase/${ids[0]}/withdraw`).status).toBe(404);
    expect(w.call("ann", "POST", `/league/showcase/${ids[0]}/withdraw`).body.project).toMatchObject({ status: "withdrawn", featured: false });
    expect(w.call("kid", "GET", "/league/showcase").body.projects.map((x: any) => x.title)).toEqual(["Three", "Two"]);
    for (let i = 0; i < 5; i++) w.call("rival", "POST", "/league/showcase", { ...project, title: `P${i}` });
    expect(w.call("rival", "POST", "/league/showcase", project).body.error).toBe("TOO_MANY_PENDING");
  });
});

describe("league: contacts as people here write them", () => {
  it("keeps Russian phone numbers and messenger handles out of an opportunity", () => {
    const w = world(); w.approvePartner();
    for (const tasks of ["Пишите: +7 912 345-67-89", "Звоните 8 (912) 345 67 89", "тг @northwind_hr", "Вопросы в телеграм", "t.me/northwind", "Наш дискорд открыт"]) {
      expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, tasks }).body.error, tasks).toBe("CONTACTS_NOT_ALLOWED");
    }
    // ordinary production words are not contacts
    for (const tasks of ["Соберите 8 пропсов за 3 недели в Blender 4.2", "Выложим сборку на itch.io после ревью", "Работаем в ВКонтакте Играх как площадке релиза"]) {
      expect(w.call("studio", "POST", "/league/opportunities", { ...w.practice, tasks }).status, tasks).toBe(201);
    }
  });
  it("lets a studio and an adult exchange a messenger contact, and never with a minor", () => {
    const w = world(); w.approvePartner(); const o = { id: w.publish() };
    const adult = w.call("ann", "POST", `/league/opportunities/${o.id}/apply`, { note: "Делаю пропсы два года, удобнее в telegram: @ann_models" });
    expect(adult.status).toBe(201);
    expect(w.call("studio", "POST", `/league/applications/${adult.body.application.id}/decide`, { status: "shortlisted", reply: "Напишите нам в тг @northwind_hr" }).status).toBe(200);
    expect(w.call("kid", "POST", `/league/opportunities/${o.id}/apply`, { note: "Мой тг @tima" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    const minor = w.call("kid", "POST", `/league/opportunities/${o.id}/apply`, { note: "Хочу попробовать настоящую задачу." }).body.application;
    w.call("teach", "POST", `/league/applications/${minor.id}/confirm`, { ok: true });
    expect(w.call("studio", "POST", `/league/applications/${minor.id}/decide`, { status: "accepted", reply: "Позвоните: +7 912 345-67-89" }).body.error).toBe("CONTACT_VIA_TEACHER");
    // harm is still harm, with or without a messenger's name next to it
    expect(w.call("studio", "POST", `/league/applications/${adult.body.application.id}/decide`, { status: "shortlisted", reply: "Это наш секрет, пиши в telegram" }).body.error).toBe("TEXT_FLAGGED");
  });
});

describe("league: storage", () => {
  it("writes each kind of document and reads them back", async () => {
    const rows: { kind: string; doc: string }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith("insert")) { rows.push({ kind: String(params[0]), doc: String(params[2]) }); return { rows: [] }; }
      return { rows };
    } };
    const st = memLeagueStore(), writer = new PgWriter(q);
    wireLeague(writer, st);
    st.putPartner({ id: "p" } as never); st.putOpportunity({ id: "o" } as never); st.putApplication({ id: "a" } as never); st.putProject({ id: "j" } as never);
    await writer.drain();
    expect(rows.map((r) => r.kind)).toEqual(["partner", "opportunity", "application", "project"]);
    const back = memLeagueStore();
    await hydrateLeague(q, back);
    expect([back.partner("p"), back.opportunity("o"), back.application("a"), back.project("j")].map((x) => x?.id)).toEqual(["p", "o", "a", "j"]);
  });
});

describe("league: showcase — teams, wishlist, demos", () => {
  const game = { title: "Lantern Keeper", summary: "A small puzzle game about keeping a lighthouse lit.", discipline: "game-design", team: "two of us", isGame: true, demoUrl: "https://example.org/lantern/index.html" };
  const live = (w: ReturnType<typeof world>, extra: Record<string, unknown> = {}) => {
    const p = w.call("ann", "POST", "/league/showcase", { ...game, ...extra }).body.project;
    w.call("mod", "POST", `/league/showcase/${p.id}/decide`, { approve: true });
    return p.id as string;
  };

  it("a project can look for people by direction; filters find it", () => {
    const w = world();
    expect(w.call("ann", "POST", "/league/showcase", { ...game, stage: "soon" }).body.error).toBe("BAD_STAGE");
    expect(w.call("ann", "POST", "/league/showcase", { ...game, stage: "looking", roles: ["dragons"] }).body.error).toBe("BAD_ROLES");
    expect(w.call("ann", "POST", "/league/showcase", { ...game, demoUrl: "http://example.org/x" }).body.error).toBe("BAD_DEMO_LINK");
    const id = live(w, { stage: "looking", roles: ["animation", "sound-design"] });
    live(w, { title: "Finished one" });
    const card = w.call("kid", "GET", "/league/showcase?stage=looking").body.projects;
    expect(card.map((x: any) => [x.title, x.stage, x.roles])).toEqual([["Lantern Keeper", "looking", ["animation", "sound-design"]]]);
    expect(w.call("kid", "GET", "/league/showcase?needs=animation").body.projects.map((x: any) => x.id)).toEqual([id]);
    expect(w.call("kid", "GET", "/league/showcase?games=1").body.projects).toHaveLength(2);
    // stage and roles change without moderation; only the author may
    expect(w.call("studio", "POST", `/league/showcase/${id}/update`, { stage: "done" }).status).toBe(404);
    expect(w.call("ann", "POST", `/league/showcase/${id}/update`, { roles: ["animation"] }).body.project.roles).toEqual(["animation"]);
  });

  it("join requests: adults straight to the author, a minor's through a teacher; no contacts to a minor", () => {
    const w = world();
    const id = live(w, { stage: "looking", roles: ["animation", "3d-art"] });
    expect(w.call("studio", "POST", `/league/showcase/${id}/join`, { discipline: "sound-design", message: "I can do sound" }).body.error).toBe("ROLE_NOT_NEEDED");
    expect(w.call("studio", "POST", `/league/showcase/${id}/join`, { discipline: "animation", message: "write me: me@example.org" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("ann", "POST", `/league/showcase/${id}/join`, { discipline: "animation", message: "me" }).body.error).toBe("ALREADY_IN");
    const adult = w.call("studio", "POST", `/league/showcase/${id}/join`, { discipline: "animation", message: "I animate characters." }).body.join;
    expect(w.call("studio", "POST", `/league/showcase/${id}/join`, { discipline: "animation", message: "again" }).body.error).toBe("ALREADY_SENT");
    const kid = w.call("kid", "POST", `/league/showcase/${id}/join`, { discipline: "3d-art", message: "I model props." }).body.join;
    expect(kid.waitingForTeacher).toBe(true);
    expect(w.call("ann", "GET", `/league/showcase/${id}/joins`).body.joins.map((j: any) => j.name)).toEqual(["Olga Studio"]);
    expect(w.call("ann", "POST", `/league/joins/${kid.id}/decide`, { accept: true }).status).toBe(404);
    expect(w.call("other", "POST", `/league/joins/${kid.id}/confirm`).status).toBe(404);
    expect(w.call("teach", "GET", "/league/joins/to-confirm").body.joins).toHaveLength(1);
    w.call("teach", "POST", `/league/joins/${kid.id}/confirm`);
    expect(w.call("ann", "GET", `/league/showcase/${id}/joins`).body.joins.map((j: any) => j.name)).toEqual(["Olga Studio", "Tima"]);
    expect(w.call("ann", "POST", `/league/joins/${kid.id}/decide`, { accept: true, reply: "Call me +7 900 000 00 00" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    expect(w.call("ann", "POST", `/league/joins/${kid.id}/decide`, { accept: true, reply: "Welcome aboard" }).body.join.status).toBe("accepted");
    expect(w.call("ann", "POST", `/league/joins/${adult.id}/decide`, { accept: false }).body.join.status).toBe("declined");
    expect(w.call("kid", "GET", "/league/joins/mine").body.joins[0]).toMatchObject({ status: "accepted", reply: "Welcome aboard" });
    expect(w.call("studio", "GET", "/league/showcase").body.projects[0].members).toEqual(["Tima"]);
  });

  it("a game can be wishlisted; only its author sees how many", () => {
    const w = world();
    const id = live(w);
    const notGame = live(w, { title: "A poster", isGame: false });
    expect(w.call("kid", "POST", `/league/showcase/${notGame}/wish`).body.error).toBe("NOT_A_GAME");
    expect(w.call("kid", "POST", `/league/showcase/${id}/wish`).body.project.wished).toBe(true);
    w.call("studio", "POST", `/league/showcase/${id}/wish`);
    w.call("studio", "POST", `/league/showcase/${id}/wish`, { on: false });
    expect(w.call("kid", "GET", "/league/wishlist").body.projects.map((x: any) => x.title)).toEqual(["Lantern Keeper"]);
    const seenByOther = w.call("kid", "GET", "/league/showcase").body.projects.find((x: any) => x.id === id);
    expect(seenByOther).not.toHaveProperty("wishes");
    expect(seenByOther.demoUrl).toBe("https://example.org/lantern/index.html");
    expect(w.call("ann", "GET", "/league/showcase/mine").body.projects.find((x: any) => x.id === id).wishes).toBe(1);
  });

  it("joins and wishes survive a restart", async () => {
    const w = world();
    const id = live(w, { stage: "looking", roles: ["animation"] });
    w.call("studio", "POST", `/league/showcase/${id}/join`, { discipline: "animation", message: "I animate." });
    w.call("kid", "POST", `/league/showcase/${id}/wish`);
    const rows: { kind: string; id: string; doc: string }[] = [];
    const writer = new PgWriter({ query: async (_sql: string, params: unknown[]) => { rows.push({ kind: String(params[0]), id: String(params[1]), doc: String(params[2]) }); return { rows: [] }; } } as unknown as Q);
    const st2 = memLeagueStore();
    wireLeague(writer, w.store);
    for (const j of w.store.joins()) w.store.putJoin(j);
    for (const x of w.store.wishes()) w.store.putWish(x);
    await writer.drain();
    await hydrateLeague({ query: async () => ({ rows: rows.map((r) => ({ kind: r.kind, doc: r.doc })) }) } as unknown as Q, st2);
    expect(st2.joins()).toHaveLength(1);
    expect(st2.wishes()).toHaveLength(1);
  });
});
