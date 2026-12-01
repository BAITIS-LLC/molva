# SP-5 — Game engines in the web classroom (research)

Date: 2026-10-21. Question: can a real engine runtime live inside a learning
space, and how do Unity/Unreal work integrate without shipping binaries?

## Godot 4 web export

- Export target: HTML5 template → WASM + JS. **Requirements that hurt us:**
  the page must be served with `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp` (SharedArrayBuffer needs
  cross-origin isolation). Our Classroom serves other embeds — enabling COEP
  globally would break them; an engine page must run on a **separate
  isolated origin/path** with those headers.
- Renderer: Godot 4 web uses the Compatibility (GLES3→WebGL2) renderer;
  Forward+ (Vulkan) is **not** available on web. WebGPU export arrived only
  experimentally (4.3+); treat WebGL2 as the ceiling.
- Payload: engine runtime alone is ~35–50 MB before assets — conflicts
  directly with R-2 low-bandwidth budgets (a lesson must stay <15 MB).
  Engine exports can never ride inside a lesson package; they are a
  separate heavy download for labs that opt in.
- Threading builds multiply transfer further; file-drop save/load uses
  IndexedDB (per-origin storage, fine for sessions).
- Verdict: **viable for a dedicated "engine lab" page** on an isolated
  origin (COOP/COEP on), opt-in download, never embedded in a lesson.
  Not viable as an in-lesson interactive block.

## Unity / Unreal

Both have web exports, but both are (a) proprietary toolchains we cannot
vendor, (b) massive payloads, (c) per-seat licensed editors students run
outside our product. The classroom does not ship their runtimes.

Per ADR-SP D6 the boundary is **`divo-engine/v1`**: an engine-side client
(the student's own Unity/Unreal/Godot install or a lab machine) talks to us
over IPC — registers a space session, receives the assignment spec,
reports status/artifacts back. Lessons reference engine work by URI
(`engine://<provider>/<project>/<scene>`); Classroom displays status only.

Minimal contract (documented, no code beyond the space kind yet):

| Call | Direction | Payload |
|---|---|---|
| `register` | client→classroom | `{engine, version, capabilities[]}` |
| `spec` | classroom→client | assignment text + acceptance checks |
| `status` | client→classroom | `idle|running|blocked|done`, artifact URIs |
| `screenshot` | client→classroom | stills for the student's portfolio |

No Unity/Unreal binaries, no engine keys, no middleware vendors.

## Decisions this locks in

1. `engine` spaces exist in the model; the Classroom card shows link +
   status until a `divo-engine/v1` client exists (research lane).
2. A Godot web export pilot can proceed on an isolated origin (separate
   headers) if the team wants an in-browser engine path — flagged as a
   follow-up decision, not part of this queue.
3. Nothing engine-related enters lesson packages (R-2 weight budget).
