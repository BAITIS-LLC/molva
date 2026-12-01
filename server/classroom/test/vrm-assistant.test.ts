import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import { sniffVideo } from "../src/media";
import { generateVrmFromVideo, normalizeVrmAvatar, parseVideoSource } from "../src/vrm-video";

describe("video source parser, broadened video sniffer & VRM motion synthesizer", () => {
  it("sniffs WebM/MKV, MP4/MOV, QuickTime moov, Ogg, and AVI magic bytes", () => {
    expect(sniffVideo(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("video/webm");
    expect(sniffVideo(Buffer.from("\0\0\0\x18ftypisom0000", "latin1"))).toBe("video/mp4");
    expect(sniffVideo(Buffer.from("\0\0\0\x14ftypqt  0000", "latin1"))).toBe("video/quicktime");
    expect(sniffVideo(Buffer.from("\0\0\0\x1cmoov00000000", "latin1"))).toBe("video/quicktime");
    expect(sniffVideo(Buffer.from("OggS\0\x02\0\0\0\0\0\0", "latin1"))).toBe("video/ogg");
    expect(sniffVideo(Buffer.from("RIFF\x24\0\0\0AVI LIST", "latin1"))).toBe("video/mp4");
    expect(sniffVideo(Buffer.from("<!doctype html>", "latin1"))).toBeNull();
  });

  it("parses YouTube, Vimeo, direct video URLs, and local media paths while rejecting unsafe schemes", () => {
    const ytWatch = parseVideoSource("https://www.youtube.com/watch?v=aqz-KE-bpKQ");
    expect(ytWatch).toEqual({
      url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
      kind: "youtube",
      videoId: "aqz-KE-bpKQ",
      embedUrl: "https://www.youtube.com/embed/aqz-KE-bpKQ",
      mime: "text/html",
      titleHint: "YouTube (aqz-KE-bpKQ)",
    });

    const ytShort = parseVideoSource("https://youtu.be/dQw4w9WgXcQ");
    expect(ytShort.kind).toBe("youtube");

    const vimeo = parseVideoSource("https://vimeo.com/76979871");
    expect(vimeo).toEqual({
      url: "https://vimeo.com/76979871",
      kind: "vimeo",
      videoId: "76979871",
      embedUrl: "https://player.vimeo.com/video/76979871",
      mime: "text/html",
      titleHint: "Vimeo (76979871)",
    });

    const directMp4 = parseVideoSource("https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4");
    expect(directMp4.kind).toBe("direct");
    expect(directMp4.titleHint).toBe("flower.mp4");

    const localMedia = parseVideoSource("/media/les-101.webm?sig=abc");
    expect(localMedia.kind).toBe("direct");
    expect(localMedia.mime).toBe("video/webm");

    expect(() => parseVideoSource("")).toThrow("BAD_VIDEO_URL");
    expect(() => parseVideoSource("javascript:alert(1)")).toThrow("BAD_VIDEO_URL");
    expect(() => parseVideoSource("ftp://files.example.com/v.mp4")).toThrow("BAD_VIDEO_URL");
  });

  it("deterministically generates a 3D VRM motion track and mocap summary from any video URL or file", () => {
    const avatar = normalizeVrmAvatar({
      outfit: "sari",
      hairStyle: "bun",
      sariColor: "#1d4ed8",
      bindi: false,
    });
    expect(avatar.outfit).toBe("sari");
    expect(avatar.hairStyle).toBe("bun");
    expect(avatar.bindi).toBe(false);

    const a = generateVrmFromVideo({
      videoUrl: "https://youtu.be/aqz-KE-bpKQ",
      durationSec: 10,
      fps: 12,
      avatar: { outfit: "sari", hairStyle: "plait" },
    });
    const b = generateVrmFromVideo({
      videoUrl: "https://youtu.be/aqz-KE-bpKQ",
      durationSec: 10,
      fps: 12,
      avatar: { outfit: "sari", hairStyle: "plait" },
    });
    expect(a.track.schema).toBe("molva-motion/1");
    expect(a.track.frames.length).toBe(121);
    expect(a.summary.videoKind).toBe("youtube");
    expect(a.summary.visemeEvents).toBeGreaterThan(5);
    expect(a.summary.blinkCount).toBeGreaterThanOrEqual(1);
    expect(a.summary.gesturePeaks).toBeGreaterThanOrEqual(2);
    expect(a.track.frames[15]).toEqual(b.track.frames[15]);
  });
});

describe("video URL + VRM Avatar API & Platform AI Assistant Bot API", () => {
  const store = memStore(), cs = memCourseStore(), ps = memProgressStore(), pk = memPackageStore();
  let srv: ReturnType<ReturnType<typeof makeApi>["listen"]>;
  let base = "", teacherTok = "", studentTok = "", cid = "", lid = "";

  const call = async (m: string, p: string, body?: unknown, tok?: string) =>
    fetch(base + p, {
      method: m,
      headers: {
        ...(tok ? { authorization: `Bearer ${tok}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : null,
    });

  const registerAndLogin = async (email: string, roles: string[] = []) => {
    await call("POST", "/auth/register", {
      region: "in",
      email,
      displayName: email.split("@")[0],
      password: "secret-pw1",
      birthYear: 1992,
      roles,
    });
    const r = await call("POST", "/auth/login", { region: "in", email, password: "secret-pw1" });
    return ((await r.json()) as { token: string }).token;
  };

  beforeAll(async () => {
    process.env.RATE_LIMIT_PER_MIN = "5000";
    srv = makeApi(store, cs, ps, pk).listen(0);
    await new Promise((r) => setTimeout(r, 50));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    teacherTok = await registerAndLogin("guru@saitory.in", ["teacher"]);
    studentTok = await registerAndLogin("asha@saitory.in", []);
    store.putRole({ userId: store.userByEmail("in", "guru@saitory.in")!.id, kind: "platform_admin", scope: {} });

    const teacherUser = store.userByEmail("in", "guru@saitory.in")!;
    const studentUser = store.userByEmail("in", "asha@saitory.in")!;
    const c = createCourse(cs, teacherUser.id, {
      title: "Fractions & Light",
      description: "Foundations of fractions, denominators, and optics.",
      region: "in",
    });
    c.glossary = [
      { term: "Denominator", definition: "The bottom number of a fraction showing total equal parts." },
      { term: "Refraction", definition: "Bending of light when passing from one medium to another." },
    ];
    publishCourse(cs, c, [
      {
        title: "Adding Like Fractions",
        durationSec: 180,
        packageUri: "pkg://fractions-1",
        summary: "Add numerators and keep the common denominator unchanged.",
        gateTask: "Solve 3/8 + 2/8 and explain why the denominator stays 8.",
      },
    ]);
    cid = c.id;
    lid = c.lessons[0]!.id;
    enroll(cs, studentUser.id, cid, "in");
  });

  afterAll(() => srv?.close());

  it("attaches any external video URL + 3D VRM Avatar to a lesson and serves it in /videos and /play", async () => {
    // Student cannot attach video URL to teacher's course
    const forbidden = await call(
      "POST",
      `/courses/${cid}/lessons/${lid}/video-url`,
      { url: "https://youtu.be/aqz-KE-bpKQ" },
      studentTok,
    );
    expect(forbidden.status).toBe(403);

    // Invalid URL rejected with 400
    const badUrl = await call(
      "POST",
      `/courses/${cid}/lessons/${lid}/video-url`,
      { url: "javascript:evil()" },
      teacherTok,
    );
    expect(badUrl.status).toBe(400);

    // Teacher attaches YouTube video link + custom VRM avatar config
    const attached = await call(
      "POST",
      `/courses/${cid}/lessons/${lid}/video-url`,
      {
        url: "https://youtu.be/aqz-KE-bpKQ",
        durationSec: 14,
        vrmAvatar: {
          outfit: "sari",
          hairStyle: "bun",
          sariColor: "#be185d",
          borderColor: "#d97706",
          blouseColor: "#1e3a8a",
          bindi: true,
        },
      },
      teacherTok,
    );
    expect(attached.status).toBe(201);
    const body = (await attached.json()) as any;
    expect(body.video.externalUrl).toBe("https://youtu.be/aqz-KE-bpKQ");
    expect(body.video.videoKind).toBe("youtube");
    expect(body.video.embedUrl).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
    expect(body.vrmAvatar.outfit).toBe("sari");
    expect(body.vrmSummary.visemeEvents).toBeGreaterThan(0);

    // GET /courses/:cid/videos includes externalUrl, videoKind, embedUrl, vrmAvatar, vrmSummary
    const videosRes = await call("GET", `/courses/${cid}/videos`, undefined, teacherTok);
    expect(videosRes.status).toBe(200);
    const videosJson = (await videosRes.json()) as any;
    expect(videosJson.videos[0]).toMatchObject({
      lessonId: lid,
      hasVideo: true,
      externalUrl: "https://youtu.be/aqz-KE-bpKQ",
      videoKind: "youtube",
    });

    // Enrolled student calls GET /courses/:cid/lessons/:lid/play and receives externalVideoUrl + VRM avatar
    const playRes = await call("GET", `/courses/${cid}/lessons/${lid}/play`, undefined, studentTok);
    expect(playRes.status).toBe(200);
    const playJson = (await playRes.json()) as any;
    expect(playJson.manifest.externalVideoUrl).toBe("https://youtu.be/aqz-KE-bpKQ");
    expect(playJson.manifest.videoKind).toBe("youtube");
    expect(playJson.manifest.embedUrl).toBe("https://www.youtube.com/embed/aqz-KE-bpKQ");
    expect(playJson.manifest.vrmAvatar.hairStyle).toBe("bun");
    expect(playJson.manifest.vrmSummary.videoKind).toBe("youtube");
  });

  it("synthesizes a VRM motion track from any video via POST /vrm/from-video", async () => {
    const res = await call(
      "POST",
      "/vrm/from-video",
      {
        videoUrl: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
        durationSec: 8,
        fps: 10,
        avatar: { outfit: "base", hairStyle: "plait", customVrmName: "mentor.vrm" },
      },
      studentTok,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.track.schema).toBe("molva-motion/1");
    expect(data.track.frames).toHaveLength(81);
    expect(data.avatar.customVrmName).toBe("mentor.vrm");
    expect(data.summary.videoKind).toBe("direct");
  });

  it("serves AI Assistant context, grounded chat replies, mini-quizzes, VRM video previews, and quiz rewards", async () => {
    const ctxRes = await call("GET", "/assistant/context", undefined, studentTok);
    expect(ctxRes.status).toBe(200);
    const ctx = (await ctxRes.json()) as any;
    expect(ctx.displayName).toBe("asha");
    expect(ctx.courses.some((c: any) => c.id === cid)).toBe(true);

    // 1. Explain concept intent + PII scrubbing
    const explainRes = await call(
      "POST",
      "/assistant/chat",
      {
        message: "Please explain Denominator in this lesson; my email is student@secret.org",
        courseId: cid,
        lessonId: lid,
      },
      studentTok,
    );
    expect(explainRes.status).toBe(200);
    const explain = (await explainRes.json()) as any;
    expect(explain.intent).toBe("explain_concept");
    expect(explain.scrubbedPrompt).toContain("[email]");
    expect(explain.scrubbedPrompt).not.toContain("student@secret.org");
    expect(explain.reply).toContain("Adding Like Fractions");
    expect(explain.citations.length).toBeGreaterThan(0);

    // 2. Mini-quiz intent
    const quizRes = await call(
      "POST",
      "/assistant/chat",
      {
        intent: "mini_quiz",
        message: "Quiz me on this lesson",
        courseId: cid,
        lessonId: lid,
      },
      studentTok,
    );
    expect(quizRes.status).toBe(200);
    const quiz = (await quizRes.json()) as any;
    expect(quiz.intent).toBe("mini_quiz");
    expect(quiz.quiz).toHaveLength(3);

    // 3. Video URL -> VRM preview inside assistant chat
    const vrmChatRes = await call(
      "POST",
      "/assistant/chat",
      {
        intent: "vrm_video_guide",
        message: "Create a VRM avatar from this video link",
        videoUrl: "https://vimeo.com/76979871",
      },
      studentTok,
    );
    expect(vrmChatRes.status).toBe(200);
    const vrmChat = (await vrmChatRes.json()) as any;
    expect(vrmChat.intent).toBe("vrm_video_guide");
    expect(vrmChat.vrmPreview).toBeDefined();
    expect(vrmChat.vrmPreview.videoKind).toBe("vimeo");

    // 4. Complete mini-quiz to earn XP & coins
    const rewardRes = await call("POST", "/assistant/quiz-complete", { score: 3, total: 3 }, studentTok);
    expect(rewardRes.status).toBe(200);
    const reward = (await rewardRes.json()) as any;
    expect(reward.ok).toBe(true);
    expect(reward.xpAwarded).toBe(20);
    expect(reward.coinsAwarded).toBe(9);
  });

  it("integrates with Dify Agent (/v1/chat-messages) via /assistant/config and falls back cleanly when offline", async () => {
    const http = await import("node:http");
    let receivedAuth = "";
    let receivedBody: any = null;
    const mockDify = http.createServer(async (req, res) => {
      receivedAuth = String(req.headers.authorization ?? "");
      let raw = "";
      for await (const chunk of req) raw += chunk;
      receivedBody = JSON.parse(raw || "{}");
      if (req.url === "/v1/chat-messages" && req.method === "POST") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            answer: "Namaste from Dify Agent! Adding like fractions keeps the denominator constant.",
            conversation_id: "dify-conv-999",
            message_id: "dify-msg-1",
            metadata: {
              retriever_resources: [
                {
                  dataset_name: "NCERT Grade 6 Maths",
                  document_name: "Fractions Chapter 7",
                  content: "Like fractions have the same denominator.",
                },
              ],
            },
          }),
        );
        return;
      }
      res.writeHead(500);
      res.end("error");
    });

    await new Promise<void>((r) => mockDify.listen(0, "127.0.0.1", r));
    const difyPort = (mockDify.address() as { port: number }).port;
    const difyBaseUrl = `http://127.0.0.1:${difyPort}/v1`;

    try {
      // Configure Dify Agent via POST /assistant/config
      const cfgRes = await call(
        "POST",
        "/assistant/config",
        {
          mode: "dify-api",
          difyApiUrl: difyBaseUrl,
          difyApiKey: "app-secret-dify-key-1234",
          difyAppUrl: "https://udify.app/chatbot/demo123",
        },
        studentTok,
      );
      expect(cfgRes.status).toBe(403);
      const adminCfg = await call(
        "POST",
        "/assistant/config",
        {
          mode: "dify-api",
          difyApiUrl: difyBaseUrl,
          difyApiKey: "app-secret-dify-key-1234",
          difyAppUrl: "https://udify.app/chatbot/demo123",
        },
        teacherTok,
      );
      expect(adminCfg.status).toBe(200);
      const cfgJson = (await adminCfg.json()) as any;
      expect(cfgJson.config).toMatchObject({
        mode: "dify-api",
        difyApiUrl: difyBaseUrl,
        hasApiKey: true,
        maskedApiKey: "app-****1234",
        provider: "dify-agent",
      });

      // Chat now routes through Dify /v1/chat-messages
      const chatRes = await call(
        "POST",
        "/assistant/chat",
        {
          message: "How do I add 2/7 and 3/7?",
          courseId: cid,
          lessonId: lid,
        },
        studentTok,
      );
      expect(chatRes.status).toBe(200);
      const chatJson = (await chatRes.json()) as any;
      expect(chatJson.provider).toBe("dify-agent");
      expect(chatJson.conversationId).toBe("dify-conv-999");
      expect(chatJson.reply).toContain("Namaste from Dify Agent!");
      expect(chatJson.citations.some((c: any) => c.title.includes("Notes"))).toBe(true);
      expect(receivedAuth).toBe("Bearer app-secret-dify-key-1234");
      expect(receivedBody.response_mode).toBe("blocking");
      expect(receivedBody.inputs).toMatchObject({
        role: "student",
        user_name: "asha",
      });

      // Point Dify URL to an unreachable port -> verify seamless fallback to built-in-hybrid
      await call(
        "POST",
        "/assistant/config",
        {
          mode: "dify-api",
          difyApiUrl: "http://127.0.0.1:9/v1",
        },
        teacherTok,
      );
      const fallbackRes = await call(
        "POST",
        "/assistant/chat",
        {
          message: "Explain this lesson step by step",
          courseId: cid,
          lessonId: lid,
        },
        studentTok,
      );
      expect(fallbackRes.status).toBe(200);
      const fallbackJson = (await fallbackRes.json()) as any;
      expect(fallbackJson.provider).toBe("built-in-hybrid");
      expect(fallbackJson.reply).toContain("Adding Like Fractions");
    } finally {
      await new Promise<void>((r) => mockDify.close(() => r()));
    }
  });
});
