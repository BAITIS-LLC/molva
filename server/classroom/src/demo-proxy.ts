import { fork, type ChildProcess } from "node:child_process";
import { request, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

/** An internal child, not a public listener or a second copy of the real API. */
export class DemoProxy {
  private child: ChildProcess | null = null;
  private ready: Promise<number> | null = null;
  private directory = "";
  private stopping = false;
  private limits = new Map<string, { window: number; count: number }>();

  private start(): Promise<number> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      this.directory = await mkdtemp(join(tmpdir(), "molva-demo-"));
      if (this.stopping) throw new Error("Demo stopped");
      const source = import.meta.url.endsWith(".ts");
      const child = fork(fileURLToPath(new URL(source ? "./replit-demo.ts" : "./replit-demo.mjs", import.meta.url)), [], {
        cwd: this.directory,
        execArgv: source ? ["--import", createRequire(import.meta.url).resolve("tsx")] : [],
        // Explicit allowlist. In particular, no PG, SESSION_SECRET, mail or AI keys.
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "development", BRAND: "molva", REGION: "ru",
          DEMO_ISOLATED: "1", DEMO_MODE: "1", SOCIAL_STUB: "1", OIDC_STUB: "1",
          PUBLIC_URL: "http://localhost", RATE_LIMIT_PER_MIN: "5000",
          NODE_OPTIONS: "--max-old-space-size=256",
        },
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      this.child = child;
      return new Promise<number>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => { reject(new Error("Demo initialization timed out")); child.kill(); }, 60_000);
        child.on("message", (message: { ready?: boolean; port?: number }) => {
          if (settled) return;
          if (message.ready && Number.isInteger(message.port)) {
            settled = true; clearTimeout(timer); resolve(message.port!);
          } else { settled = true; clearTimeout(timer); reject(new Error("Demo initialization failed")); child.kill(); }
        });
        child.once("error", () => { clearTimeout(timer); reject(new Error("Demo process unavailable")); });
        child.once("exit", () => {
          clearTimeout(timer);
          reject(new Error("Demo process stopped"));
          this.child = null; this.ready = null;
          const directory = this.directory;
          this.directory = "";
          if (directory) void rm(directory, { recursive: true, force: true });
        });
      });
    })();
    void this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  async handle(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url || "/").slice("/demo".length) || "/";
    const failure = (status: number, error: string, message: string) => {
      if (res.headersSent || res.destroyed) return;
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ error, message }));
    };
    // Public visitors use synthetic personas, never enter real registration data.
    if (/^\/auth\/(register|login|activate|otp)(?:[/?]|$)/.test(path)) {
      failure(403, "DEMO_PERSONAS_ONLY", "В демо выберите тестового участника или демонстрационный вход через соцсеть.");
      return;
    }
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0]!;
    const key = createHash("sha256").update(ip).digest("hex");
    const window = Math.floor(Date.now() / 60_000);
    const old = this.limits.get(key);
    const limit = old?.window === window ? old : { window, count: 0 };
    limit.count++;
    if (this.limits.size > 1000) for (const [k, v] of this.limits) if (v.window !== window) this.limits.delete(k);
    this.limits.set(key, limit);
    if (limit.count > 240) { failure(429, "TOO_MANY_ATTEMPTS", "Слишком много действий в демо. Повторите через минуту."); return; }
    // File uploads are intentionally unavailable in the public demo.
    if (["POST", "PUT", "PATCH"].includes(req.method || "") && (
      Number(req.headers["content-length"] || 0) > 1024 * 1024 ||
      !String(req.headers["content-type"] || "application/json").startsWith("application/json")
    )) { failure(403, "DEMO_UPLOAD_DISABLED", "Загрузка файлов доступна только на основном сайте."); return; }
    try {
      const port = await this.start();
      if (req.destroyed || res.destroyed) return;
      const cookie = /(?:^|;\s*)molva_demo_social=([^;]*)/.exec(req.headers.cookie || "")?.[1];
      const upstream = request({
        hostname: "127.0.0.1", port, path, method: req.method,
        headers: {
          "content-type": req.headers["content-type"] || "application/json",
          ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
          ...(cookie ? { cookie: `saitory_social=${cookie}` } : {}),
          origin: "http://localhost",
        },
      }, (reply) => {
        const chunks: Buffer[] = [];
        let size = 0;
        reply.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 32 * 1024 * 1024) { upstream.destroy(); reply.destroy(); failure(502, "DEMO_RESPONSE_TOO_LARGE", "Демо-ответ слишком большой."); }
          else chunks.push(chunk);
        });
        reply.on("error", () => failure(503, "DEMO_UNAVAILABLE", "Демо временно недоступно. Обновите страницу."));
        reply.on("end", () => {
          if (res.headersSent || res.destroyed) return;
          const type = String(reply.headers["content-type"] || "application/json");
          let body = Buffer.concat(chunks);
          // Stub sign-in stays under /demo; it never redirects to a real provider.
          const rewrite = (value: string) => value
            .replaceAll("http://localhost/api", "/api/demo")
            .replaceAll("http://localhost/#", "/demo/#");
          if (/json|text\/html/.test(type)) body = Buffer.from(rewrite(body.toString("utf8")));
          const location = reply.headers.location;
          const cookies = reply.headers["set-cookie"];
          res.writeHead(reply.statusCode || 502, {
            "content-type": type, "content-length": body.length,
            "cache-control": "no-store", "x-molva-demo": "isolated",
            ...(location ? { location: rewrite(location) } : {}),
            ...(cookies ? { "set-cookie": cookies.map((c) => c.replaceAll("saitory_social=", "molva_demo_social=").replace("Path=/;", "Path=/api/demo;")) } : {}),
          });
          res.end(body);
        });
      });
      upstream.setTimeout(30_000, () => upstream.destroy());
      upstream.on("error", () => failure(503, "DEMO_UNAVAILABLE", "Демо временно недоступно. Обновите страницу."));
      res.on("close", () => upstream.destroy());
      // A bounded buffer also covers chunked requests without Content-Length.
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) { upstream.destroy(); failure(413, "DEMO_REQUEST_TOO_LARGE", "Слишком большой запрос для демо."); return; }
        chunks.push(Buffer.from(chunk));
      }
      upstream.end(Buffer.concat(chunks));
    } catch {
      failure(503, "DEMO_UNAVAILABLE", "Демо временно недоступно. Обновите страницу и попробуйте ещё раз.");
    }
  }

  stop() {
    this.stopping = true;
    this.child?.kill("SIGTERM");
  }
}
