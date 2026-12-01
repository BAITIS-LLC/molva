# Load test

Measures how many active learners one Classroom server process can serve, and what limits it.

```bash
cd server/classroom
# 1. server: real API code, in-memory stores, N synthetic learners (classes of 40, teams of 4, one raid per class)
LEARNERS=4000 PORT=8899 OUT=/tmp/load-tokens.json npx tsx scripts/load/server.ts   # prints READY … pid=<PID>
# 2. load: stages of active learners, 60 s each
NO_GZIP=1 THINK=10 node scripts/load/run.mjs /tmp/load-tokens.json <PID> 1000,2000,3000,4000 60
```

Each virtual learner, every ~`THINK` seconds (exponential), does one of:

| share | action | calls |
|---|---|---|
| 30 % | open Home | 12 GETs, 6 at a time like a browser |
| 30 % | open a lesson | 12 calls incl. room heartbeat |
| 20 % | raid turn | state, question, answer 2–5 s later |
| 20 % | Camp drill | quiz start, 3 answers 1.5 s apart, finish |

A third of learners (`SSE_SHARE`) keep the raid event stream open. Output per stage: HTTP req/s,
p50/p95/p99 per action, errors, server CPU (one core = 100 %), RSS, SSE events/s; at the end the
non-2xx responses (404 on `/me/room` is expected: learners are not in a study room).

`NO_GZIP=1` = behind nginx (nginx compresses). Without it the server gzips JSON itself (one-port / Replit mode).

Profile: run the server with `node --cpu-prof --cpu-prof-dir=/tmp/prof --import tsx scripts/load/server.ts`,
stop it with Ctrl-C (SIGINT) after the run, open the `.cpuprofile` in Chrome DevTools.
The generator runs on the same machine; on a 4-core box it does not limit a single-core server.

## Results (2026-11-08, one Node 22 process, in-memory stores, 4-vCPU cloud sandbox)

"Active" = signed in and doing something every ~10 s; a third hold a raid event stream open.

| active learners | before: CPU · p95 Home | after: CPU · p95 Home |
|---|---|---|
| 2 000 | 44 % · 13 ms | 31 % · 10 ms |
| 3 000 | 69 % · 25 ms | 44 % · 15 ms |
| 4 000 | **99 % · 530 ms** (saturated) | 57 % · 29 ms |
| 5 000 | — | 70 % · 51 ms |
| 6 000 | — | **99 % · 143 ms** (saturated) |

- Memory is not the limit: 250–390 MB RSS at 3 000–6 000 learners. The limit is one CPU core.
- Before the fixes the server also **slowed down as data piled up**: CPU at 2 000 learners rose from
  31 % to 49 % after 30 minutes. It stayed flat across a 4-minute run at 3 000 learners after the fixes.
- Gzip in the server (one-port mode): average response 0.93 → 0.51 KB (large ones 4–6× smaller)
  for about +7 CPU points at 3 000 learners. Behind nginx, nginx does it.

What was fixed:
- per-request `new Intl.DateTimeFormat` in `useDayFor` (~10 % CPU) → one cached formatter per time zone;
- XP events, review cards, quests and items were filtered over **all learners** on each request
  (`gamify.xpEvents.filter(e => e.userId === …)`, 17 places) → lazy per-learner index `ofUser()`;
  same for mistakes, quiz sessions and Camp sessions (Camp also returned other learners'
  sessions to a learner who had none — fixed);
- the app shell fetched the 16 KB World Forge overview on every page → `/world-forge/theme` (≈1 KB, cached 5 min);
- identical GETs started together by the shell and the page now share one request (client);
- no compression anywhere → gzip in nginx and in one-port mode (JSON ≥ 1 KB, static assets cached gzipped).

Next bottleneck: the router itself (one long `if`/regex chain in `api.ts`, ~26 % of CPU) and socket
writes. Beyond ~5 000 active learners per process: run several processes behind nginx, with learners
pinned to a process (quiz sessions, raid streams and secret timers are in process memory), or move
those to a shared store. Not measured here: Postgres write-through under load.
