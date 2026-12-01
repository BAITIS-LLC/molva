/**
 * Instant battle updates: a per-party stream of "something changed" signals
 * (server-sent events). The payload carries no game data — the client
 * re-reads the state through the normal, authorised GET — so the stream can
 * never leak another party's answers or another learner's details.
 *
 * Signals are coalesced (one per party per COALESCE_MS) so a burst of log
 * lines from one action becomes one reload. In-memory, like the rest of the
 * classroom server: a multi-process deploy needs a shared bus (see ADR D10).
 */
import type { ServerResponse } from "node:http";

export const COALESCE_MS = 150;
export const HEARTBEAT_MS = 25_000;
export const MAX_STREAMS_PER_USER = 3;

type Listener = (version: number) => void;

export interface RaidBus {
  subscribe(partyKey: string, fn: Listener): () => void;
  publish(partyKey: string): void;
  version(partyKey: string): number;
}

export const raidPartyKey = (raidId: string, partyKey: string) => `${raidId}::${partyKey}`;

export function memRaidBus(): RaidBus {
  const listeners = new Map<string, Set<Listener>>();
  const versions = new Map<string, number>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    subscribe(key, fn) {
      const set = listeners.get(key) ?? new Set();
      set.add(fn); listeners.set(key, set);
      return () => { set.delete(fn); if (!set.size) listeners.delete(key); };
    },
    publish(key) {
      versions.set(key, (versions.get(key) ?? 0) + 1);
      if (timers.has(key)) return;
      timers.set(key, setTimeout(() => {
        timers.delete(key);
        const v = versions.get(key) ?? 0;
        for (const fn of listeners.get(key) ?? []) { try { fn(v); } catch { /* a broken stream must not stop the others */ } }
      }, COALESCE_MS));
    },
    version: (key) => versions.get(key) ?? 0,
  };
}

/** Per-user open stream counter (a learner with several tabs is fine, a loop is not). */
export function streamCounter() {
  const open = new Map<string, number>();
  return {
    tryOpen(userId: string) { const n = open.get(userId) ?? 0; if (n >= MAX_STREAMS_PER_USER) return false; open.set(userId, n + 1); return true; },
    close(userId: string) { const n = (open.get(userId) ?? 1) - 1; if (n <= 0) open.delete(userId); else open.set(userId, n); },
  };
}

/** Serve one SSE stream: hello, "changed" signals with a version, heartbeats; cleans up on disconnect. */
export function serveRaidStream(res: ServerResponse, onClose: () => void, bus: RaidBus, key: string) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no", // nginx: do not buffer the stream
  });
  res.write(`retry: 3000\nevent: hello\ndata: {"v":${bus.version(key)}}\n\n`);
  const off = bus.subscribe(key, (v) => res.write(`event: changed\ndata: {"v":${v}}\n\n`));
  const beat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
  beat.unref?.();
  let closed = false;
  const close = () => { if (closed) return; closed = true; clearInterval(beat); off(); onClose(); };
  res.on("close", close);
  res.on("error", close);
}
