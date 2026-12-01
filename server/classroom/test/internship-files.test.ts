import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { checkFile, cleanFileName, sniffFamily } from "../src/internship-files";

const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from("hello pdf body")]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(60, 7)]);

describe("file sniffing", () => {
  it("knows the allowed families by content", () => {
    expect(sniffFamily(PDF)).toBe("pdf"); expect(sniffFamily(PNG)).toBe("png"); expect(sniffFamily(ZIP)).toBe("zip");
    expect(sniffFamily(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe("jpeg");
    expect(sniffFamily(Buffer.from("name,score\nAnna,5\n"))).toBe("text");
  });
  it("refuses HTML, SVG, scripts-as-text, executables and random binary", () => {
    expect(sniffFamily(Buffer.from("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(sniffFamily(Buffer.from("<html><body>x</body></html>"))).toBeNull();
    expect(sniffFamily(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffFamily(Buffer.from('<?xml version="1.0"?><svg/>'))).toBeNull();
    expect(sniffFamily(Buffer.from("MZ\u0090\u0000\u0003\u0000\u0000\u0000"))).toBeNull();
    expect(sniffFamily(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0]))).toBeNull();
    expect(sniffFamily(Buffer.from([0xc3, 0x28, 0xa0, 0xa1]))).toBeNull(); // invalid UTF-8
  });
  it("needs the extension AND the content to agree", () => {
    expect(checkFile("report.pdf", PDF, PDF.length)).toMatchObject({ ok: true, family: "pdf" });
    expect(checkFile("slides.pptx", ZIP, ZIP.length)).toMatchObject({ ok: true, family: "zip" });
    expect(checkFile("photo.png", PDF, PDF.length)).toEqual({ ok: false, error: "TYPE_MISMATCH" });
    expect(checkFile("run.exe", PDF, PDF.length)).toEqual({ ok: false, error: "TYPE_NOT_ALLOWED" });
    expect(checkFile("page.html", Buffer.from("<html>"), 6)).toEqual({ ok: false, error: "TYPE_NOT_ALLOWED" });
    expect(checkFile("noext", PDF, PDF.length)).toEqual({ ok: false, error: "TYPE_NOT_ALLOWED" });
    expect(checkFile("empty.txt", Buffer.alloc(0), 0)).toEqual({ ok: false, error: "EMPTY_FILE" });
    expect(checkFile("", PDF, 5)).toEqual({ ok: false, error: "BAD_NAME" });
  });
  it("cleans file names", () => {
    expect(cleanFileName("..\\..\\etc/passwd.txt")).toBe("passwd.txt");
    expect(cleanFileName(encodeURIComponent("Отчёт <1>.pdf"))).toBe("Отчёт 1.pdf");
    expect(cleanFileName("a".repeat(300) + ".pdf")).toHaveLength(120);
  });
});

const stores = makeStores();
let server: Server, base = "";
const tok: Record<string, string> = {}; const uid: Record<string, string> = {};
const mk = (key: string, role?: "sponsor" | "platform_admin") => {
  const u = register(stores.store, { region: "in", email: `${key}@example.com`, displayName: key, password: "pw-123456", birthYear: 1995 });
  if (role) stores.store.putRole({ userId: u.id, kind: role, scope: {} });
  tok[key] = issueSession(stores.store, u, "in", stores.schools).token; uid[key] = u.id;
};
const call = (who: string) => async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${tok[who]}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: (await r.json()) as any };
};
const upload = async (who: string, eid: string, tid: string, name: string, data: Buffer, extra: Record<string, string> = {}) => {
  const r = await fetch(`${base}/me/internships/${eid}/tasks/${tid}/upload`, { method: "POST", headers: { authorization: `Bearer ${tok[who]}`, "content-type": "application/octet-stream", "x-filename": encodeURIComponent(name), ...extra }, body: new Uint8Array(data) });
  return { status: r.status, body: (await r.json()) as any };
};

let iid = "", eid = "", fileTask = "", textTask = "";
beforeAll(async () => {
  mk("company", "sponsor"); mk("curator"); mk("intern"); mk("other");
  server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));
  const a = server.address(); base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  const c = await call("company")("POST", "/internships", {
    title: "Designer", companyName: "Acme", brief: "Make a poster.",
    stages: [{ title: "Week 1", dueDays: 7, tasks: [{ title: "Poster", submit: ["file", "text"] }, { title: "Notes", submit: ["text"] }] }],
    defense: { bossName: "Boss", passPct: 50, questions: [{ prompt: "q?", options: ["a", "b"], correctIndex: 0 }] },
  });
  iid = c.body.internship.id;
  [fileTask, textTask] = c.body.internship.stages[0].tasks.map((t: any) => t.id);
  await call("company")("POST", `/internships/${iid}/curators`, { userId: uid.curator });
  await call("company")("POST", `/internships/${iid}/publish`);
  eid = (await call("intern")("POST", `/internships/${iid}/enroll`)).body.enrollment?.id ?? (await call("intern")("GET", "/me/internships")).body.enrollments[0].enrollmentId;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });

describe("internship file results over HTTP", () => {
  it("defaults stay link+text: a file needs the task to opt in", async () => {
    const r = await upload("intern", eid, textTask, "a.pdf", PDF);
    expect(r).toMatchObject({ status: 400, body: { error: "BAD_KIND" } });
  });
  it("refuses anonymous, other people's enrollments and unknown tasks", async () => {
    expect((await fetch(`${base}/me/internships/${eid}/tasks/${fileTask}/upload`, { method: "POST", body: new Uint8Array(PDF) })).status).toBe(401);
    expect((await upload("other", eid, fileTask, "a.pdf", PDF)).status).toBe(404);
    expect((await upload("intern", eid, "nope", "a.pdf", PDF)).status).toBe(404);
  });
  it("refuses wrong types, disguised types and oversized files — nothing is stored", async () => {
    expect((await upload("intern", eid, fileTask, "x.html", Buffer.from("<html><script>1</script></html>"))).status).toBe(415);
    expect((await upload("intern", eid, fileTask, "x.png", PDF)).body.error).toBe("TYPE_MISMATCH");
    expect((await upload("intern", eid, fileTask, "x.pdf", Buffer.alloc(0))).body.error).toBe("EMPTY_FILE");
    const big = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(11 * 1024 * 1024)]);
    expect((await upload("intern", eid, fileTask, "big.pdf", big)).status).toBe(413);
    expect((await call("intern")("GET", `/me/internships/${eid}`)).body.submissions).toHaveLength(0);
  });
  it("one upload at a time per intern: a parallel upload is refused before its body is read", async () => {
    // hold the first upload open by streaming its body slowly
    const { request } = await import("node:http");
    const u = new URL(`${base}/me/internships/${eid}/tasks/${fileTask}/upload`);
    const slow = request({ method: "POST", hostname: u.hostname, port: u.port, path: u.pathname, headers: { authorization: `Bearer ${tok.intern}`, "x-filename": "slow.pdf", "content-length": String(PDF.length + 10) } });
    slow.on("error", () => {});
    slow.write(PDF.subarray(0, 5));
    await new Promise((r) => setTimeout(r, 100));
    const second = await upload("intern", eid, fileTask, "fast.pdf", PDF);
    expect(second).toMatchObject({ status: 409, body: { error: "UPLOAD_IN_PROGRESS" } });
    slow.destroy();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("accepts a real PDF; the display name is cleaned; it counts as waiting for review", async () => {
    const r = await upload("intern", eid, fileTask, "../../Poster v1.pdf", PDF, { "x-note": encodeURIComponent("first try") });
    expect(r.status).toBe(201);
    expect(r.body.submission).toMatchObject({ kind: "file", content: "Poster v1.pdf", note: "first try", status: "submitted", version: 1 });
    expect(r.body.submission.file).toMatchObject({ family: "pdf", bytes: PDF.length });
    expect((await upload("intern", eid, fileTask, "again.pdf", PDF)).body.error).toBe("WAITING_FOR_REVIEW");
  });
  it("the intern and a curator get signed links; strangers and bad signatures do not", async () => {
    const sid = (await call("intern")("GET", `/me/internships/${eid}`)).body.submissions[0].id;
    expect((await call("other")("GET", `/internship-files/${sid}/link`)).status).toBe(404);
    const own = await call("intern")("GET", `/internship-files/${sid}/link`);
    expect(own.status).toBe(200);
    const f = await fetch(base + own.body.url);
    expect(f.status).toBe(200);
    expect(f.headers.get("content-type")).toBe("application/pdf");
    expect(f.headers.get("content-disposition")).toMatch(/^attachment; filename="Poster v1.pdf"/);
    expect(f.headers.get("x-content-type-options")).toBe("nosniff");
    expect(f.headers.get("content-security-policy")).toContain("sandbox");
    expect(Buffer.from(await f.arrayBuffer()).equals(PDF)).toBe(true);
    const cur = await call("curator")("GET", `/internship-files/${sid}/link`);
    expect(cur.status).toBe(200);
    expect((await fetch(base + cur.body.url)).status).toBe(200);
    expect((await fetch(base + own.body.url.replace(/sig=[^&]+/, "sig=AAAA"))).status).toBe(403);
    // a link made for someone else cannot be re-pointed at another user
    expect((await fetch(base + own.body.url.replace(/u=[^&]+/, `u=${uid.other}`))).status).toBe(403);
    // a signed link of a user who is neither owner nor curator is useless even with a valid signature
    const { signedMediaPath } = await import("../src/media");
    const forged = signedMediaPath(`if-${sid}`, uid.other!).replace(/^\/media\/if-/, "/internship-file/");
    expect((await fetch(base + forged)).status).toBe(404);
  });
  it("the curator reviews a file; after changes are requested a new version can be uploaded", async () => {
    const sid = (await call("intern")("GET", `/me/internships/${eid}`)).body.submissions[0].id;
    const rv = await call("curator")("POST", `/internships/${iid}/submissions/${sid}/review`, { status: "needs_changes", comment: "Bigger title" });
    expect(rv.status).toBe(200);
    const v2 = await upload("intern", eid, fileTask, "poster2.png", PNG);
    expect(v2.status).toBe(201);
    expect(v2.body.submission).toMatchObject({ version: 2, file: { family: "png" } });
  });
  it("a file record can only come from the upload: JSON cannot claim one, and a forged record is never read as a path", async () => {
    const forged = { name: "x.txt", family: "text", bytes: 5, sha256: "0".repeat(64), file: "../../../../etc/passwd" };
    const r = await call("intern")("POST", `/me/internships/${eid}/tasks/${fileTask}/submit`, { kind: "file", content: "x.txt", file: forged });
    expect(r).toMatchObject({ status: 400, body: { error: "USE_UPLOAD" } });
    // even if a bad record were in the store, the download refuses anything but a content-hash name
    const subs = stores.internships.submissionsOf(eid);
    const bad = { ...subs[subs.length - 1]!, id: "forged-sub", taskId: "not-a-task", file: forged }; // off every real task
    stores.internships.putSubmission(bad);
    const link = await call("intern")("GET", "/internship-files/forged-sub/link");
    expect(link.status).toBe(200);
    expect((await fetch(base + link.body.url)).status).toBe(404);
  });

  it("the report snapshot names the accepted file", async () => {
    const sid = (await call("intern")("GET", `/me/internships/${eid}`)).body.submissions.find((s: any) => s.version === 2).id;
    await call("curator")("POST", `/internships/${iid}/submissions/${sid}/review`, { status: "accepted", comment: "" });
    const rep = await call("intern")("GET", `/me/internships/${eid}/report`);
    expect(JSON.stringify(rep.body.preview)).toContain("poster2.png");
  });
});
