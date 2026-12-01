import { describe, expect, it } from "vitest";
import { CRITIQUE_XP_PER_DAY, handleStudio, memStudioStore, safeLink, STUDIO_XP, type StudioCtx } from "../src/studio";
import { warmupBrief } from "../src/disciplines";

const T0 = Date.UTC(2026, 10, 18, 9);
const COURSE = { id: "c1", title: "3D basics", ownerUserId: "teacher", curriculumTags: { subject: "3d-art" } };
const OTHER = { id: "c2", title: "Maths", ownerUserId: "teacher", curriculumTags: { subject: "math" } };

function world(opts: { peerText?: boolean } = {}) {
  const store = memStudioStore();
  const xp: { userId: string; kind: string; ref: string }[] = [];
  const enrolled = new Set(["ann", "bob", "cy", "dee", "eve"]);
  let now = T0;
  const call = (userId: string | null, method: string, path: string, body: Record<string, unknown> = {}) => {
    const [p, q = ""] = path.split("?");
    const ctx: StudioCtx = {
      method, path: p!, query: new URLSearchParams(q), body, user: userId ? { id: userId } : undefined, store,
      course: (id) => [COURSE, OTHER].find((c) => c.id === id),
      defaultCourse: () => "c1",
      isEnrolled: (u, c) => c === "c1" && enrolled.has(u),
      isCourseTeacher: (u, c) => u === "teacher" && (c === "c1" || c === "c2"),
      nameOf: (id) => id.toUpperCase(),
      peerText: () => opts.peerText ?? false,
      earn: (userId2, kind, ref) => { xp.push({ userId: userId2, kind, ref }); },
      now,
    };
    const r = handleStudio(ctx)!;
    return { status: r.status, body: r.body as any };
  };
  const brief = () => warmupBrief("3d-art", now);
  const share = (who: string, extra: Record<string, unknown> = {}) =>
    call(who, "POST", "/studio/works", { courseId: "c1", briefId: brief().id, title: `${who}'s lamp`, text: "A street lamp in 480 triangles.", processNote: "Blocked out first, then cut loops.", ...extra });
  const lenses = { form: 3, craft: 2, surface: 3, presentation: 4 };
  const crit = (who: string, workId: string, extra: Record<string, unknown> = {}) =>
    call(who, "POST", `/studio/works/${workId}/critiques`, { lenses, strongest: "presentation", focus: "craft", ...extra });
  return { store, xp, call, share, crit, brief, tick: (ms: number) => { now += ms; }, xpOf: (u: string) => xp.filter((e) => e.userId === u).map((e) => e.kind) };
}

describe("studio: sharing work", () => {
  it("is not a route for other paths, and needs a signed-in user", () => {
    const w = world();
    expect(handleStudio({ path: "/studios", method: "GET" } as StudioCtx)).toBeNull();
    expect(w.call(null, "GET", "/studio").status).toBe(401);
  });

  it("the home shows today's warm-up and the weekly jam of the course's discipline", () => {
    const w = world();
    const r = w.call("ann", "GET", "/studio");
    expect(r.status).toBe(200);
    expect(r.body.discipline.id).toBe("3d-art");
    expect(r.body.briefs.map((b: any) => b.kind)).toEqual(["warmup", "jam"]);
    expect(r.body.briefs[0].mine).toBeNull();
    expect(r.body.critiqueXpLeftToday).toBe(CRITIQUE_XP_PER_DAY);
    expect(r.body.milestones.every((m: any) => !m.done)).toBe(true);
  });

  it("a course without a creative discipline has no studio; a stranger cannot look into a class", () => {
    const w = world();
    expect(w.call("teacher", "GET", "/studio?courseId=c2").body.discipline).toBeNull();
    expect(w.call("zed", "GET", "/studio?courseId=c1").status).toBe(403);
    expect(w.call("ann", "POST", "/studio/works", { courseId: "c2", briefId: w.brief().id, title: "x", text: "y", processNote: "z" }).body.error).toBe("NO_STUDIO_FOR_COURSE");
  });

  it("sharing needs a title, the work and a process note; it pays once per brief", () => {
    const w = world();
    expect(w.share("ann", { title: "" }).body.error).toBe("TITLE_REQUIRED");
    expect(w.share("ann", { text: "" }).body.error).toBe("WORK_REQUIRED");
    expect(w.share("ann", { processNote: " " }).body.error).toBe("PROCESS_NOTE_REQUIRED");
    expect(w.share("ann", { link: "http://plain.example/x" }).body.error).toBe("BAD_LINK");
    const ok = w.share("ann", { link: "https://example.org/lamp.glb" });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ xp: STUDIO_XP.work_shared, held: false, work: { version: 1, mine: true, canRevise: false, link: "https://example.org/lamp.glb" } });
    expect(w.share("ann").body.error).toBe("ALREADY_SHARED");
    expect(w.xpOf("ann")).toEqual(["work_shared"]);
    expect(w.share("zed").body.error).toBe("NOT_ENROLLED");
  });

  it("yesterday's brief is closed; today's is a new one", () => {
    const w = world();
    const old = w.brief().id;
    w.tick(86_400_000);
    expect(w.call("ann", "POST", "/studio/works", { courseId: "c1", briefId: old, title: "late", text: "t", processNote: "n" }).body.error).toBe("BRIEF_CLOSED");
    expect(w.share("ann").status).toBe(201);
  });

  it("links: https only, no credentials, no scripts", () => {
    expect(safeLink("https://example.org/a b")).toBe("https://example.org/a%20b");
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("data:text/html,x")).toBeNull();
    expect(safeLink("https://user:pw@example.org/")).toBeNull();
    expect(safeLink("")).toBeNull();
    expect(safeLink(42)).toBeNull();
  });
});

