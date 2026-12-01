import { describe, expect, it } from "vitest";
import { memLeagueStore, type LeagueCtx } from "../src/league";
import { checkPreview, draftProblems, handleLudograms, packageFiles, preflight, previewFile, previewPath, PREVIEW_HEADERS } from "../src/ludograms";
import { readZipEntries, readZipEntry, writeZip } from "../src/zipfile";

const z = (files: Record<string, string>) => writeZip(Object.entries(files).map(([name, s]) => ({ name, data: Buffer.from(s) })));
const page = (body: string) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;

describe("zip", () => {
  it("writes and reads back", () => {
    const buf = z({ "a/index.html": "<p>x</p>", "a/data.json": "{}" });
    const list = readZipEntries(buf);
    expect(Array.isArray(list) && list.map((e) => e.name)).toEqual(["a/index.html", "a/data.json"]);
    expect(readZipEntry(buf, (list as any)[0], 1000)!.toString()).toBe("<p>x</p>");
    expect(readZipEntries(Buffer.from("not a zip"))).toEqual({ error: "NOT_A_ZIP" });
  });
});

describe("preflight: the journal's upload profile", () => {
  it("a clean HTML file and a clean zip in one shared folder pass", () => {
    expect(preflight("figure.html", Buffer.from(page("<canvas></canvas><script>let t=0</script>"))).ok).toBe(true);
    const r = preflight("game.zip", z({ "game/index.html": page('<script src="main.js"></script>'), "game/main.js": "img.src = GICI.assets.url('images/a.png');", "game/images/a.png": "png" }));
    expect(r).toMatchObject({ ok: true, entry: "game/index.html", root: "game/", files: 3 });
  });
  it("finds what the journal's player will not run", () => {
    const r = preflight("bad.zip", z({
      "index.html": page('<script type="module" src="m.js"></script><img src="https://cdn.example.org/x.png"><iframe></iframe>'),
      "m.js": "import x from './x.js'; new Worker('w.js'); fetch('https://api.example.org');",
      "../evil.txt": "x", "build.wasm": "x", "data.gz": "x",
    }));
    expect(r.ok).toBe(false);
    expect(new Set(r.errors.map((e) => e.code))).toEqual(new Set(["ES_MODULE", "EXTERNAL_RESOURCE", "IFRAME", "WORKER", "EXTERNAL_FETCH", "BAD_PATH", "BANNED_FILE"]));
  });
  it("needs exactly one index.html at the top; warns about storage, srcset and bare asset paths", () => {
    expect(preflight("x.zip", z({ "a/page.html": "x" })).errors.map((e) => e.code)).toContain("NO_INDEX");
    expect(preflight("x.zip", z({ "a/index.html": "x", "b/index.html": "x" })).errors.map((e) => e.code)).toContain("NO_INDEX");
    const w = preflight("w.zip", z({ "index.html": page('<img srcset="a.png 2x">'), "g.js": "localStorage.x=1; img.src = 'images/a.png';" }));
    expect(w.ok).toBe(true);
    expect(w.warnings.map((x) => x.code).sort()).toEqual(["ASSETS_URL", "SRCSET", "STORAGE"]);
  });
  it("refuses other file types and oversized files", () => {
    expect(preflight("game.exe", Buffer.from("x")).errors[0]!.code).toBe("TYPE");
    expect(preflight("big.html", Buffer.alloc(8 * 1024 * 1024 + 1, 97)).errors.map((e) => e.code)).toContain("TOO_LARGE");
  });
});

describe("preview", () => {
  it("signed paths expire; files resolve under the module root; the journal's GICI shim is there", () => {
    const p = previewPath("d1", 2, 1000);
    const [, , , , exp, sig] = p.split("/");
    expect(checkPreview("d1", 2, Number(exp), sig!, 1000)).toBe(true);
    expect(checkPreview("d1", 3, Number(exp), sig!, 1000)).toBe(false);
    expect(checkPreview("d1", 2, Number(exp), sig!, Number(exp) + 1)).toBe(false);
    const buf = z({ "g/index.html": page("hi"), "g/a.js": "1" });
    const check = preflight("g.zip", buf);
    expect(previewFile("g.zip", buf, check, "")!.data.toString()).toContain("window.GICI");
    expect(previewFile("g.zip", buf, check, "a.js")!.type).toContain("javascript");
    expect(previewFile("g.zip", buf, check, "../g/a.js")).toBeNull();
    expect(PREVIEW_HEADERS["content-security-policy"]).toMatch(/^sandbox allow-scripts allow-pointer-lock;/);
    expect(PREVIEW_HEADERS["content-security-policy"]).not.toContain("allow-same-origin");
  });
});

function world() {
  const store = memLeagueStore();
  const people: Record<string, { name: string; age: number | null; minor: boolean }> = {
    ann: { name: "Ann Adult", age: 22, minor: false }, kid: { name: "Tima Roster", age: 15, minor: true },
    teach: { name: "Teacher", age: 41, minor: false }, other: { name: "Other Teacher", age: 40, minor: false }, mod: { name: "Moderator", age: 30, minor: false },
  };
  const call = (who: string | null, method: string, path: string, body: Record<string, unknown> = {}) => {
    const ctx: LeagueCtx = { method, path, query: new URLSearchParams(), body, user: who ? { id: who } : undefined, store,
      person: (id) => people[id], isModerator: (id) => id === "mod", isTeacher: (id) => id === "teach" || id === "other",
      isTeacherOf: (t, l) => t === "teach" && l === "kid", onPartnerApproved: () => {}, now: 1000 };
    const r = handleLudograms(ctx)!;
    return { status: r.status, body: r.body as any };
  };
  return { store, call };
}
const meta = {
  title: "Coyote time: 0, 80 и 150 мс", article: "Ощущение прыжка в платформерах",
  summary: "Модуль позволяет сравнить три значения coyote time на одном и том же уровне.",
  claim: "Игроки чаще успевают прыгнуть с края при 80 мс.", instructions: "Пройдите уровень трижды, по разу для каждого значения.",
  expectedResult: "При 0 мс больше падений с края.", seed: "level=1", license: "CC BY 4.0", durationMinutes: 5,
};

