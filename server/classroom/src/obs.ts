/** OPS-3 observability: structured JSON logs, Prometheus counters, audit log.
 *  - log(): one JSON line per event — machine-parseable, no pretty printing.
 *  - counters: per (method,path,status) request counts + login failures.
 *  - AuditStore: append-only record of sensitive actions (who/what/on whom).
 *    In-memory for the dev box; pg write-through follows the same pattern
 *    as the other stores when a deployment needs durability. */

export type LogLevel = "info" | "warn" | "error";
export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line); else console.log(line);
}

// ---- request metrics -------------------------------------------------------
const counters = new Map<string, number>();
export function countRequest(method: string, path: string, status: number) {
  // cardinality guard: normalize ids out of paths so label space stays bounded
  const route = path.replace(/\/[0-9a-f-]{6,}/g, "/:id").split("?")[0];
  const k = `${method} ${route} ${status}`;
  counters.set(k, (counters.get(k) ?? 0) + 1);
}
export function prometheus(): string {
  let out = "# TYPE saitory_http_requests_total counter\n";
  for (const [k, v] of counters) {
    const [method, route, status] = k.split(" ");
    out += `saitory_http_requests_total{method="${method}",route="${route}",status="${status}"} ${v}\n`;
  }
  return out;
}

// ---- admin audit log -------------------------------------------------------
export type AuditEntry = {
  id: string; at: number;
  actorId: string | null;   // who did it (null = unauthenticated, e.g. failed login)
  action: string;           // "auth.register", "consents.grant", "courses.publish", ...
  targetType: string;       // "user" | "course" | "consent" | ...
  targetId: string;
  meta: Record<string, unknown>;
};
export type AuditStore = {
  add: (e: Omit<AuditEntry, "id" | "at">) => AuditEntry;
  list: (limit?: number) => AuditEntry[];
};
export function memAuditStore(): AuditStore {
  const rows: AuditEntry[] = [];
  let n = 0;
  return {
    add: (e) => { const r = { ...e, id: `aud-${++n}`, at: Date.now() }; rows.push(r); return r; },
    list: (limit = 200) => rows.slice(-limit),
  };
}