describe("studio: critique", () => {
  it("a classmate critiques through the lenses; nobody critiques their own work or the same work twice", () => {
    const w = world();
    const work = w.share("ann").body.work;
    expect(w.crit("ann", work.id).body.error).toBe("OWN_WORK");
    expect(w.crit("zed", work.id).body.error).toBe("NO_WORK");
    expect(w.crit("bob", work.id, { lenses: { form: 3 } }).body).toMatchObject({ error: "LENS_REQUIRED", lens: "craft" });
    expect(w.crit("bob", work.id, { lenses: { form: 5, craft: 1, surface: 1, presentation: 1 } }).body.error).toBe("LENS_REQUIRED");
    expect(w.crit("bob", work.id, { focus: "presentation" }).body.error).toBe("STRONGEST_IS_FOCUS");
    expect(w.crit("bob", work.id, { strongest: "vibes" }).body.error).toBe("STRONGEST_AND_FOCUS_REQUIRED");
    const ok = w.crit("bob", work.id);
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ xp: STUDIO_XP.critique_given, critique: { kind: "peer", strongest: "presentation", focus: "craft", mine: true } });
    expect(w.crit("bob", work.id).body.error).toBe("ALREADY_CRITIQUED");
    expect(w.crit("teacher", work.id).body.critique.kind).toBe("teacher");
  });

  it("where classmates may not write to each other, a critique is lenses only; the teacher may always write", () => {
    const w = world({ peerText: false });
    const work = w.share("ann").body.work;
    expect(w.crit("bob", work.id, { like: "Nice silhouette" }).body.error).toBe("TEXT_NOT_ALLOWED");
    expect(w.crit("bob", work.id).status).toBe(201);
    expect(w.crit("teacher", work.id, { wish: "I wish the base were wider." }).status).toBe(201);
    expect(w.call("bob", "GET", "/studio").body.peerText).toBe(false);
  });

  it("written critique is filtered: insults, links and personal details are refused", () => {
    const w = world({ peerText: true });
    const work = w.share("ann").body.work;
    expect(w.crit("bob", work.id, { like: "this is stupid" }).body).toMatchObject({ error: "TEXT_FLAGGED", flags: ["bullying"] });
    expect(w.crit("bob", work.id, { whatIf: "see https://example.org" }).body.flags).toEqual(["link"]);
    expect(w.crit("bob", work.id, { wish: "call me 9876543210" }).body.flags).toEqual(["pii"]);
    expect(w.store.critiques()).toHaveLength(0);
    const ok = w.crit("bob", work.id, { like: "The silhouette reads at once.", wish: "I wish the glass looked thinner.", whatIf: "What if the post leaned a little?" });
    expect(ok.body.critique).toMatchObject({ like: "The silhouette reads at once.", whatIf: "What if the post leaned a little?" });
  });

  it("critique XP stops after the daily cap and returns the next day", () => {
    const w = world();
    const ids = ["ann", "bob", "cy", "dee"].map((u) => w.share(u).body.work.id as string);
    const paid = ids.map((id) => w.crit("eve", id).body.xp);
    expect(paid).toEqual([15, 15, 15, 0]);
    expect(w.xpOf("eve")).toEqual(["critique_given", "critique_given", "critique_given"]);
    expect(w.call("eve", "GET", "/studio").body.critiqueXpLeftToday).toBe(0);
    w.tick(86_400_000);
    expect(w.call("eve", "GET", "/studio").body.critiqueXpLeftToday).toBe(CRITIQUE_XP_PER_DAY);
  });

  it("the author reads every critique and a summary; a classmate reads only their own", () => {
    const w = world();
    const work = w.share("ann").body.work;
    w.crit("bob", work.id);
    w.crit("cy", work.id, { lenses: { form: 4, craft: 4, surface: 1, presentation: 4 }, strongest: "form", focus: "surface" });
    const mine = w.call("ann", "GET", `/studio/works/${work.id}`).body;
    expect(mine.critiques).toHaveLength(2);
    expect(mine.summary).toMatchObject({ count: 2, strongest: "form", focus: "craft" });
    expect(mine.summary.lenses.find((l: any) => l.id === "craft").avg).toBe(3);
    const bobs = w.call("bob", "GET", `/studio/works/${work.id}`).body;
    expect(bobs.critiques.map((c: any) => c.reviewer.id)).toEqual(["bob"]);
    expect(bobs.summary).toBeUndefined();
    expect(w.call("teacher", "GET", `/studio/works/${work.id}`).body.critiques).toHaveLength(2);
    expect(w.call("zed", "GET", `/studio/works/${work.id}`).status).toBe(404);
  });

  it("'this helped' pays the reviewer once, and only the author can say it", () => {
    const w = world();
    const work = w.share("ann").body.work;
    const c = w.crit("bob", work.id).body.critique;
    expect(w.call("cy", "POST", `/studio/critiques/${c.id}/helpful`).status).toBe(404);
    expect(w.call("bob", "POST", `/studio/critiques/${c.id}/helpful`).status).toBe(404);
    expect(w.call("ann", "POST", `/studio/critiques/${c.id}/helpful`).body.critique.helpful).toBe(true);
    w.call("ann", "POST", `/studio/critiques/${c.id}/helpful`);
    expect(w.xpOf("bob")).toEqual(["critique_given", "critique_helpful"]);
  });
});

