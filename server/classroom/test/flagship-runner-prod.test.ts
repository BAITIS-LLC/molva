import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { verifyUnitCard } from "../src/rpg";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memStore } from "../src/store";
import { computeWebhookHmac, executeSandboxedCode } from "../src/safe-runner-prod";

describe("Launch Package 2: Flagship Day-1 Tracks, Safe Sandboxed Code/SQL Runner (2.5s Watchdog), Production Readiness & HMAC Webhooks", () => {
  let srv: Server;
  let baseUrl = "";
  let token = "";

  beforeAll(async () => {
    const api = makeApi(memStore(), memCourseStore(), memProgressStore());
    srv = await new Promise<Server>((resolve) => {
      const s = api.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = srv.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    // routes under /me/ act for the signed-in learner (a userId in the body is ignored)
    await fetch(`${baseUrl}/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region: "eu", email: "me-routes@example.com", password: "Password123!", displayName: "Day-1 Pioneer", birthYear: 2005, roles: [] }) });
    token = ((await (await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region: "eu", email: "me-routes@example.com", password: "Password123!" }) })).json()) as { token: string }).token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  it("1. Flagship Day-1 Tracks: GET /flagship-tracks returns 3 tracks with 6 lessons each, and POST /me/flagship-tracks/:trackId/enroll enrolls and drops Ed25519-verified UnitCards", async () => {
    const listRes = await fetch(`${baseUrl}/flagship-tracks`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as any;
    expect(Array.isArray(listBody.tracks)).toBe(true);
    expect(listBody.tracks.length).toBe(3);

    const trackIds = listBody.tracks.map((t: any) => t.id);
    expect(trackIds).toEqual([
      "track-code-mage",
      "track-visual-architect",
      "track-sound-narrator",
    ]);

    for (const track of listBody.tracks) {
      expect(track.lessons.length).toBe(6);
      expect(track.starterCardTemplates.length).toBeGreaterThanOrEqual(4);
      expect(track.linkedPartnerMissionIds.length).toBeGreaterThanOrEqual(2);
      for (const lesson of track.lessons) {
        expect(lesson.summary.length).toBeGreaterThan(20);
        expect(lesson.gateTask.length).toBeGreaterThan(15);
        expect(lesson.criteria.length).toBeGreaterThanOrEqual(2);
        expect(lesson.interactiveMoments.length).toBeGreaterThanOrEqual(2);
      }
    }

    for (const trackId of trackIds) {
      const enrollRes = await fetch(`${baseUrl}/me/flagship-tracks/${trackId}/enroll`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          userId: `student-${trackId}`,
          displayName: "Day-1 Pioneer",
        }),
      });
      expect(enrollRes.status).toBe(200);
      const enrollBody = (await enrollRes.json()) as any;
      expect(enrollBody.enrolled).toBe(true);
      expect(enrollBody.courseId).toBe(trackId);
      expect(enrollBody.lessonsCount).toBe(6);
      expect(enrollBody.droppedCards.length).toBe(4);
      expect(enrollBody.allSignaturesVerified).toBe(true);

      for (const card of enrollBody.droppedCards) {
        const verified = verifyUnitCard(card);
        expect(verified).toBe(true);
      }
    }
  });

  it("2. Safe Sandboxed Code & SQL Runner: executes valid JS, SQL (JOIN/GROUP BY), and Python, and kills infinite loops while(true){} within <= 2500ms", async () => {
    // 2a. Valid JavaScript with console.log and testCases
    const jsRes = await fetch(`${baseUrl}/me/sandbox/run-safe`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        language: "javascript",
        code: "function calcFee(amount, pct) { console.log('fee for', amount); return amount + Math.round(amount * pct / 100); }",
        testCases: [
          { name: "calcFee(1000, 5) === 1050", expr: "calcFee(1000, 5)", expected: 1050 },
          { name: "calcFee(200, 10) === 220", expr: "calcFee(200, 10)", expected: 220 },
        ],
        timeoutMs: 1500,
      }),
    });
    expect(jsRes.status).toBe(200);
    const jsBody = (await jsRes.json()) as any;
    expect(jsBody.status).toBe("ok");
    expect(jsBody.timedOut).toBe(false);
    expect(jsBody.allTestsPassed).toBe(true);
    expect(jsBody.stdout).toContain("fee for 1000");

    // 2b. Safe In-Memory SQL with JOIN, WHERE, GROUP BY, SUM, COUNT
    const sqlRes = await fetch(`${baseUrl}/me/sandbox/run-safe`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        language: "sql",
        code: "SELECT s.name, s.region, SUM(t.amount) AS total_amount, COUNT(t.id) AS tx_count FROM students s INNER JOIN transactions t ON s.id = t.student_id WHERE t.status = 'settled' GROUP BY s.name, s.region ORDER BY total_amount DESC",
        testCases: [{ name: "Has 4 settled student rows", expr: "rowCount", expected: 4 }],
      }),
    });
    expect(sqlRes.status).toBe(200);
    const sqlBody = (await sqlRes.json()) as any;
    expect(sqlBody.status).toBe("ok");
    expect(sqlBody.timedOut).toBe(false);
    expect(sqlBody.rows.length).toBe(4);
    expect(sqlBody.allTestsPassed).toBe(true);

    // 2c. Python subset execution
    const pyRes = await fetch(`${baseUrl}/me/sandbox/run-safe`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        language: "python",
        code: "def bonus_xp(streak, base):\n    if streak >= 5:\n        return base * 2\n    return base + 10",
        testCases: [
          { name: "streak 5 doubles base", expr: "bonus_xp(5, 100)", expected: 200 },
          { name: "streak 2 adds 10", expr: "bonus_xp(2, 100)", expected: 110 },
        ],
      }),
    });
    expect(pyRes.status).toBe(200);
    const pyBody = (await pyRes.json()) as any;
    expect(pyBody.status).toBe("ok");
    expect(pyBody.allTestsPassed).toBe(true);

    // 2d. Infinite loop watchdog test: while (true) {} MUST abort within <= 2500ms
    const t0 = Date.now();
    const loopRes = await fetch(`${baseUrl}/me/sandbox/run-safe`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        language: "javascript",
        code: "while (true) {}",
        timeoutMs: 400,
      }),
    });
    const elapsedMs = Date.now() - t0;
    expect(loopRes.status).toBe(200);
    const loopBody = (await loopRes.json()) as any;
    expect(elapsedMs).toBeLessThanOrEqual(2500);
    expect(loopBody.timedOut).toBe(true);
    expect(loopBody.status).toBe("timeout_killed");
    expect(loopBody.error).toMatch(/Execution exceeded time limit/i);

    // 2e. Sandbox isolation: process and require are undefined
    const escapeAttempt = executeSandboxedCode({
      language: "javascript",
      code: "typeof process + ':' + typeof require + ':' + typeof fetch",
      testCases: [{ name: "No Node globals leaked", expr: "typeof process === 'undefined' && typeof require === 'undefined'", expected: true }],
    });
    expect(escapeAttempt.status).toBe("ok");
    expect(escapeAttempt.returnValue).toBe("undefined:undefined:undefined");
    expect(escapeAttempt.allTestsPassed).toBe(true);
  });

  it("3. Production Readiness & HMAC Payment Webhooks: verifies /health/production-readiness, rejects invalid HMAC with 401, processes valid HMAC with 200, and guarantees eventId idempotency", async () => {
    const healthRes = await fetch(`${baseUrl}/health/production-readiness`);
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as any;
    expect(healthBody.status).toBe("ready");
    expect(healthBody.checks.database.ok).toBe(true);
    expect(healthBody.checks.migrationsCount.ok).toBe(true);
    expect(healthBody.checks.migrationsCount.count).toBeGreaterThanOrEqual(70);
    // the newest migration on disk, whatever its number
    expect(healthBody.checks.migrationsCount.latestMigration).toBe(
      readdirSync(join(import.meta.dirname, "..", "migrations")).filter((f) => f.endsWith(".sql")).sort().at(-1),
    );
    expect(healthBody.checks.ed25519SigningKey.ok).toBe(true);
    expect(healthBody.checks.mediaBlobStore.ok).toBe(true);
    expect(healthBody.checks.aiProvider.ok).toBe(true);
    expect(healthBody.checks.webhookSecretConfigured.ok).toBe(true);

    const payloadObj = {
      eventId: "evt_razorpay_upi_99001",
      userId: "student-india-upi",
      amount: 199,
      currency: "INR",
      actionType: "subscription_activated",
      months: 1,
    };
    const rawPayload = JSON.stringify(payloadObj);

    // 3a. Invalid HMAC signature -> 401
    const badSigRes = await fetch(`${baseUrl}/webhooks/payments/razorpay`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": "deadbeef0000111122223333444455556666777788889999aaaabbbbccccdddd",
      },
      body: rawPayload,
    });
    expect(badSigRes.status).toBe(401);

    // 3b. Valid HMAC signature -> 200 & activates subscription
    const validSig = computeWebhookHmac(rawPayload);
    const okSigRes = await fetch(`${baseUrl}/webhooks/payments/razorpay`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": `sha256=${validSig}`,
      },
      body: rawPayload,
    });
    expect(okSigRes.status).toBe(200);
    const okSigBody = (await okSigRes.json()) as any;
    expect(okSigBody.ok).toBe(true);
    expect(okSigBody.idempotentReplay).toBe(false);
    expect(okSigBody.event.eventId).toBe("evt_razorpay_upi_99001");
    expect(okSigBody.event.subscriptionActive).toBe(true);

    // 3c. Duplicate eventId -> 200 with idempotentReplay: true (no double-charging/double-unlocking)
    const replayRes = await fetch(`${baseUrl}/webhooks/payments/razorpay`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": validSig,
      },
      body: rawPayload,
    });
    expect(replayRes.status).toBe(200);
    const replayBody = (await replayRes.json()) as any;
    expect(replayBody.ok).toBe(true);
    expect(replayBody.idempotentReplay).toBe(true);
    expect(replayBody.event.eventId).toBe("evt_razorpay_upi_99001");
  });

  it("4. Phone/WhatsApp OTP Auth: requests 6-digit OTP challenge and verifies code to issue session token", async () => {
    const reqRes = await fetch(`${baseUrl}/auth/otp/request`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        phoneNumber: "+254-712-345-678",
        channel: "whatsapp",
        displayName: "Amina Wanjiku",
        marketCode: "AF",
      }),
    });
    expect(reqRes.status).toBe(200);
    const reqBody = (await reqRes.json()) as any;
    expect(reqBody.challengeId).toMatch(/^otp-/);
    expect(reqBody.channel).toBe("whatsapp");
    expect(reqBody.devOtpPreview).toMatch(/^\d{6}$/);

    // Wrong OTP code -> 401
    const wrongVerifyRes = await fetch(`${baseUrl}/auth/otp/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        challengeId: reqBody.challengeId,
        otpCode: "000000",
      }),
    });
    expect(wrongVerifyRes.status).toBe(401);

    // Correct OTP code -> 200 + sessionToken
    const okVerifyRes = await fetch(`${baseUrl}/auth/otp/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        challengeId: reqBody.challengeId,
        otpCode: reqBody.devOtpPreview,
      }),
    });
    expect(okVerifyRes.status).toBe(200);
    const okVerifyBody = (await okVerifyRes.json()) as any;
    expect(okVerifyBody.verified).toBe(true);
    expect(okVerifyBody.userId).toMatch(/^u-phone-/);
    expect(okVerifyBody.sessionToken).toMatch(/^st-otp-/);
  });
});