describe("ludogram drafts", () => {
  it("owner only; reviewers by lenses; a moderator sees requested drafts", () => {
    const w = world();
    expect(w.call(null, "GET", "/league/ludograms").status).toBe(401);
    expect(w.call("ann", "POST", "/league/ludograms", { title: "x" }).body.error).toBe("TITLE_REQUIRED");
    expect(w.call("ann", "POST", "/league/ludograms", { ...meta, summary: "Пишите: ann@example.org" }).body.error).toBe("CONTACTS_NOT_ALLOWED");
    const d = w.call("ann", "POST", "/league/ludograms", meta).body.draft;
    expect(d.problems).toEqual(["Загрузите игровой модуль"]);
    expect(w.call("other", "GET", `/league/ludograms/${d.id}`).status).toBe(404);
    expect(w.call("mod", "GET", "/league/ludograms/to-review").body.drafts).toEqual([]);
    w.call("ann", "POST", `/league/ludograms/${d.id}/review-request`);
    expect(w.call("mod", "GET", "/league/ludograms/to-review").body.drafts.map((x: any) => x.id)).toEqual([d.id]);
    expect(w.call("mod", "POST", `/league/ludograms/${d.id}/review`, { lenses: {} }).body.error).toBe("REVIEW_EMPTY");
    const r = w.call("mod", "POST", `/league/ludograms/${d.id}/review`, { lenses: { claim: "Тезис проверяем.", ethics: "Данные не собираются — хорошо." } }).body.draft;
    expect(r.reviews[0]).toMatchObject({ by: "Moderator", lenses: { claim: "Тезис проверяем." } });
    expect(w.call("ann", "POST", `/league/ludograms/${d.id}/review`, { lenses: { claim: "сам себе" } }).status).toBe(403);
  });

  it("a minor needs a supervisor and a teacher's confirmation of the parent's consent", () => {
    const w = world();
    const d = w.call("kid", "POST", "/league/ludograms", meta).body.draft;
    expect(d.problems).toContain("Научный руководитель: обязателен для участника младше 18 лет");
    w.call("kid", "PUT", `/league/ludograms/${d.id}`, { supervisor: "Мария Сергеевна Иванова" });
    w.call("kid", "POST", `/league/ludograms/${d.id}/review-request`);
    expect(w.call("teach", "GET", "/league/ludograms/to-review").body.drafts[0]).toMatchObject({ mayConfirm: true, owner: "Tima" });
    expect(w.call("other", "POST", `/league/ludograms/${d.id}/confirm`, { parentConsent: true }).status).toBe(404);
    expect(w.call("teach", "POST", `/league/ludograms/${d.id}/confirm`, {}).body.error).toBe("PARENT_CONSENT_REQUIRED");
    const ok = w.call("teach", "POST", `/league/ludograms/${d.id}/confirm`, { parentConsent: true }).body.draft;
    expect(ok.minorConfirm).toEqual({ status: "confirmed", supervisor: "Мария Сергеевна Иванова" });
    // another supervisor needs another confirmation
    const again = w.call("kid", "PUT", `/league/ludograms/${d.id}`, { supervisor: "Пётр Петрович Петров" }).body.draft;
    expect(again.minorConfirm.status).toBe("not_needed");
    expect(draftProblems(w.store.ludogram(d.id)!, true)).toContain("Учитель школы должен подтвердить научного руководителя и согласие родителя");
  });

  it("is marked as sent only when ready, with the journal's number", () => {
    const w = world();
    const d = w.call("ann", "POST", "/league/ludograms", meta).body.draft;
    expect(w.call("ann", "POST", `/league/ludograms/${d.id}/sent`, { number: "GICI-1A2B3C4D" }).body.error).toBe("NOT_READY");
    const stored = w.store.ludogram(d.id)!;
    const buf = Buffer.from(page("<canvas></canvas>"));
    w.store.putLudogram({ ...stored, files: [{ rev: 1, name: "f.html", bytes: buf.length, sha256: "a".repeat(64), file: "ludo-x.html", check: preflight("f.html", buf), at: 1 }] });
    expect(w.call("ann", "POST", `/league/ludograms/${d.id}/sent`, { number: "письмо" }).body.error).toBe("BAD_JOURNAL_NUMBER");
    expect(w.call("ann", "POST", `/league/ludograms/${d.id}/sent`, { number: "gici-1a2b3c4d" }).body.draft.journal).toEqual({ number: "GICI-1A2B3C4D", at: 1000 });
    const pkg = packageFiles(w.store.ludogram(d.id)!, { name: "f.html", data: buf }, "Ann Adult");
    expect(pkg.map((f) => f.name)).toEqual(["module/f.html", "metadata.json", "README.txt"]);
    const md = JSON.parse(pkg[1]!.data.toString());
    expect(Object.keys(md).sort()).toEqual(["changelog", "claim", "compatibility", "devices", "durationMinutes", "expectedResult", "instructions", "license", "seed", "sourceUrl", "summary", "title"]);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
describe("the lab's own templates", () => {
  for (const f of ["blank.html", "coyote-time.html"]) it(`${f} passes the journal's profile without warnings`, () => {
    const r = preflight(f, readFileSync(join(__dirname, "../../../apps/classroom/public/ludograms", f)));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});