describe("studio: revising", () => {
  it("a second version needs a critique first and a note on what changed; only two revisions pay", () => {
    const w = world();
    const v1 = w.share("ann").body.work;
    const revise = (of: string, extra: Record<string, unknown> = {}) =>
      w.call("ann", "POST", "/studio/works", { reviseOf: of, title: "Lamp", text: "Cleaner loops.", processNote: "Reworked the base.", changeNote: "Widened the base as suggested.", ...extra });
    expect(revise(v1.id).body.error).toBe("NEEDS_CRITIQUE_FIRST");
    w.crit("bob", v1.id);
    expect(w.call("ann", "GET", "/studio").body.myWorks[0].canRevise).toBe(true);
    expect(revise(v1.id, { changeNote: "" }).body.error).toBe("CHANGE_NOTE_REQUIRED");
    expect(w.call("bob", "POST", "/studio/works", { reviseOf: v1.id, title: "x", text: "y", processNote: "z", changeNote: "c" }).status).toBe(404);
    const v2 = revise(v1.id);
    expect(v2.body).toMatchObject({ xp: STUDIO_XP.work_revised, work: { version: 2, rootId: v1.id, canRevise: false } });
    expect(revise(v1.id).body.error).toBe("NOT_LATEST_VERSION");
    // the class sees the latest version only, and bob can look at it again
    const home = w.call("bob", "GET", "/studio").body;
    expect(home.showcase.map((x: any) => x.version)).toEqual([2]);
    expect(home.critQueue.map((x: any) => x.id)).toEqual([v2.body.work.id]);
    w.crit("bob", v2.body.work.id);
    const v3 = revise(v2.body.work.id);
    w.crit("bob", v3.body.work.id);
    const v4 = revise(v3.body.work.id);
    expect([v3.body.xp, v4.body.xp]).toEqual([STUDIO_XP.work_revised, 0]);
    expect(w.xpOf("ann")).toEqual(["work_shared", "work_revised", "work_revised"]);
    expect(w.call("ann", "GET", `/studio/works/${v4.body.work.id}`).body.versions.map((v: any) => v.version)).toEqual([1, 2, 3, 4]);
    const stats = w.call("ann", "GET", "/studio").body;
    expect(stats.stats).toMatchObject({ works: 1, revisions: 3, critiquesReceived: 3 });
    expect(stats.milestones.filter((m: any) => m.done).map((m: any) => m.id)).toEqual(["first-share", "second-draft"]);
  });
});

