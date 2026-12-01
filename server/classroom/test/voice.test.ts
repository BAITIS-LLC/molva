import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { setVoiceRecognizer } from "../src/voice";
import { wavBytes } from "@saitory/voice";

const store = memStore();
const schools = memSchoolStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, memCourseStore(), memProgressStore(),
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, // 26 aiCalls
    schools, // 27
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

async function req(m: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`http://localhost:${port}${path}`, {
    method: m,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : null,
  });
  return { status: res.status, body: await res.json() };
}

async function reg(email: string) {
  const u = await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 });
  const l = await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" });
  return { token: l.body.token as string, userId: u.body.user.id as string };
}

/** a tiny valid PCM16 WAV with a sine burst (speech-like energy) and a silent one */
function loudWav(): Buffer {
  const sr = 8000, n = sr / 2;
  const samples = new Array<number>(n);
  for (let i = 0; i < n; i++) samples[i] = 0.5 * Math.sin(i / 8);
  return Buffer.from(wavBytes(samples, sr));
}
function silentWav(): Buffer {
  return Buffer.from(wavBytes(new Array<number>(4000).fill(0), 8000));
}

describe("IN-11 «Голосовой ввод» — on-server ASR, accessibility-gated, audio never stored", () => {
  it("recognize requires accessibility mode; audio never persisted — only text returned; silence honest", async () => {
    const s = await reg("v-stu@x.in");
    const loud = loudWav().toString("base64");

    // off by default → 403 ACCESSIBILITY_REQUIRED
    const off = await req("POST", "/me/voice/recognize", { audio: loud }, s.token);
    expect(off.status).toBe(403);
    expect(off.body.error).toBe("ACCESSIBILITY_REQUIRED");

    // enable accessibility via the audited route
    await req("PUT", "/me/accessibility", { enabled: true }, s.token);

    // inject a fake local recognizer (stands in for VOICE_MODEL_PATH model)
    setVoiceRecognizer(() => ({ text: "two plus two", confidence: 0.9 }));
    const ok = await req("POST", "/me/voice/recognize", { audio: loud }, s.token);
    expect(ok.status).toBe(200);
    expect(ok.body.text).toBe("two plus two");

    // audio leaves the server nowhere: not in audit meta, not in any store —
    // audit row holds byte count only
    const st = store as any;
    expect(JSON.stringify(st)).not.toContain(loud.slice(0, 64));

    // silence → empty text honestly (200, text:"")
    setVoiceRecognizer(null);
    const silence = await req("POST", "/me/voice/recognize", { audio: silentWav().toString("base64") }, s.token);
    expect(silence.status).toBe(200);
    expect(silence.body.text).toBe("");

    // speech present but no model → 422 honest refusal, no invented text
    const nomodel = await req("POST", "/me/voice/recognize", { audio: loud }, s.token);
    expect(nomodel.status).toBe(422);
    expect(nomodel.body.error).toBe("VOICE_NOT_RECOGNIZED");

    // garbage → 422/400, never a transcript; unauth → 401
    const bad = await req("POST", "/me/voice/recognize", { audio: "!!!" }, s.token);
    expect([400, 422]).toContain(bad.status);
    const unauth = await req("POST", "/me/voice/recognize", { audio: loud });
    expect(unauth.status).toBe(401);
    setVoiceRecognizer(null);
  });

  it("🔴 school student needs ai_usage consent (voice = model processing of personal data); lang from profile, not body", async () => {
    // school world: admin + roster student in a class
    const admin = await reg("v-admin@x.in");
    store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
    const school = (await req("POST", "/schools", { name: "V", region: "in" }, admin.token)).body.school;
    const cls = (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [], courseIds: [] }, admin.token)).body.class;
    const st = (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias: "Vee", ageBand: 13, classId: cls.id }] }, admin.token)).body.students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const sTok = (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).body.token;
    await req("PUT", "/me/accessibility", { enabled: true }, sTok);
    const loud = loudWav().toString("base64");

    // no ai_usage consent → 403 even in accessibility mode (claude #115 🔴)
    const noConsent = await req("POST", "/me/voice/recognize", { audio: loud }, sTok);
    expect(noConsent.status).toBe(403);
    expect(noConsent.body.error).toBe("AI_USAGE_CONSENT_REQUIRED");

    // consent granted → recognition proceeds
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "ai_usage", formReceived: true }, admin.token);
    setVoiceRecognizer((pcm, sr, lang) => ({ text: `spoken in ${lang}`, confidence: 0.9 }));
    const ok = await req("POST", "/me/voice/recognize", { audio: loud, lang: "fr" }, sTok);
    expect(ok.status).toBe(200);
    expect(ok.body.text).toBe("spoken in en"); // 🟡 body.lang ignored — profile locale wins
    setVoiceRecognizer(null);
  });
});
