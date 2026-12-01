/**
 * Load generator: virtual learners with think time against scripts/load/server.ts.
 *   node scripts/load/run.mjs /tmp/load-tokens.json <serverPid> 250,500,1000 [stageSec=60]
 * Per stage: requests/s, latency p50/p95/p99 per screen, errors, server CPU and memory.
 * Each learner every ~THINK seconds (exponential) does one of: open home (12 GETs, 6 at a
 * time like a browser), open a lesson (12 calls), a raid turn (state, question, answer),
 * a Camp drill (start, 3 answers 1.5 s apart, finish). SSE_SHARE of learners keep the raid
 * stream open.
 */
import { readFileSync } from "node:fs";
import http from "node:http";
import { gunzipSync } from "node:zlib";
// a bounded keep-alive pool (like browsers' per-host limit, summed over learners): without it the
// generator opens a socket per request and runs out of file descriptors before the server is loaded
const agent = new http.Agent({ keepAlive: true, maxSockets: Number(process.env.MAX_SOCKETS ?? 2000) });
function httpReq(url, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request(url, { method, headers, agent }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}
const [tokFile, pidArg, stagesArg, stageSecArg] = process.argv.slice(2);
const T = JSON.parse(readFileSync(tokFile, "utf8"));
const pid = Number(pidArg);
const stages = (stagesArg ?? "250,500,1000").split(",").map(Number);
const STAGE_SEC = Number(stageSecArg ?? 60);
const THINK = Number(process.env.THINK ?? 10);
const SSE_SHARE = Number(process.env.SSE_SHARE ?? 0.33);
const base = T.base;

const lat = new Map(); const errs = new Map(); let reqs = 0, http_ = 0, bytes = 0; const codes = new Map();
const rec = (k, ms, ok) => { reqs++; (lat.get(k) ?? lat.set(k, []).get(k)).push(ms); if (!ok) errs.set(k, (errs.get(k) ?? 0) + 1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exp = (mean) => -Math.log(1 - Math.random()) * mean * 1000;
async function call(tok, method, path, body) {
  const t = performance.now();
  try {
    const r = await httpReq(base + path, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok}`, ...(process.env.NO_GZIP ? {} : { "accept-encoding": "gzip" }) }, body: body ? JSON.stringify(body) : undefined });
    bytes += r.buf.length;
    const raw = r.headers["content-encoding"] === "gzip" ? gunzipSync(r.buf) : r.buf;
    const j = (() => { try { return JSON.parse(raw.toString()); } catch { return null; } })();
    http_++; if (r.status >= 400) { const k = `${r.status} ${method} ${path.replace(/[0-9a-f-]{20,}/g, ":id")}`; codes.set(k, (codes.get(k) ?? 0) + 1); }
    return { status: r.status, j, ms: performance.now() - t };
  } catch (e) { return { status: 0, j: null, ms: performance.now() - t, e: String(e.code ?? e.message) }; }
}
async function batch(tok, paths, label) {
  const t = performance.now(); let ok = true;
  for (let i = 0; i < paths.length; i += 6) {
    const rs = await Promise.all(paths.slice(i, i + 6).map(([m, p, b]) => call(tok, m, p, b)));
    for (const r of rs) if (r.status === 0 || r.status >= 500) ok = false;
  }
  rec(label, performance.now() - t, ok);
}
const L = T.lessonIds;
const actions = {
  home: (u) => batch(u.token, [["GET", "/me"], ["GET", "/world-forge/theme"], ["GET", "/me/raids"], ["GET", "/me/map"], ["GET", "/gamify"], ["GET", "/me/hero"], ["GET", "/dashboard"], ["GET", "/classes/me/live-event"], ["GET", "/mistakes"], ["GET", "/me/class-teams"], ["GET", "/me/homework"], ["GET", "/me/unified-hud"]], "home (12 req)"),
  lesson: (u) => { const l = L[Math.floor(Math.random() * 4)]; return batch(u.token, [["GET", "/me/unified-hud"], ["GET", "/me"], ["GET", "/world-forge/theme"], ["GET", "/me/raids"], ["GET", `/me/secret/${T.courseId}/${l}`], ["GET", `/courses/${T.courseId}/lessons/${l}/play`], ["GET", "/me/hero"], ["GET", `/courses/${T.courseId}/glossary`], ["POST", "/me/room/beat", {}], ["GET", "/gamify"], ["GET", "/me/pets"], ["GET", "/me/room"]], "lesson (12 req)"); },
  raid: async (u) => {
    const s = await call(u.token, "GET", `/me/raids/${u.raidId}`); rec("raid state", s.ms, s.status > 0 && s.status < 500);
    const q = await call(u.token, "POST", `/me/raids/${u.raidId}/question`, { action: "attack" }); rec("raid question", q.ms, q.status > 0 && q.status < 500);
    const qid = q.j?.question?.qid ?? q.j?.question?.id ?? q.j?.me?.open?.qid;
    if (!qid) return;
    await sleep(2000 + Math.random() * 3000);
    const a = await call(u.token, "POST", `/me/raids/${u.raidId}/answer`, { qid, answer: Math.floor(Math.random() * 3) }); rec("raid answer", a.ms, a.status > 0 && a.status < 500);
  },
  drill: async (u) => {
    const s = await call(u.token, "POST", "/quiz/start", { kind: "drill", ref: u.drillId ?? "drill-matching-fractions", courseId: "course-math-5" }); rec("quiz start", s.ms, s.status > 0 && s.status < 500);
    if (s.status !== 201) { if (!u.warned) { u.warned = 1; console.log("quiz start", s.status, JSON.stringify(s.j).slice(0, 120)); } return; }
    for (const q of s.j.questions) { await sleep(1500); const a = await call(u.token, "POST", `/quiz/${s.j.sessionId}/answer`, { questionId: q.id, index: 0 }); rec("quiz answer", a.ms, a.status > 0 && a.status < 500); }
    const f = await call(u.token, "POST", `/quiz/${s.j.sessionId}/finish`, {}); rec("quiz finish", f.ms, f.status > 0 && f.status < 500);
  },
};
const MIX = [["home", 0.3], ["lesson", 0.3], ["raid", 0.2], ["drill", 0.2]];
const pick = () => { let r = Math.random(); for (const [k, w] of MIX) { if ((r -= w) <= 0) return k; } return "home"; };

const streams = new Set(); let sseEvents = 0, sseOpenFail = 0;
async function openStream(u) {
  const ctrl = new AbortController(); streams.add(ctrl);
  const req = http.get(`${base}/me/raids/${u.raidId}/events`, { headers: { authorization: `Bearer ${u.token}` }, agent: false, signal: ctrl.signal }, (res) => {
    if (res.statusCode !== 200) { sseOpenFail++; res.resume(); return; }
    res.on("data", (c) => { if (String(c).includes("event: changed")) sseEvents++; });
    res.on("error", () => {});
  });
  req.on("error", () => {});
}
function cpuMem() {
  const st = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
  const cpu = (Number(st[11]) + Number(st[12])) / 100; // utime+stime in s (CLK_TCK=100)
  const rss = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]) / 1024;
  return { cpu, rss };
}
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

// one drill id for the generator
const ov = await call(T.learners[0].token, "GET", "/training-camp/overview?courseId=course-math-5");
const drillId = ov.j?.drills?.[0]?.id;
for (const u of T.learners) u.drillId = drillId;

let active = 0; let stop = false;
const running = [];
async function vu(u) { await sleep(Math.random() * THINK * 1000); while (!stop && u.on) { await actions[pick()](u); await sleep(exp(THINK)); } }
const rows = [];
for (const U of stages) {
  if (U > T.learners.length) { console.log(`skip ${U}: only ${T.learners.length} learners seeded`); break; }
  for (let i = active; i < U; i++) { const u = T.learners[i]; u.on = true; running.push(vu(u)); if (Math.random() < SSE_SHARE) openStream(u); }
  active = U;
  await sleep(10_000); // warm up
  lat.clear(); errs.clear(); reqs = 0; http_ = 0; bytes = 0; sseEvents = 0;
  const c0 = cpuMem(), t0 = Date.now();
  await sleep(STAGE_SEC * 1000);
  const c1 = cpuMem(), sec = (Date.now() - t0) / 1000;
  const row = { learners: U, streams: streams.size, httpPerSec: +(http_ / sec).toFixed(1), kbPerReq: +(bytes / Math.max(1, http_) / 1024).toFixed(2), cpuPct: Math.round((100 * (c1.cpu - c0.cpu)) / sec), rssMB: Math.round(c1.rss), sseEventsPerSec: +(sseEvents / sec).toFixed(1), sseOpenFail };
  rows.push(row);
  console.log(`\n=== ${U} learners · ${streams.size} SSE streams · ${row.httpPerSec} HTTP req/s · server CPU ${row.cpuPct}% · RSS ${row.rssMB} MB · ${row.kbPerReq} KB/resp · SSE events ${row.sseEventsPerSec}/s`);
  for (const [k, a] of [...lat.entries()].sort()) console.log(`${k.padEnd(16)} n=${String(a.length).padStart(5)}  p50=${pct(a, 50).toFixed(0).padStart(5)}ms  p95=${pct(a, 95).toFixed(0).padStart(5)}ms  p99=${pct(a, 99).toFixed(0).padStart(5)}ms  errors=${errs.get(k) ?? 0}`);
}
stop = true; for (const c of streams) c.abort();
console.log("\nnon-2xx (whole run):"); for (const [k, v] of [...codes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(String(v).padStart(7), k);
console.log("\nSUMMARY " + JSON.stringify(rows));
process.exit(0);