describe("studio: the class wall and moderation", () => {
  it("the crit queue puts the work with the fewest critiques first and never shows your own", () => {
    const w = world();
    const a = w.share("ann").body.work.id; w.tick(1000);
    const b = w.share("bob").body.work.id; w.tick(1000);
    const c = w.share("cy").body.work.id;
    w.crit("dee", a); w.crit("eve", a); w.crit("eve", b);
    expect(w.call("dee", "GET", "/studio").body.critQueue.map((x: any) => x.id)).toEqual([c, b]);
    expect(w.call("cy", "GET", "/studio").body.critQueue.map((x: any) => x.id)).toEqual([b, a]);
    // no counts of approval anywhere on a card
    expect(Object.keys(w.call("cy", "GET", "/studio").body.showcase[0])).not.toEqual(expect.arrayContaining(["likes", "score", "rank"]));
  });

  it("a flagged work waits for the teacher and is shown to nobody else until approved", () => {
    const w = world();
    const held = w.share("ann", { text: "My number is 9876543210, message me." });
    expect(held.body).toMatchObject({ held: true, work: { held: true, flags: expect.arrayContaining(["pii"]) } });
    const id = held.body.work.id;
    expect(w.call("bob", "GET", "/studio").body.showcase).toHaveLength(0);
    expect(w.call("bob", "GET", `/studio/works/${id}`).status).toBe(404);
    expect(w.crit("bob", id).status).toBe(404);
    expect(w.call("teacher", "GET", "/studio").body.held.map((x: any) => x.id)).toEqual([id]);
    expect(w.call("bob", "POST", `/studio/works/${id}/approve`).status).toBe(404);
    expect(w.call("ann", "POST", `/studio/works/${id}/approve`).status).toBe(403);
    expect(w.call("teacher", "POST", `/studio/works/${id}/approve`).body.work.held).toBe(false);
    expect(w.call("bob", "GET", "/studio").body.showcase).toHaveLength(1);
  });

  it("the author can withdraw a work; only the teacher restores or spotlights one", () => {
    const w = world();
    const a = w.share("ann").body.work.id; w.tick(1000);
    const b = w.share("bob").body.work.id;
    expect(w.call("cy", "POST", `/studio/works/${a}/spotlight`).status).toBe(403);
    expect(w.call("teacher", "POST", `/studio/works/${a}/spotlight`).body.work.spotlight).toBe(true);
    expect(w.call("cy", "GET", "/studio").body.showcase.map((x: any) => x.id)).toEqual([a, b]);
    expect(w.call("bob", "POST", `/studio/works/${a}/hide`).status).toBe(403);
    expect(w.call("ann", "POST", `/studio/works/${a}/hide`).body.work).toMatchObject({ hidden: true, spotlight: false });
    expect(w.call("cy", "GET", "/studio").body.showcase.map((x: any) => x.id)).toEqual([b]);
    expect(w.call("ann", "POST", `/studio/works/${a}/hide`, { hidden: false }).status).toBe(403);
    expect(w.call("teacher", "POST", `/studio/works/${a}/hide`, { hidden: false }).body.work.hidden).toBe(false);
  });
});

