import { Storage } from "@google-cloud/storage";
import type { IncomingMessage, ServerResponse } from "node:http";

// Replit sidecar supplies short-lived credentials; no service-account key is stored.
export const mediaStorage = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: "http://127.0.0.1:1106/token",
    type: "external_account",
    credential_source: {
      url: "http://127.0.0.1:1106/credential",
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

const assets: Record<string, { name: string; type: string }> = {
  "/media/molva-intro.mp4": { name: "molva-intro.mp4", type: "video/mp4" },
  "/media/molva-intro.jpg": { name: "molva-intro.jpg", type: "image/jpeg" },
  "/media/leadership-koptsev.jpg": { name: "leadership-koptsev.jpg", type: "image/jpeg" },
  "/media/leadership-lauk.jpg": { name: "leadership-lauk.jpg", type: "image/jpeg" },
  "/media/leadership-lauk-v2.jpg": { name: "leadership-lauk-v2.jpg", type: "image/jpeg" },
  "/media/leadership-lyapuntsova.jpg": { name: "leadership-lyapuntsova.jpg", type: "image/jpeg" },
  "/media/leadership-savina.jpg": { name: "leadership-savina.jpg", type: "image/jpeg" },
  "/media/leadership-kovalenko.jpg": { name: "leadership-kovalenko.jpg", type: "image/jpeg" },
  "/media/leadership-sahnov.jpg": { name: "leadership-sahnov.jpg", type: "image/jpeg" },
  "/media/leadership-mursalimov.jpg": { name: "leadership-mursalimov.jpg", type: "image/jpeg" },
};

/** Only these public website assets are exposed, never arbitrary bucket contents. */
export async function servePublicMedia(req: IncomingMessage, res: ServerResponse) {
  const asset = assets[(req.url || "").split("?")[0]!];
  if (!asset) return false;
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    res.end();
    return true;
  }
  try {
    const root = process.env.PUBLIC_OBJECT_SEARCH_PATHS?.split(",")[0]?.trim();
    if (!root) throw new Error("Public media storage is not configured");
    const [bucket, ...prefix] = root.replace(/^\/+/, "").split("/");
    const file = mediaStorage.bucket(bucket!).file([...prefix, asset.name].join("/"));
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size);
    let start = 0;
    let end = size - 1;
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match && (match[1] || match[2])) {
        start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      } else start = size;
      if (!Number.isSafeInteger(start) || start >= size || start > end) {
        res.writeHead(416, { "content-range": `bytes */${size}` });
        res.end();
        return true;
      }
    }
    res.writeHead(range ? 206 : 200, {
      "content-type": asset.type,
      "content-length": end - start + 1,
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=3600",
      ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
    });
    if (req.method === "HEAD") res.end();
    else {
      const stream = file.createReadStream({ start, end });
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    }
  } catch (error) {
    console.error("Public media unavailable", {
      code: (error as { code?: unknown }).code,
      configured: Boolean(process.env.PUBLIC_OBJECT_SEARCH_PATHS),
    });
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    res.end("Media temporarily unavailable");
  }
  return true;
}