describe("studio: the author leads", () => {
  it("the author names the lens they want eyes on and rates their own work first; critics do not see that rating", () => {
    const w = world();
    expect(w.share("ann", { askLens: "vibes" }).body.error).toBe("BAD_ASK_LENS");
    expect(w.share("ann", { self: { form: 4 } }).body).toMatchObject({ error: "SELF_LENS_REQUIRED", lens: "craft" });
    expect(w.share("ann", { askText: "Is the base too thin?" }).body.error).toBe("TEXT_NOT_ALLOWED");
    const work = w.share("ann", { askLens: "craft", self: { form: 4, craft: 4, surface: 2, presentation: 3 } }).body.work;
    expect(work).toMatchObject({ askLens: "craft", self: { craft: 4 } });
    const seenByBob = w.call("bob", "GET", "/studio").body.critQueue[0];
    expect(seenByBob.askLens).toBe("craft");
    expect(seenByBob.self).toBeUndefined();
    w.crit("bob", work.id); // craft: 2
    const sum = w.call("ann", "GET", `/studio/works/${work.id}`).body.summary;
    expect(sum.lenses.find((l: any) => l.id === "craft")).toMatchObject({ self: 4, avg: 2 });
    expect(w.call("teacher", "GET", `/studio/works/${work.id}`).body.work.self).toMatchObject({ form: 4 });
  });

  it("where writing is allowed the author may ask a question of their own, and it is filtered", () => {
    const w = world({ peerText: true });
    expect(w.share("ann", { askText: "you idiot, look at this" }).body.error).toBe("TEXT_FLAGGED");
    expect(w.share("ann", { askText: "Does the glass read as glass?" }).body.work.askText).toBe("Does the glass read as glass?");
  });

  it("a learner who critiques others moves up the class queue", () => {
    const w = world();
    const a = w.share("ann").body.work.id; w.tick(1000);
    const b = w.share("bob").body.work.id; w.tick(1000);
    const c = w.share("cy").body.work.id;
    // nobody has a critique yet: cy has given one, so cy's work comes first for dee
    w.crit("cy", a);
    expect(w.call("dee", "GET", "/studio").body.critQueue.map((x: any) => x.id)).toEqual([c, b, a]);
  });
});

describe("studio: sketchbook", () => {
  it("free play needs no brief and earns no XP, a few pages a day", () => {
    const w = world();
    const page = () => w.call("ann", "POST", "/studio/works", { courseId: "c1", briefId: "free", title: "Doodle", text: "A teapot with legs.", processNote: "Just for fun." });
    const one = page();
    expect(one.status).toBe(201);
    expect(one.body).toMatchObject({ xp: 0, work: { brief: { kind: "free", title: "Личный блокнот" } } });
    expect(page().status).toBe(201);
    expect(page().status).toBe(201);
    expect(page().body.error).toBe("SKETCHBOOK_FULL_TODAY");
    expect(w.xpOf("ann")).toEqual([]);
    expect(w.call("ann", "GET", "/studio").body.sketchbookLeftToday).toBe(0);
    // it can still be critiqued and revised — still without XP for the author
    w.crit("bob", one.body.work.id);
    const v2 = w.call("ann", "POST", "/studio/works", { reviseOf: one.body.work.id, title: "Doodle", text: "Now with a hat.", processNote: "Fun again.", changeNote: "Added a hat." });
    expect(v2.body).toMatchObject({ xp: 0, work: { version: 2 } });
    expect(w.xpOf("ann")).toEqual([]);
    w.tick(86_400_000);
    expect(page().status).toBe(201);
  });
});

describe("studio: the teacher's own brief", () => {
  const brief = { courseId: "c1", title: "A lamp with a history", prompt: "Model a street lamp that has been repaired at least once.", twist: "One part is clearly newer", days: 3 };

  it("only the course's teacher sets one; it needs a title, a task and a sensible length", () => {
    const w = world();
    expect(w.call("ann", "POST", "/studio/briefs", brief).status).toBe(403);
    expect(w.call("teacher", "POST", "/studio/briefs", { ...brief, courseId: "nope" }).status).toBe(403);
    expect(w.call("teacher", "POST", "/studio/briefs", { ...brief, courseId: "c2" }).body.error).toBe("NO_STUDIO_FOR_COURSE");
    expect(w.call("teacher", "POST", "/studio/briefs", { ...brief, title: " " }).body.error).toBe("TITLE_REQUIRED");
    expect(w.call("teacher", "POST", "/studio/briefs", { ...brief, prompt: "" }).body.error).toBe("PROMPT_REQUIRED");
    for (const days of [0, 31, 2.5, "soon"]) expect(w.call("teacher", "POST", "/studio/briefs", { ...brief, days }).body.error).toBe("BAD_DAYS");
    const made = w.call("teacher", "POST", "/studio/briefs", brief);
    expect(made.status).toBe(201);
    expect(made.body.brief).toMatchObject({ title: "A lamp with a history", twist: "One part is clearly newer", constraint: null, closedAt: null });
    expect(made.body.brief.closesAt - made.body.brief.createdAt).toBe(3 * 86_400_000);
    // seven days when no length is given
    const def = w.call("teacher", "POST", "/studio/briefs", { ...brief, days: undefined }).body.brief;
    expect(def.closesAt - def.createdAt).toBe(7 * 86_400_000);
    // a third is the last one
    expect(w.call("teacher", "POST", "/studio/briefs", brief).status).toBe(201);
    expect(w.call("teacher", "POST", "/studio/briefs", brief).body.error).toBe("TOO_MANY_OPEN_BRIEFS");
  });

  it("learners see it above the generated briefs and answer it once; it pays like any brief", () => {
    const w = world();
    const b = w.call("teacher", "POST", "/studio/briefs", brief).body.brief;
    const home = w.call("ann", "GET", "/studio").body;
    expect(home.briefs.map((x: any) => x.kind)).toEqual(["class", "warmup", "jam"]);
    expect(home.briefs[0]).toMatchObject({ id: `class:${b.id}`, title: "A lamp with a history", closesAt: b.closesAt, mine: null });
    expect(home.briefs[0].lenses).toHaveLength(4);
    const share = () => w.call("ann", "POST", "/studio/works", { courseId: "c1", briefId: `class:${b.id}`, title: "Lamp", text: "480 triangles.", processNote: "Blocked out first." });
    const first = share();
    expect(first.body).toMatchObject({ xp: STUDIO_XP.work_shared, work: { brief: { kind: "class", title: "A lamp with a history" } } });
    expect(share().body.error).toBe("ALREADY_SHARED");
    expect(w.call("ann", "GET", "/studio").body.briefs[0].mine.id).toBe(first.body.work.id);
    // the generated warm-up is still open to the same learner
    expect(w.share("ann").status).toBe(201);
    expect(w.call("ann", "POST", "/studio/works", { courseId: "c1", briefId: "class:nope", title: "x", text: "y", processNote: "z" }).body.error).toBe("BRIEF_CLOSED");
  });

  it("it closes on its date or by hand; shared work stays and can still be critiqued and revised", () => {
    const w = world();
    const b = w.call("teacher", "POST", "/studio/briefs", brief).body.brief;
    const work = w.call("ann", "POST", "/studio/works", { courseId: "c1", briefId: `class:${b.id}`, title: "Lamp", text: "t", processNote: "n" }).body.work;
    expect(w.call("ann", "POST", `/studio/briefs/${b.id}/close`).status).toBe(404);
    expect(w.call("teacher", "POST", `/studio/briefs/${b.id}/close`).body.brief.closedAt).toBeGreaterThan(0);
    expect(w.call("bob", "GET", "/studio").body.briefs.map((x: any) => x.kind)).toEqual(["warmup", "jam"]);
    expect(w.call("bob", "POST", "/studio/works", { courseId: "c1", briefId: `class:${b.id}`, title: "Late", text: "t", processNote: "n" }).body.error).toBe("BRIEF_CLOSED");
    expect(w.crit("bob", work.id).status).toBe(201);
    expect(w.call("ann", "POST", "/studio/works", { reviseOf: work.id, title: "Lamp", text: "t2", processNote: "n", changeNote: "thinner glass" }).body.work.version).toBe(2);

    const timed = w.call("teacher", "POST", "/studio/briefs", { ...brief, days: 1 }).body.brief;
    w.tick(86_400_000 + 1);
    expect(w.call("cy", "GET", "/studio").body.briefs.some((x: any) => x.kind === "class")).toBe(false);
    expect(w.call("cy", "POST", "/studio/works", { courseId: "c1", briefId: `class:${timed.id}`, title: "x", text: "t", processNote: "n" }).body.error).toBe("BRIEF_CLOSED");
    // a slot is free again
    expect(w.call("teacher", "POST", "/studio/briefs", brief).status).toBe(201);
  });
});
